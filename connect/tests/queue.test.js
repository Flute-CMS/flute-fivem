'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { CommandQueue, outcome } = require('../server/link/queue');
const { createFakeFx } = require('./fake-fx');

const cmd = (id, extra = {}) => ({ id, claim_token: `c${id}`, kind: 'raw', command: 'say hi', args: {}, player: null, require_online: false, delay: 0, expires_at: null, attempt: 1, ...extra });

test('a done id is answered done again without running', () => {
  const fx = createFakeFx();
  const q = new CommandQueue(fx.kv);
  assert.equal(q.receive(cmd(1), 100), 'queued');
  const [c] = q.takeDue(100);
  q.finish(c, outcome.done(), 100);
  q.confirmAcks(q.pendingAcks(100));
  assert.equal(q.receive(cmd(1, { claim_token: 'new' }), 200), 'duplicate');
  assert.equal(q.takeDue(200).length, 0);
  assert.deepEqual(q.pendingAcks(10), [{ id: 1, claim_token: 'new', status: 'done' }]);
});

test('the journal survives a restart', () => {
  const fx = createFakeFx();
  const q = new CommandQueue(fx.kv);
  q.receive(cmd(5), 100);
  q.finish(q.takeDue(100)[0], outcome.done(), 100);
  q.save();
  const again = new CommandQueue(fx.kv);
  assert.equal(again.receive(cmd(5), 150), 'duplicate');
  assert.equal(again.pendingAcks(10).length, 2);
});

test('a plain failure runs again, a terminal one does not', () => {
  const fx = createFakeFx();
  const q = new CommandQueue(fx.kv);
  q.receive(cmd(1), 0);
  q.receive(cmd(2), 0);
  const [a, b] = q.takeDue(0);
  q.finish(a, outcome.failed('Unknown command'), 0);
  q.finish(b, outcome.failed('invalid_args'), 0);
  assert.equal(q.receive(cmd(1), 1), 'queued');
  assert.equal(q.receive(cmd(2), 1), 'duplicate');
});

test('a command offered again while it runs is not started twice and keeps the newest claim token', () => {
  const fx = createFakeFx();
  const q = new CommandQueue(fx.kv);
  q.receive(cmd(9), 0);
  const [running] = q.takeDue(0);
  assert.equal(q.receive(cmd(9, { claim_token: 'second' }), 1), 'already');
  assert.equal(q.takeDue(1).length, 0);
  q.finish(running, outcome.done(), 2);
  assert.equal(q.pendingAcks(10)[0].claim_token, 'second');
});

test('delay holds a command back, an expired one is answered expired', () => {
  const fx = createFakeFx();
  const q = new CommandQueue(fx.kv);
  const now = 1790000000;
  q.receive(cmd(1, { delay: 30 }), now);
  q.receive(cmd(2, { expires_at: '2026-01-01T00:00:00+00:00' }), now);
  assert.equal(q.takeDue(now + 10).length, 0);
  assert.deepEqual(q.pendingAcks(10), [{ id: 2, claim_token: 'c2', status: 'failed', reason: 'expired' }]);
  assert.equal(q.takeDue(now + 30)[0].id, 1);
});

test('deferred keeps retry_in only when the command does not wait for the player list', () => {
  const fx = createFakeFx();
  const q = new CommandQueue(fx.kv);
  q.receive(cmd(1, { require_online: true }), 0);
  q.receive(cmd(2), 0);
  const [a, b] = q.takeDue(0);
  q.finish(a, outcome.deferred('player_offline'), 0);
  q.finish(b, outcome.deferred('inventory_full', 60), 0);
  const acks = q.pendingAcks(10);
  assert.equal(acks[0].retry_in, undefined);
  assert.equal(acks[1].retry_in, 60);
  assert.equal(q.receive(cmd(1), 1), 'queued');
});

test('ids older than 24 hours are forgotten', () => {
  const fx = createFakeFx();
  const q = new CommandQueue(fx.kv);
  q.receive(cmd(1), 0);
  q.finish(q.takeDue(0)[0], outcome.done(), 0);
  q.prune(3600);
  assert.equal(q.isDone(1), true);
  q.prune(24 * 3600 + 1);
  assert.equal(q.isDone(1), false);
});

test('malformed commands are skipped', () => {
  const q = new CommandQueue(createFakeFx().kv);
  assert.equal(q.receive({ id: 'x' }, 0), 'malformed');
  assert.equal(q.receive(null, 0), 'malformed');
});
