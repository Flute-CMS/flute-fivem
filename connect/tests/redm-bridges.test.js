'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { setupActions } = require('./fake-fx');

function vorpCharacter() {
  const ch = {
    charIdentifier: 12, money: 5, gold: 1, rol: 0, isdead: false, calls: [],
    addCurrency: (c, n) => ch.calls.push(['add', c, n]),
    removeCurrency: (c, n) => ch.calls.push(['remove', c, n]),
    setJob: (job) => ch.calls.push(['job', job]),
    setJobGrade: (grade) => ch.calls.push(['grade', grade]),
    setJobLabel: (label) => ch.calls.push(['label', label]),
  };
  return ch;
}

test('VORP: money, gold and rol by their numbers, balance checked here, no character means offline', async () => {
  const ch = vorpCharacter();
  let user = { getUsedCharacter: ch };
  const core = { getUser: () => user };
  const { run, actions } = setupActions({ resources: { vorp_core: { GetCore: () => core } } });
  assert.ok(actions.available().includes('economy.deposit') && !actions.available().includes('fivem.item.give'));
  assert.equal((await run('economy.deposit', { amount: 10 })).status, 'done');
  assert.equal((await run('economy.deposit', { amount: 2, currency: 'gold' })).status, 'done');
  assert.equal((await run('economy.withdraw', { amount: 6 })).reason, 'insufficient_funds');
  assert.equal((await run('economy.withdraw', { amount: 1, currency: 'gold' })).status, 'done');
  assert.equal((await run('economy.deposit', { amount: 1, currency: 'bank' })).reason, 'invalid_args');
  assert.equal((await run('fivem.job.set', { job: 'sheriff', grade: 2 })).status, 'done');
  assert.deepEqual(ch.calls, [['add', 0, 10], ['add', 1, 2], ['remove', 1, 1], ['job', 'sheriff'], ['grade', 2], ['label', 'sheriff']]);
  ch.isdead = true;
  assert.equal((await run('economy.deposit', { amount: 1 })).reason, 'player_dead');
  user = { getUsedCharacter: {} };
  assert.equal((await run('economy.deposit', { amount: 1 })).reason, 'player_offline');
});

test('vorp_inventory: unknown item, no room, given whole', async () => {
  const added = [];
  const resources = {
    vorp_core: { GetCore: () => ({ getUser: () => ({ getUsedCharacter: vorpCharacter() }) }) },
    vorp_inventory: {
      getItemDB: (item) => (item === 'nope' ? null : { name: item }),
      canCarryItem: (src, item) => item !== 'anvil',
      addItem: (...args) => added.push(args) && true,
    },
  };
  const { fx, run } = setupActions({ resources });
  assert.equal((await run('fivem.item.give', { item: 'nope' })).reason, 'invalid_args');
  assert.equal((await run('fivem.item.give', { item: 'anvil' })).reason, 'inventory_full');
  assert.equal(fx.chats.length, 1);
  assert.equal((await run('fivem.item.give', { item: 'bread', count: 3 })).status, 'done');
  assert.deepEqual(added, [[1, 'bread', 3, undefined]]);
});

function rsgSetup({ moneyItems = true, canCarry = () => true } = {}) {
  const calls = [];
  const p = {
    PlayerData: { source: 1, metadata: { isdead: false }, money: { cash: 5, bank: 100, gold: 0, bloodmoney: 0 } },
    Functions: {
      AddMoney: (account, n) => calls.push(['add', account, n]) && true,
      RemoveMoney: (account, n) => calls.push(['remove', account, n]) && true,
      SetJob: (job, grade) => (job === 'vallaw' ? calls.push(['job', job, grade]) && true : false),
    },
  };
  const core = {
    Config: { Money: { EnableMoneyItems: moneyItems, GoldItem: 'gold' }, Gold: { EnableGoldItems: false } },
    Functions: { GetPlayer: () => p },
  };
  const added = [];
  const resources = {
    'rsg-core': { GetCoreObject: () => core },
    'rsg-inventory': {
      CanAddItem: canCarry,
      AddItem: (...args) => added.push(args) && true,
    },
  };
  return { ...setupActions({ resources }), p, calls, added };
}

