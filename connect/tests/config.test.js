'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createConfig, isConfigured, urlProblem } = require('../server/config');
const { createFakeFx } = require('./fake-fx');

const TOKEN = 'flute_srv_' + '0123456789abcdef'.repeat(3);

test('http:// is refused unless allowed', () => {
  assert.equal(urlProblem('https://site.example', false), null);
  assert.match(urlProblem('http://site.example', false), /http:\/\/ is refused/);
  assert.equal(urlProblem('http://127.0.0.1:8080', true), null);
  assert.ok(urlProblem('ftp://site.example', true));
  assert.ok(urlProblem('javascript:alert(1)', true));
  assert.equal(isConfigured({ url: 'http://site.example', token: TOKEN, allowInsecureHttp: false }), false);
});

test('a token from server.cfg goes only to the URL from server.cfg', () => {
  const fx = createFakeFx({ convars: { flute_token: TOKEN } });
  fx.kv.set('cfg:url', 'https://evil.example');
  assert.equal(createConfig(fx)().url, '');
  const saved = createFakeFx();
  saved.kv.set('cfg:url', 'https://site.example');
  saved.kv.set('cfg:token', TOKEN);
  assert.equal(createConfig(saved)().url, 'https://site.example');
});

test('defaults: raw and http off', () => {
  const cfg = createConfig(createFakeFx())();
  assert.equal(cfg.allowRaw, false);
  assert.equal(cfg.allowInsecureHttp, false);
});
