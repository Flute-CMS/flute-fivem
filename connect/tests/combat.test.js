'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createFakeFx, player, hex } = require('./fake-fx');
const { createPlayers } = require('../server/players');
const { EventBuffer } = require('../server/link/events');
const { createStats } = require('../server/stats');
const { createCombat } = require('../server/combat');
const { joaat, weaponName } = require('../server/weapons');

const PISTOL = joaat('WEAPON_PISTOL');
const VICTIM = hex('b');
const KILLER = hex('d');

function setup({ convars = {}, entities = new Map() } = {}) {
  const fx = createFakeFx({ convars, entities, players: [player(1, 'a', 'Victim'), player(2, 'c', 'Killer')] });
  const events = new EventBuffer('t');
  const stats = createStats({ events, run: 'r1' });
  createCombat({ fx, events, players: createPlayers(fx), stats, soon: () => {} }).watch();
  const shoot = (sender, victimPed, extra = {}) => fx.emit('weaponDamageEvent', 0, sender, { hitGlobalId: victimPed + 5000, hitComponent: 9, ...extra });
  const die = (ped, attacker, weapon = PISTOL) => fx.emit('onPedDeath', 0, ped, attacker, weapon);
  const of = (type) => events.waiting.filter((e) => e.type === type);
  return { fx, events, stats, shoot, die, of };
}

test('weapon names come from the game hash', () => {
  assert.equal(joaat('WEAPON_BAT'), 2508868239);
  assert.equal(weaponName(PISTOL), 'pistol');
  assert.equal(weaponName(PISTOL | 0), 'pistol');
  assert.equal(weaponName(123), '');
});

test('a kill both clients agree on names the killer, the weapon and a headshot', async () => {
  const { shoot, die, of } = setup();
  await shoot(2, 101, { hitComponent: 20 });
  await die(101, 102);
  const [death] = of('player.death');
  assert.deepEqual(death.identity, { type: 'rockstar', value: VICTIM });
  assert.deepEqual(death.data, { weapon: 'pistol', headshot: true, attacker: { type: 'rockstar', value: KILLER }, attacker_name: 'Killer' });
});

test('a killer only the victim names is left out, the death still counts', async () => {
  const { shoot, die, of } = setup();
  await shoot(2, 999);
  await die(101, 102);
  assert.deepEqual(of('player.death')[0].data, { weapon: 'pistol', headshot: false });
});

test('a headshot is not read on RedM, where the hit component means something else', async () => {
  const { shoot, die, of } = setup({ convars: { gamename: 'rdr3' } });
  await shoot(2, 101, { hitComponent: 20 });
  await die(101, 102, 0);
  assert.equal(of('player.death')[0].data.headshot, false);
  assert.equal(of('player.death')[0].data.weapon, '');
});

test('a car kill goes to the driver with the roadkill tag', async () => {
  const { shoot, die, of } = setup({ entities: new Map([[700, { type: 2, driver: 102 }]]) });
  await shoot(2, 101);
  await die(101, 700, joaat('WEAPON_RUN_OVER_BY_CAR'));
  const { data } = of('player.death')[0];
  assert.equal(data.attacker.value, KILLER);
  assert.deepEqual(data.tags, ['roadkill']);
});

test('a suicide is a death without a killer and a suicides counter', async () => {
  const { die, of, stats } = setup();
  await die(101, 101, joaat('WEAPON_FALL'));
  assert.deepEqual(of('player.death')[0].data, { weapon: 'fall', headshot: false });
  stats.cut();
  assert.deepEqual(of('player.stats')[0].data, { counters: { suicides: 1 } });
});

test('NPC deaths are ignored', async () => {
  const { die, of } = setup();
  await die(555, 102);
  assert.equal(of('player.death').length, 0);
});

test('damage is credited only after the attacker reported the hit', async () => {
  const { fx, shoot, of, stats } = setup();
  await fx.emit('onPedHealthChanged', 0, 101, 200, 150, 0, 0, 102, PISTOL);
  await shoot(2, 101);
  await fx.emit('onPedHealthChanged', 0, 101, 200, 160, 50, 30, 102, PISTOL);
  await fx.emit('onPedHealthChanged', 0, 101, 160, 180, 30, 30, 102, PISTOL);
  stats.cut();
  assert.deepEqual(of('player.stats'), [
    { type: 'player.stats', id: `s-r1-${KILLER}-1`, at: of('player.stats')[0].at, identity: { type: 'rockstar', value: KILLER }, data: { counters: { damage: 60 } } },
  ]);
});

test('a leaving player gets their stats sent ahead of the quit', async () => {
  const { createApp } = require('../server/app');
  const fx = createFakeFx({ players: [player(1, 'a', 'Victim')] });
  const app = createApp(fx);
  const timer = app.start();
  try {
    await fx.emit('playerJoining', 1);
    app.stats.add(VICTIM, 'damage', 40);
    await fx.emit('playerDropped', 1, 'Exiting');
    assert.deepEqual(app.events.waiting.map((e) => e.type), ['player.join', 'player.stats', 'player.quit']);
  } finally {
    clearInterval(timer);
  }
});

test('stats go out once a minute only while the site answers', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { createApp } = require('../server/app');
  const app = createApp(createFakeFx());
  const timer = app.start();
  try {
    app.sync.state.failures = 1;
    app.stats.add(VICTIM, 'damage', 40);
    t.mock.timers.tick(60_000);
    assert.equal(app.events.waiting.length, 0);
    app.sync.state.failures = 0;
    t.mock.timers.tick(60_000);
    assert.deepEqual(app.events.waiting.map((e) => [e.type, e.data.counters]), [['player.stats', { damage: 40 }]]);
  } finally {
    clearInterval(timer);
  }
});

test('stats are deltas: a cut empties the player, the next span gets a new id, an idle player sends nothing', () => {
  const events = new EventBuffer('t');
  const stats = createStats({ events, run: 'r1' });
  stats.add(VICTIM, 'damage', 10.7);
  stats.add(VICTIM, 'damage', 0.4);
  stats.add(KILLER, 'suicides', 2e9);
  assert.equal(stats.cut(VICTIM), true);
  assert.equal(stats.cut(VICTIM), false);
  stats.add(VICTIM, 'damage', 5);
  stats.cut();
  const sent = events.waiting.map((e) => [e.id, e.data.counters]);
  assert.deepEqual(sent, [
    [`s-r1-${VICTIM}-1`, { damage: 10 }],
    [`s-r1-${KILLER}-1`, { suicides: 999999999 }],
    [`s-r1-${VICTIM}-2`, { damage: 5 }],
  ]);
  assert.ok(sent.every(([id]) => id.length <= 64));
});