test('RSG: cash kept as items waits for room, other accounts go straight through', async () => {
  let room = false;
  const { run, calls, fx } = rsgSetup({ canCarry: (src, item) => (item === 'dollar' ? room || [false, 'too_heavy'] : true) });
  assert.equal((await run('economy.deposit', { amount: 10 })).reason, 'inventory_full');
  assert.equal(fx.chats.length, 1);
  assert.equal((await run('economy.deposit', { amount: 10, currency: 'bank' })).status, 'done');
  room = true;
  assert.equal((await run('economy.deposit', { amount: 10 })).status, 'done');
  assert.equal((await run('economy.withdraw', { amount: 50 })).reason, 'insufficient_funds');
  assert.equal((await run('economy.deposit', { amount: 1, currency: 'valbank' })).reason, 'invalid_args');
  assert.equal((await run('fivem.job.set', { job: 'vallaw', grade: 1 })).status, 'done');
  assert.equal((await run('fivem.job.set', { job: 'pirate' })).reason, 'invalid_args');
  assert.deepEqual(calls, [['add', 'bank', 10], ['add', 'cash', 10], ['job', 'vallaw', '1']]);
});

test('RSG without money items does not ask the inventory; dead players wait', async () => {
  const { run, p } = rsgSetup({ moneyItems: false, canCarry: () => [false, 'too_heavy'] });
  assert.equal((await run('economy.deposit', { amount: 10 })).status, 'done');
  p.PlayerData.metadata.isdead = true;
  assert.equal((await run('economy.deposit', { amount: 10 })).reason, 'player_dead');
});

test('rsg-inventory: invalid_item is invalid, anything else is full', async () => {
  const { run, added } = rsgSetup({ canCarry: (src, item) => (item === 'nope' ? [false, 'invalid_item'] : item === 'rock' ? [false, 'no_space'] : true) });
  assert.equal((await run('fivem.item.give', { item: 'nope' })).reason, 'invalid_args');
  assert.equal((await run('fivem.item.give', { item: 'rock' })).reason, 'inventory_full');
  assert.equal((await run('fivem.item.give', { item: 'bread', count: 2, metadata: { q: 1 } })).status, 'done');
  assert.deepEqual(added, [[1, 'bread', 2, { q: 1 }, null, 'Flute']]);
});

test('ND Core: cash and bank, no overdraft, jobs only for job groups at a real rank', async () => {
  const calls = [];
  const p = {
    id: 3, cash: 20, bank: 0, metadata: {},
    addMoney: (account, n) => calls.push(['add', account, n]) && true,
    deductMoney: (account, n) => calls.push(['deduct', account, n]) && true,
    setJob: (job, rank) => (calls.push(['job', job, rank]), { name: job }),
  };
  const groups = {
    lspd: { isJob: true, ranksData: [{ weight: 1 }, { weight: 2 }] },
    admin: { isJob: false, ranksData: { 1: { weight: 1 } } },
  };
  const { run } = setupActions({ resources: { ND_Core: { getPlayer: () => p, getGroupData: (name) => groups[name] ?? null }, ox_inventory: {} } });
  assert.equal((await run('economy.deposit', { amount: 5, currency: 'bank' })).status, 'done');
  assert.equal((await run('economy.withdraw', { amount: 21 })).reason, 'insufficient_funds');
  assert.equal((await run('economy.withdraw', { amount: 20 })).status, 'done');
  assert.equal((await run('economy.deposit', { amount: 1, currency: 'black_money' })).reason, 'invalid_args');
  assert.equal((await run('fivem.job.set', { job: 'lspd', grade: 2 })).status, 'done');
  assert.equal((await run('fivem.job.set', { job: 'lspd', grade: 7 })).reason, 'invalid_args');
  assert.equal((await run('fivem.job.set', { job: 'admin', grade: 1 })).reason, 'invalid_args');
  assert.deepEqual(calls, [['add', 'bank', 5], ['deduct', 'cash', 20], ['job', 'lspd', 2]]);
  p.metadata.dead = true;
  assert.equal((await run('economy.deposit', { amount: 1 })).reason, 'player_dead');
});
