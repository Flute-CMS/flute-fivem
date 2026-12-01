'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sha256, keyId, requestSignature, answerSignature, nextTimestamp } = require('../server/link/sign');
const { openSigned } = require('../server/link/reply');

const TOKEN = 'flute_srv_000000000000000000000000000000000000000000000000';
const NONCE = '0123456789abcdef0123456789abcdef';

test('key id and request signature match the protocol vectors', () => {
  assert.equal(sha256(TOKEN), 'cbe3cc46f0b79ea16de4264ea3ab137794211a5c110fe019f61da62e1bc91e6c');
  assert.equal(sha256('{}'), '44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a');
  assert.equal(keyId(TOKEN), '198d655d2b718c74ee009a316dccfb17');
  assert.equal(
    requestSignature(TOKEN, 1790000000000, 'post', '/api/v1/link/sync', Buffer.from('{}'), NONCE),
    'sha256=509dbb33cb45c3632c295cbc3d9aed2784d5184729aa4210a11be4aa8aa88a29',
  );
});

test('answer signature matches the protocol vector', () => {
  const signed = '{"ok":true,"data":{}}';
  assert.equal(sha256(signed), '4abf9b7abadb46bb07b55d2551254999420515d76e9d5f6542407e892f731d60');
  assert.equal(answerSignature(TOKEN, NONCE, 200, signed), 'sha256=62e84f9e7f19ab2ae80abdd78c0f2841f5f5571eedec5f5091028e4b16a20edd');
});

test('a signed answer is opened only with the right signature', () => {
  const signed = JSON.stringify({ data: { server_id: 7 }, meta: {}, errors: [] });
  const body = JSON.stringify({ signed, signature: answerSignature(TOKEN, NONCE, 200, signed) });
  assert.equal(openSigned(TOKEN, NONCE, 200, body).data.server_id, 7);
  assert.equal(openSigned(TOKEN, 'another-nonce-000', 200, body).error, 'bad_answer_signature');
  assert.equal(openSigned(TOKEN, NONCE, 201, body).error, 'bad_answer_signature');
  const forged = JSON.stringify({ signed: signed.replace('7', '8'), signature: answerSignature(TOKEN, NONCE, 200, signed) });
  assert.equal(openSigned(TOKEN, NONCE, 200, forged).error, 'bad_answer_signature');
});

test('unsigned answers run nothing; a plain 401 is reported as a rejected token', () => {
  const plain = JSON.stringify({ data: { commands: [{ id: 1 }] }, meta: {}, errors: [] });
  const reply = openSigned(TOKEN, NONCE, 200, plain);
  assert.equal(reply.error, 'unsigned_answer');
  assert.equal(reply.data, null);
  assert.equal(openSigned(TOKEN, NONCE, 401, '{"data":null,"errors":[{"code":"unauthorized"}]}').error, 'unauthorized');
  assert.equal(openSigned(TOKEN, NONCE, 502, '<html>').error, 'http_502');
});

test('timestamps never repeat or go back', () => {
  assert.equal(nextTimestamp(0, 1000), 1000);
  assert.equal(nextTimestamp(1000, 1000), 1001);
  assert.equal(nextTimestamp(1500, 1000), 1501);
});
