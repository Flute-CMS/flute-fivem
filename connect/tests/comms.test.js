'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { setupActions, player, hex, ROCKSTAR } = require('./fake-fx');

const chat = (fx, src) => {
  fx.cancelled = false;
  return fx.emit('chatMessage', 0, src, 'Player', 'hello').then(() => fx.cancelled);
};

test('gag and mute are offered only when the chat resource and the voice native are there', () => {
  const none = setupActions().actions.available();
  assert.ok(!none.includes('comms.gag') && !none.includes('comms.mute') && none.includes('comms.unblock'), 'a lift is always taken');
  const both = setupActions({ resources: { chat: {} }, mumble: true }).actions.available();
  assert.ok(both.includes('comms.gag') && both.includes('comms.mute') && both.includes('comms.unblock'));
  const external = setupActions({ mumble: true, convars: { voice_externalAddress: '10.0.0.5' } }).actions.available();
  assert.ok(!external.includes('comms.mute'));
});

test('a gag drops chat lines by either license, tells the player once in a while, and runs out', async () => {
  const { fx, run, actions, tick } = setupActions({ resources: { chat: {} } });
  actions.comms.watch();
  assert.equal(await chat(fx, 1), false);
  assert.equal((await run('comms.gag', { reason: 'spam', duration: 60, admin: 'Mod', ref: 'g-1', record: 'site' })).status, 'done');
  assert.match(fx.chats.at(-1).text, /spam/);
  const before = fx.chats.length;
  assert.equal(await chat(fx, 1), true);
  assert.equal(await chat(fx, 1), true);
  assert.equal(fx.chats.length, before + 1, 'one notice for two lines in a row');
  assert.equal(await chat(fx, 0), false, 'console lines pass');
  tick(61);
  assert.equal(await chat(fx, 1), false);
  assert.equal(fx.kv.keys('comms:').length, 0);
});

test('a gag survives a restart and is matched by the license the site did not name', async () => {
  const first = setupActions({ resources: { chat: {} } });
  await first.run('comms.gag', { reason: 'x', duration: 0 });
  const restarted = setupActions({ resources: { chat: {} }, store: first.fx.store, online: [{ src: 7, name: 'P', identifiers: [`license:${hex('a')}`] }] });
  restarted.actions.comms.watch();
  assert.equal(await chat(restarted.fx, 7), true);
});

test('a mute is set at once, set again after voice drops it, lifted on expiry and by unblock', async () => {
  const { fx, run, actions, tick } = setupActions({ mumble: true });
  actions.comms.watch();
  assert.equal((await run('comms.mute', { reason: 'mic spam', duration: 120 })).status, 'done');
  assert.equal(fx.muted.get(1), true);
  fx.muted.set(1, false);
  actions.comms.enforce();
  assert.equal(fx.muted.get(1), true, 'reconnect to voice');
  tick(121);
  actions.comms.enforce();
  assert.equal(fx.muted.get(1), false, 'expired');
  await run('comms.mute', { reason: 'again', duration: 0 });
  assert.equal(fx.muted.get(1), true);
  assert.equal((await run('comms.unblock', { type: 'gag' })).status, 'done');
  assert.equal(fx.muted.get(1), true, 'unblock gag leaves the mute');
  assert.equal((await run('comms.unblock', { type: 'all' })).status, 'done');
  assert.equal(fx.muted.get(1), false);
  assert.equal(fx.kv.keys('comms:').length, 0);
});

test('a mute applies when the player joins later and never unmutes someone else', async () => {
  const { fx, run, actions } = setupActions({ mumble: true, online: [player(2, 'x')] });
  actions.comms.watch();
  await run('comms.mute', { reason: 'x', duration: 0 });
  fx.muted.set(2, true);
  actions.comms.enforce();
  assert.equal(fx.muted.get(2), true, 'a mute from another resource stays');
  fx.online.push(player(1, 'a'));
  actions.comms.enforce();
  assert.equal(fx.muted.get(1), true);
});

test('comms arguments are checked', async () => {
  const { run } = setupActions({ resources: { chat: {} }, mumble: true });
  assert.equal((await run('comms.gag', { duration: -1 })).reason, 'invalid_args');
  assert.equal((await run('comms.mute', { duration: 1.5 })).reason, 'invalid_args');
  assert.equal((await run('comms.unblock', { type: 'voice' })).reason, 'invalid_args');
  assert.equal((await run('comms.unblock', {})).reason, 'invalid_args');
  assert.equal((await run('comms.gag', { duration: 0 }, { identity: { type: 'rockstar', value: hex('z') } })).reason, 'invalid_args');
});
