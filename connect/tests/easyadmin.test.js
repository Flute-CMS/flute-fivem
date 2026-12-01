'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createFakeFx, player } = require('./fake-fx');
const { createPlayers } = require('../server/players');
const { EventBuffer } = require('../server/link/events');
const { watchEasyAdmin } = require('../server/integrations/easyadmin');

function setup() {
  const fx = createFakeFx({ players: [player(1, 'a', 'Reporter'), player(2, 'c', 'Suspect')] });
  const events = new EventBuffer('t');
  watchEasyAdmin({ fx, events, players: createPlayers(fx) });
  const report = (data) => fx.emit('EasyAdmin:reportAdded', 0, { type: 1, id: 4, reporter: 1, reported: 2, reason: 'aimbot', reportTime: 1790000000, ...data });
  return { fx, events, report };
}

test('an EasyAdmin report against a player becomes chat.report with both licenses', async () => {
  const { fx, events, report } = setup();
  fx.invoker = 'EasyAdmin';
  await report();
  const [event] = events.batch();
  assert.equal(event.type, 'chat.report');
  assert.equal(event.id, 'ea-report-4-1790000000');
  assert.deepEqual(event.identity, { type: 'rockstar', value: 'b'.repeat(40) });
  assert.equal(event.name, 'Reporter');
  assert.deepEqual(event.data, { target: { type: 'rockstar', value: 'd'.repeat(40) }, target_name: 'Suspect', reason: 'aimbot' });
});

test('reports from elsewhere, without a target or against oneself are dropped', async () => {
  const { fx, events, report } = setup();
  fx.invoker = 'cheat_menu';
  await report();
  fx.invoker = 'EasyAdmin';
  await report({ type: 0, reported: undefined });
  await report({ reported: 1 });
  await report({ reported: 9 });
  assert.equal(events.size, 0);
});
