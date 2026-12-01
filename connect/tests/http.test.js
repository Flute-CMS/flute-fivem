'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createClient } = require('../server/link/http');
const { keyId, requestSignature, answerSignature } = require('../server/link/sign');
const { createSync } = require('../server/link/sync');
const { CommandQueue } = require('../server/link/queue');
const { EventBuffer } = require('../server/link/events');
const { createFakeFx } = require('./fake-fx');

const TOKEN = 'flute_srv_' + '0123456789abcdef'.repeat(3);
const cfg = () => () => ({ url: 'https://site.example/sub', token: TOKEN });

// Answers like the site: signed with the request's nonce.
const signedReply = (status, envelope, headers = {}) => (url, req) => {
  const signed = JSON.stringify(envelope);
  return { status, headers, text: JSON.stringify({ signed, signature: answerSignature(TOKEN, req.headers['X-Flute-Nonce'], status, signed) }) };
};

test('requests are signed over the exact target, query and sub-directory included', async () => {
  let seen = null;
  const client = createClient({
    config: cfg(),
    transport: async (url, req) => ((seen = { url, req }), signedReply(200, { data: { ok: 1 }, errors: [] })(url, req)),
  });
  const reply = await client.request('GET', '/menu?identity=rockstar%3Aabc&locale=ru');
  assert.equal(reply.data.ok, 1);
  assert.equal(seen.url, 'https://site.example/sub/api/v1/link/menu?identity=rockstar%3Aabc&locale=ru');
  const h = seen.req.headers;
  assert.equal(h['X-Flute-Signature'], requestSignature(TOKEN, Number(h['X-Flute-Timestamp']), 'GET', '/sub/api/v1/link/menu?identity=rockstar%3Aabc&locale=ru', Buffer.from(''), h['X-Flute-Nonce']));
  assert.match(h['X-Flute-Nonce'], /^[0-9a-f]{32}$/);
  assert.equal(h['X-Flute-Key'], keyId(TOKEN));
  assert.equal(h.Authorization, undefined);
  assert.ok(!JSON.stringify(seen).includes(TOKEN));
});

test('a refusal is never followed by the bearer', async () => {
  const sent = [];
  const client = createClient({
    config: cfg(),
    transport: async (url, req) => (sent.push(req.headers), { status: 401, headers: {}, text: '{"data":null,"errors":[{"code":"unauthorized"}]}' }),
  });
  assert.equal((await client.request('POST', '/sync', {})).error, 'unauthorized');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].Authorization, undefined);
  assert.ok(sent[0]['X-Flute-Signature'].startsWith('sha256='));
});

test('timestamps keep increasing within one millisecond', async () => {
  const stamps = [];
  const client = createClient({ config: cfg(), transport: async (url, req) => (stamps.push(Number(req.headers['X-Flute-Timestamp'])), signedReply(200, { data: {} })(url, req)) });
  await Promise.all([client.request('POST', '/sync', {}), client.request('POST', '/sync', {}), client.request('POST', '/sync', {})]);
  assert.ok(stamps[0] < stamps[1] && stamps[1] < stamps[2]);
});

test('a restarting site gets the same request again after Retry-After', async () => {
  const bodies = [];
  const waits = [];
  let calls = 0;
  const client = createClient({
    config: cfg(),
    wait: async (ms) => waits.push(ms),
    transport: async (url, req) => {
      bodies.push(req.body);
      if (++calls < 3) return { status: 503, headers: { 'x-flute-restarting': '1', 'retry-after': '2' }, text: 'Restarting' };
      return signedReply(200, { data: { done: true } })(url, req);
    },
  });
  const reply = await client.request('POST', '/sync', { acks: [1] });
  assert.equal(reply.data.done, true);
  assert.deepEqual(waits, [2000, 2000]);
  assert.equal(new Set(bodies).size, 1);
});

