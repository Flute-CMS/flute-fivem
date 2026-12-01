'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { setupActions: setup, ROCKSTAR, hex } = require('./fake-fx');
const { findBlocked, DEFAULT_BLACKLIST } = require('../server/actions/basic');

test('unknown actions are unsupported, never thrown', async () => {
  const { run } = setup();
  assert.deepEqual(await run('teleport.somewhere'), { status: 'failed', reason: 'unsupported_action' });
  assert.deepEqual(await run('toString'), { status: 'failed', reason: 'unsupported_action' });
});

test('capabilities list only what runs with the current integrations', () => {
  const plain = setup({ ace: () => false }).actions.available();
  assert.ok(!plain.includes('raw') && !plain.includes('group.add') && !plain.includes('economy.deposit') && !plain.includes('fivem.item.give'));
  assert.ok(plain.includes('player.kick') && plain.includes('ban.apply') && plain.includes('notify.player'));
  assert.ok(!setup().actions.available().includes('raw'), 'raw is off by default');
  const qbx = setup({ resources: { qbx_core: {}, ox_inventory: {}, qbx_vehicles: {} }, convars: { flute_allow_raw: 'true' } }).actions.available();
  for (const name of ['raw', 'group.add', 'economy.deposit', 'fivem.item.give', 'fivem.vehicle.give', 'fivem.job.set']) assert.ok(qbx.includes(name), name);
  const esx = setup({ resources: { es_extended: {} } }).actions.available();
  assert.ok(esx.includes('fivem.item.give') && !esx.includes('fivem.vehicle.give'));
  assert.ok(!setup({ convars: { flute_allow_raw: 'false' } }).actions.available().includes('raw'));
});

test('raw runs the line, fills {source}, refuses the blacklist', async () => {
  const { fx, actions } = setup({ convars: { flute_allow_raw: 'true' } });
  const raw = (command, extra = {}) => actions.execute({ id: 1, kind: 'raw', command, args: {}, identity: null, require_online: false, ...extra });
  assert.equal((await raw('say hello')).status, 'done');
  assert.deepEqual(await raw('say hi; quit'), { status: 'failed', reason: 'invalid_args' });
  assert.equal((await raw('givecar {source} adder', { identity: { type: 'rockstar', value: ROCKSTAR } })).status, 'done');
  assert.equal((await raw('givecar {source}', { identity: { type: 'rockstar', value: hex('c') } })).reason, 'player_offline');
  assert.deepEqual(fx.executed, ['say hello', 'givecar 1 adder']);
});

test('the blacklist sees every statement the console would run', () => {
  const blocked = [
    'quit', 'QUIT', '   quit', 'say hi;quit', 'say hi\nquit', 'say hi\rquit', 'say hi;;  Quit now', 'say "a;quit"', '"quit"',
    'say hi\tquit', 'quit\x00', 'say \u0444; quit', '/**/quit', '#x\nexec evil.cfg', 'Exec evil.cfg', 'alias x quit', 'vstr x',
    'rcon_password x', 'sv_hostname x', 'flute_url http://evil', 'set flute_token x', 'setr x y', 'add_ace builtin.everyone command allow',
    'run os.exit()', 'crun x', 'stop chat', 'ensure x', 'txaKickAll', 'say ok\n  add_principal a b', 'q\\uit', 'quit"', 'rcon_password\x0bfoo', 'quit\r', 'say a\fquit', 'say a\x7fquit', 'say a\x1fquit',
  ];
  for (const line of blocked) assert.ok(findBlocked(line, DEFAULT_BLACKLIST), JSON.stringify(line));
  for (const line of ['say hello', 'givecar 1 adder', 'say hi there; say again']) assert.equal(findBlocked(line, DEFAULT_BLACKLIST), null, line);
});

test('a configured blacklist adds to the core rules, never replaces them', async () => {
  const { fx, actions } = setup({ convars: { flute_allow_raw: 'true', flute_raw_blacklist: 'givecar' } });
  const raw = (command) => actions.execute({ id: 1, kind: 'raw', command, args: {}, identity: null, require_online: false });
  for (const line of ['exec x.cfg', 'alias a quit', 'run os.exit()', 'ensure x', 'start x', 'rcon_password x', 'givecar 1 adder']) {
    assert.deepEqual(await raw(line), { status: 'failed', reason: 'invalid_args' }, line);
  }
  assert.equal((await raw('say hi')).status, 'done');
  assert.deepEqual(fx.executed, ['say hi']);
});

test('ban text from the site loses line breaks and quotes nothing into a line of its own', async () => {
  const { fx, run } = setup();
  await run('ban.apply', { reason: 'cheats\nadd_ace x\r\0"q"', admin: 'a'.repeat(100), duration: 0 });
  const ban = JSON.parse(fx.kv.get(`ban:${ROCKSTAR}`));
  assert.equal(ban.reason, 'cheats add_ace x "q"');
  assert.equal(ban.admin.length, 64);
  assert.ok(!/[\x00-\x1f]/.test(fx.dropped[0].reason));
});

