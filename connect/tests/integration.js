'use strict';
// Runs the plugin against the mock site with FXServer replaced by tests/fake-fx.js, then checks both sides.
const { spawn } = require('child_process');
const path = require('path');
const assert = require('node:assert/strict');
const { createFakeFx, player } = require('./fake-fx');
const { createApp } = require('../server/app');
const { keyId, requestSignature } = require('../server/link/sign');

const PORT = Number(process.env.MOCK_PORT ?? 39000 + Math.floor(Math.random() * 1000));
const URL_ = `http://127.0.0.1:${PORT}`;
const MOCK = path.join(__dirname, 'mock-cms');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function up() {
  for (let i = 0; i < 40; i++) {
    try {
      if ((await (await fetch(`${URL_}/test/health`)).json()).status === 'ok') return;
    } catch {
      // not listening yet
    }
    await wait(250);
  }
  throw new Error('mock site did not start');
}

// The site must refuse a key-id request signed without its nonce, or with another request's nonce.
async function keylessSignatureNeedsTheNonce(token) {
  const path = '/api/v1/link/sync';
  const send = async (signedNonce, sentNonce) => {
    const ts = Date.now();
    const headers = { 'X-Flute-Key': keyId(token), 'X-Flute-Timestamp': String(ts), 'X-Flute-Nonce': sentNonce, 'Content-Type': 'application/json' };
    headers['X-Flute-Signature'] = requestSignature(token, ts, 'POST', path, Buffer.from('{}'), signedNonce);
    return (await fetch(URL_ + path, { method: 'POST', headers, body: '{}' })).status;
  };
  assert.equal(await send('', 'a'.repeat(32)), 401, 'a key-id signature without the nonce was accepted');
  assert.equal(await send('b'.repeat(32), 'a'.repeat(32)), 401, 'a key-id signature over another nonce was accepted');
  assert.equal(await send('c'.repeat(32), 'c'.repeat(32)), 200, 'a correct key-id signature was refused');
  const bearer = await fetch(URL_ + path, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(bearer.status, 401, 'a bearer request was accepted');
}

async function main() {
  const mock = spawn('python3', [path.join(MOCK, 'server.py'), String(PORT)], { stdio: ['ignore', 'ignore', 'inherit'] });
  let timer = null;
  try {
    await up();
    const fx = createFakeFx({
      convars: { flute_url: URL_, flute_token: 'flute_srv_' + '0123456789abcdef'.repeat(3), flute_allow_insecure_http: 'true', flute_allow_raw: 'true', flute_locale: 'ru' },
      players: [player(1, 'a', 'Tester')],
    });
    const app = createApp(fx);
    timer = app.start();
    await fx.emit('playerJoining', 1);
    await fx.run('link', 1, ['VALID123']);
    await fx.run('flute', 1);
    await fx.emit('flute:menu:select', 1, 'core.profile.login', {});

    // Asynchronous on purpose: the plugin's timers must keep running while verify.py polls.
    const verify = await new Promise((resolve) => {
      spawn('python3', [path.join(MOCK, 'verify.py'), URL_, '60', '--with-player'], { stdio: 'inherit' }).on('exit', (status) => resolve({ status }));
    });
    if (verify.status !== 0) console.error('plugin log:', fx.logs, 'executed:', fx.executed);
    assert.equal(verify.status, 0, 'verify.py failed');

    assert.equal(fx.executed.filter((c) => c === 'say FluteFiveMConnect sync test passed').length, 1, 'a re-delivered command ran twice');
    assert.ok(!fx.executed.some((c) => c.includes('quit') || c.includes('too late')), 'a refused or expired command ran');
    assert.ok(fx.chats.some((c) => c.text.startsWith('Almost done')), 'the pending link message was not shown');
    assert.ok(fx.nuis.some((m) => m.type === 'open') && fx.nuis.some((m) => m.type === 'result' && m.open_url), 'menu messages missing');
    assert.ok(fx.chats.some((c) => c.src === -1 && c.text === 'Command queue works'), 'broadcast missing');
    await keylessSignatureNeedsTheNonce(fx.convar('flute_token'));
    console.log('Integration run passed.');
  } finally {
    clearInterval(timer);
    mock.kill();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