test('a plain 503 is not retried and an unsigned answer is a failure', async () => {
  let calls = 0;
  const client = createClient({ config: cfg(), transport: async () => (calls++, { status: 503, headers: {}, text: 'down' }) });
  assert.equal((await client.request('POST', '/sync', {})).error, 'http_503');
  assert.equal(calls, 1);
  const unsigned = createClient({ config: cfg(), transport: async () => ({ status: 200, headers: {}, text: '{"data":{"commands":[]}}' }) });
  assert.equal((await unsigned.request('POST', '/sync', {})).error, 'unsigned_answer');
});

function syncHarness(replies) {
  const fx = createFakeFx({ convars: { flute_url: 'https://site.example', flute_token: TOKEN } });
  const queue = new CommandQueue(fx.kv);
  const events = new EventBuffer('t');
  const sent = [];
  let clock = 1790000000;
  const client = { request: async (method, path, body) => (sent.push(JSON.parse(JSON.stringify(body))), replies.shift()) };
  const sync = createSync({
    fx, client, queue, events,
    config: () => ({ url: 'https://site.example', token: TOKEN }),
    actions: { available: () => ['raw'], execute: async () => ({ status: 'done' }), groups: { expire() {} } },
    players: { syncList: () => [] },
    menu: { setState() {} },
    platform: (actions) => ({ game: 'fivem', capabilities: { actions } }),
    metrics: () => ({}),
    now: () => clock,
    random: () => 0,
  });
  return { sync, events, queue, sent, advance: (s) => (clock += s), clock: () => clock };
}

const ok = (data = {}) => ({ status: 200, data: { server_id: 3, next_sync: 10, ...data }, error: null });

test('an unanswered event batch is sent again as is, a refused one is dropped', async () => {
  const h = syncHarness([{ status: 0, data: null, error: null }, ok(), { status: 400, data: null, error: 'bad_request' }, ok()]);
  h.events.add('player.join', { type: 'rockstar', value: 'b'.repeat(40) }, 'A');
  await h.sync.sync();
  await h.sync.sync();
  assert.deepEqual(h.sent[0].events, h.sent[1].events);
  assert.equal(h.events.size, 0);
  h.events.add('player.quit', null, null);
  await h.sync.sync();
  await h.sync.sync();
  assert.equal(h.sent[3].events.length, 0);
});

test('acks leave once and the executed id is journaled before that', async () => {
  const h = syncHarness([
    ok({ commands: [{ id: 41, claim_token: 'x', kind: 'raw', command: 'say a' }] }),
    ok({ commands: [{ id: 41, claim_token: 'y', kind: 'raw', command: 'say a' }] }),
    ok(),
  ]);
  await h.sync.sync();
  assert.ok(h.queue.isDone(41));
  await h.sync.sync();
  await h.sync.sync();
  assert.deepEqual(h.sent[1].acks, [{ id: 41, claim_token: 'x', status: 'done' }]);
  assert.deepEqual(h.sent[2].acks, [{ id: 41, claim_token: 'y', status: 'done' }]);
});

test('backoff respects Retry-After on 429 and waits at least a minute on other 4xx', async () => {
  const h = syncHarness([{ status: 429, data: null, error: 'too_many_requests', retryAfter: 90 }, { status: 401, data: null, error: 'unauthorized' }]);
  await h.sync.sync();
  assert.equal(h.sync.state.nextAt - h.clock(), 90);
  await h.sync.sync();
  assert.equal(h.sync.state.nextAt - h.clock(), 60);
  assert.match(h.sync.state.lastError, /did not accept the key/);
});

test('a refused key keeps the queue and events and names the site update', async () => {
  const h = syncHarness([ok({ commands: [{ id: 9, claim_token: 'x', kind: 'action', action: 'menu.refresh', require_online: false, delay: 3600 }] }), { status: 401, data: null, error: 'unauthorized' }, { status: 429, data: null, error: 'too_many_requests', retryAfter: 5 }]);
  await h.sync.sync();
  h.events.add('player.quit', null, null);
  await h.sync.sync();
  assert.match(h.sync.state.lastError, /did not accept the key/);
  await h.sync.sync();
  assert.equal(h.events.size, 1);
  assert.equal(h.queue.queue.length, 1);
});