test('a placeholder in site text is filled in once, never again', async () => {
  const { fx, run } = setup();
  await run('ban.apply', { reason: '{until} {reason}', duration: 0 });
  assert.match(fx.dropped[0].reason, /\{until\} \{reason\}/);
});

test('require_online defers while the player is away', async () => {
  const { run } = setup({ online: [] });
  assert.deepEqual(await run('message.player', { text: 'hi' }, { require_online: true }), { status: 'deferred', reason: 'player_offline', retry_in: 60 });
  assert.equal((await run('player.kick', { reason: 'x' })).status, 'done');
});

test('a non-rockstar identity is refused', async () => {
  const { run } = setup();
  assert.equal((await run('group.add', { group: 'vip' }, { identity: { type: 'steam', value: '76561197960265729' } })).reason, 'invalid_args');
});

test('groups go through ACE principals, are replayed at start and expire', async () => {
  const { fx, run, actions, tick } = setup();
  assert.equal((await run('group.add', { group: 'vip', expires_at: '2026-10-01T12:00:00+00:00' })).status, 'done');
  assert.deepEqual(fx.executed, [`add_principal identifier.license2:${ROCKSTAR} group.vip`, `add_principal identifier.license:${ROCKSTAR} group.vip`]);
  assert.equal((await run('group.add', { group: 'vip; quit' })).reason, 'invalid_args');
  fx.executed.length = 0;
  actions.groups.restore();
  assert.equal(fx.executed.length, 2);
  fx.executed.length = 0;
  tick(10 * 24 * 3600);
  actions.groups.expire();
  assert.ok(fx.executed.every((c) => c.startsWith('remove_principal')) && fx.executed.length === 2);
  assert.equal(fx.kv.keys('grp:').length, 0);
});

test('privileged groups are never granted from the site unless allowed', async () => {
  const adminAce = (principal) => !principal.startsWith('group.') || principal === 'group.staff';
  const { fx, run, actions } = setup({ ace: adminAce });
  assert.equal((await run('group.add', { group: 'vip' })).status, 'done');
  for (const group of ['admin', 'SuperAdmin', 'staff']) assert.deepEqual(await run('group.add', { group }), { status: 'failed', reason: 'invalid_args' }, group);
  assert.ok(fx.logs.some((l) => /group\.staff is not granted.*ACE 'command'/.test(l)), fx.logs.join('\n'));
  assert.ok(!fx.executed.some((c) => /group\.(admin|staff)/i.test(c)));
  fx.store.set(`grp:${ROCKSTAR}:staff`, '0');
  fx.executed.length = 0;
  actions.groups.restore();
  assert.ok(fx.executed.every((c) => c.endsWith('group.vip')) && fx.executed.length === 2);
  const allowed = setup({ ace: adminAce, convars: { flute_allow_privileged_groups: 'true' } });
  assert.equal((await allowed.run('group.add', { group: 'admin' })).status, 'done');
});

test('a site ban kicks, blocks the next connect by either license, and lifts', async () => {
  const { fx, run, actions } = setup();
  assert.equal((await run('ban.apply', { reason: 'cheats', duration: 0, ref: 'b-1' })).status, 'done');
  assert.equal(fx.dropped[0].src, 1);
  assert.match(fx.dropped[0].reason, /cheats/);
  actions.bans.guardConnections();
  let reason = null;
  await fx.emit('playerConnecting', 1, 'Player1', (r) => (reason = r));
  assert.ok(fx.cancelled && /cheats/.test(reason));
  assert.ok(actions.bans.find({ license: hex('a') }), 'the other license matches too');
  await run('ban.lift', {});
  assert.equal(actions.bans.find({ license: hex('a'), license2: ROCKSTAR }), null);
});

test('a temporary ban runs out by itself', async () => {
  const { run, actions, tick } = setup({ online: [] });
  await run('ban.apply', { reason: 'x', duration: 60 });
  assert.ok(actions.bans.find({ license2: ROCKSTAR }));
  tick(61);
  assert.equal(actions.bans.find({ license2: ROCKSTAR }), null);
});

test('qb-inventory: a full inventory defers, an unknown item fails, nothing is half given', async () => {
  const added = [];
  const qbPlayer = { PlayerData: { metadata: {}, money: { cash: 10 } }, Functions: {} };
  const resources = {
    'qb-core': { GetPlayer: () => qbPlayer },
    'qb-inventory': {
      CanAddItem: (src, item) => (item === 'water' ? [false, 'weight'] : item === 'bread' ? true : false),
      AddItem: (...args) => added.push(args) && true,
    },
  };
  const { fx, run } = setup({ resources });
  assert.deepEqual(await run('fivem.item.give', { item: 'water', count: 5 }), { status: 'deferred', reason: 'inventory_full', retry_in: 60 });
  assert.equal(fx.chats.length, 1);
  assert.equal((await run('fivem.item.give', { item: 'nope' })).reason, 'invalid_args');
  assert.equal((await run('fivem.item.give', { item: 'bread', count: 2 })).status, 'done');
  assert.equal((await run('fivem.item.give', { item: 'bread', count: 0 })).reason, 'invalid_args');
  assert.deepEqual(added, [[1, 'bread', 2, false, {}, 'Flute']]);
  qbPlayer.PlayerData.metadata.isdead = true;
  assert.equal((await run('fivem.item.give', { item: 'bread' })).reason, 'player_dead');
});

