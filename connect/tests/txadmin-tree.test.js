'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createFakeFx } = require('./fake-fx');
const { EventBuffer } = require('../server/link/events');
const { watchTxAdmin } = require('../server/integrations/txadmin');
const tree = require('../html/tree');

const L2 = 'c'.repeat(40);

test('txAdmin bans become ban.issued / ban.lifted, only when txAdmin raised them', async () => {
  const fx = createFakeFx();
  const events = new EventBuffer('t');
  watchTxAdmin({ fx, events, now: () => 1000 });
  const ban = { author: 'Admin', reason: 'rdm', actionId: 'ABCD-1234', expiration: 4600, targetIds: [`license:${'a'.repeat(40)}`, `license2:${L2.toUpperCase()}`], targetName: 'Bob' };
  fx.invoker = 'some_resource';
  await fx.emit('txAdmin:events:playerBanned', 0, ban);
  assert.equal(events.size, 0);
  fx.invoker = 'monitor';
  await fx.emit('txAdmin:events:playerBanned', 0, ban);
  await fx.emit('txAdmin:events:playerBanned', 0, { ...ban, actionId: 'P1', expiration: false });
  await fx.emit('txAdmin:events:actionRevoked', 0, { actionId: 'W1', actionType: 'warn', playerIds: ban.targetIds });
  await fx.emit('txAdmin:events:actionRevoked', 0, { actionId: 'ABCD-1234', actionType: 'ban', playerIds: ban.targetIds, revokedBy: 'Admin2', playerName: 'Bob' });
  const [issued, permanent, lifted] = events.batch();
  assert.equal(events.size, 3);
  assert.deepEqual(issued.identity, { type: 'rockstar', value: L2 });
  assert.equal(issued.id, 'tx-ban-ABCD-1234');
  assert.deepEqual(issued.data, { reason: 'rdm', duration: 3600, admin_name: 'Admin', source: 'txadmin' });
  assert.equal(permanent.data.duration, 0);
  assert.equal(lifted.type, 'ban.lifted');
  assert.equal(lifted.id, 'tx-unban-ABCD-1234');
});

test('menu tree: start page, cut paths, paging, https-only images', () => {
  const root = { id: 'root', type: 'page', label: 'Menu', items: [
    { id: 'core.profile', type: 'page', label: 'Profile', items: [{ id: 'core.settings', type: 'page', label: 'S', items: [] }] },
    { id: 'x.weird', type: 'video', label: 'skip me' },
    ...Array.from({ length: 12 }, (_, i) => ({ id: `b${i}`, type: 'button', label: `B${i}` })),
  ] };
  assert.deepEqual(tree.pathTo(root, 'core.settings'), ['core.profile', 'core.settings']);
  assert.deepEqual(tree.pathTo(root, 'b3'), []);
  assert.deepEqual(tree.pageAt(root, ['core.profile', 'gone']).path, ['core.profile']);
  const first = tree.slice(root, 0);
  assert.equal(first.items.length, 10);
  assert.ok(!first.items.some((i) => i.type === 'video'));
  assert.deepEqual([tree.slice(root, 5).index, tree.slice(root, 5).pages], [1, 2]);
  assert.equal(tree.safeImage('http://x/a.png'), null);
  assert.equal(tree.safeImage('https://x/a.png" onerror="x'), null);
  assert.equal(tree.safeImage('https://cdn.example/a.png'), 'https://cdn.example/a.png');
});

test('menu cursor skips info lines and wraps', () => {
  const stops = tree.stops([{ type: 'info' }, { type: 'page' }, { type: 'info' }, { type: 'button', disabled: true }, { type: 'toggle' }]);
  assert.deepEqual(stops, [1, 3, 4]);
  assert.equal(tree.step(stops, 1, 1), 3);
  assert.equal(tree.step(stops, 4, 1), 1);
  assert.equal(tree.step(stops, 1, -1), 4);
  assert.equal(tree.step([], 0, 1), 0);
});
