'use strict';
const crypto = require('crypto');

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');

const keyOf = (token) => sha256(Buffer.from(token, 'utf8'));

// Names the server in every request instead of the token; one-way, so neither K nor the token can be read back from it.
const keyId = (token) => sha256(Buffer.from(keyOf(token), 'ascii')).slice(0, 32);

const mac = (token, message) =>
  'sha256=' + crypto.createHmac('sha256', Buffer.from(keyOf(token), 'ascii')).update(message, 'utf8').digest('hex');

// The nonce is signed too, so nobody on the way can pair one request's nonce with another request's answer.
function requestSignature(token, timestampMs, method, target, body, nonce) {
  return mac(token, `${timestampMs}\n${method.toUpperCase()}\n${target}\n${sha256(body)}\n${nonce}`);
}

function answerSignature(token, nonce, status, signed) {
  return mac(token, `response\n${nonce}\n${status}\n${sha256(Buffer.from(signed, 'utf8'))}`);
}

function sameText(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

const newNonce = () => crypto.randomBytes(16).toString('hex');

// The site accepts each timestamp once, so it never repeats or goes back, even when the clock does.
const nextTimestamp = (last, nowMs) => (nowMs > last ? nowMs : last + 1);

module.exports = { sha256, keyId, requestSignature, answerSignature, sameText, newNonce, nextTimestamp };