test('ox_inventory with Qbox: metadata passes through, AddItem tuples are read correctly', async () => {
  const calls = [];
  const resources = {
    qbx_core: { GetPlayer: async () => ({ PlayerData: { source: 1, metadata: {}, money: {} } }) },
    ox_inventory: {
      Items: (name) => (name === 'phone' ? { name } : null),
      CanCarryItem: async () => true,
      AddItem: async (...args) => calls.push(args) && [false, 'inventory_full'],
    },
  };
  const { run } = setup({ resources });
  assert.equal((await run('fivem.item.give', { item: 'phone', metadata: { color: 'red' } })).reason, 'inventory_full');
  assert.deepEqual(calls[0], [1, 'phone', 1, { color: 'red' }]);
  assert.equal((await run('fivem.item.give', { item: 'phone', metadata: [1] })).reason, 'invalid_args');
});

test('ESX money: accounts, overdraft, character not loaded', async () => {
  const xPlayer = {
    balance: 5,
    getAccount: (name) => (name === 'bank' || name === 'money' ? { money: xPlayer.balance } : null),
    addAccountMoney: (name, n) => ((xPlayer.balance += n), true),
    removeAccountMoney: (name, n) => ((xPlayer.balance -= n), true),
  };
  let loaded = true;
  const esxCore = { GetPlayerFromId: () => (loaded ? xPlayer : null), DoesJobExist: (job) => job === 'police', GetItemLabel: () => 'x' };
  const { run } = setup({ resources: { es_extended: { getSharedObject: () => esxCore } } });
  assert.equal((await run('economy.deposit', { amount: 10, currency: 'bank' })).status, 'done');
  assert.equal(xPlayer.balance, 15);
  assert.equal((await run('economy.withdraw', { amount: 100 })).reason, 'insufficient_funds');
  assert.equal((await run('economy.deposit', { amount: 1.5 })).reason, 'invalid_args');
  assert.equal((await run('economy.deposit', { amount: 1, currency: 'gold' })).reason, 'invalid_args');
  assert.equal((await run('fivem.job.set', { job: 'mafia' })).reason, 'invalid_args');
  loaded = false;
  assert.equal((await run('economy.deposit', { amount: 1 })).reason, 'player_offline');
});

test('Qbox job and vehicle answers', async () => {
  const created = [];
  const resources = {
    qbx_core: {
      GetPlayer: () => ({ PlayerData: { source: 1, citizenid: 'ABC123', metadata: {}, money: { cash: 0 } } }),
      SetJob: (src, job) => (job === 'police' ? true : job === 'broken' ? [false, { code: 'db' }] : false),
    },
    qbx_vehicles: {
      CreatePlayerVehicle: (req) => (created.push(req), req.props?.plate === 'TAKEN' ? [null, { code: 'duplicate_plate' }] : 17),
    },
  };
  const { run } = setup({ resources });
  assert.equal((await run('fivem.job.set', { job: 'police', grade: 2 })).status, 'done');
  assert.equal((await run('fivem.job.set', { job: 'nobody' })).reason, 'invalid_args');
  assert.equal((await run('fivem.job.set', { job: 'broken' })).reason, 'refused_by_framework');
  assert.equal((await run('fivem.vehicle.give', { model: 'adder', garage: 'pillboxgarage' })).status, 'done');
  assert.deepEqual(created[0], { model: 'adder', citizenid: 'ABC123', garage: 'pillboxgarage', props: undefined });
  assert.equal((await run('fivem.vehicle.give', { model: 'adder', props: { plate: 'TAKEN' } })).reason, 'duplicate_plate');
  assert.equal((await run('fivem.vehicle.give', { model: 'ad der' })).reason, 'invalid_args');
});

test('notify, title and menu.refresh', async () => {
  const { fx, run, dropped } = setup();
  await run('notify.player', { title: 'VIP', text: 'Thanks' });
  await run('message.title', { title: 'Hello', stay: 99 });
  assert.deepEqual(fx.nuis.map((m) => m.type), ['notify', 'title']);
  assert.equal(fx.nuis[1].stay, 30);
  assert.equal(fx.chats[0].text, 'VIP: Thanks');
  await run('menu.refresh', {}, { identity: null });
  await run('menu.refresh', {});
  assert.deepEqual(dropped, [null, ROCKSTAR]);
});
