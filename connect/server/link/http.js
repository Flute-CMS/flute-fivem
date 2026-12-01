'use strict';
const http = require('http');
const https = require('https');
const { keyId, requestSignature, newNonce, nextTimestamp } = require('./sign');
const { openSigned } = require('./reply');

const TIMEOUT_MS = 15000;
const RESTART_RETRIES = 3;

function nodeTransport(url, { method, headers, body }) {
  return new Promise((resolve) => {
    const target = new URL(url);
    const lib = target.protocol === 'https:' ? https : http;
    // Explicit, so NODE_TLS_REJECT_UNAUTHORIZED=0 set by another resource in the same process cannot switch the check off.
    const req = lib.request(target, { method, headers, timeout: TIMEOUT_MS, rejectUnauthorized: true }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', () => resolve({ status: 0, headers: {}, text: '' }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', () => resolve({ status: 0, headers: {}, text: '' }));
    if (body) req.write(body);
    req.end();
  });
}

function retryAfterSeconds(headers) {
  const value = Number.parseInt(headers?.['retry-after'] ?? '', 10);
  return Number.isFinite(value) && value > 0 ? Math.min(value, 300) : null;
}

function createClient({ config, transport = nodeTransport, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let lastTimestamp = 0;

  async function once(method, path, json) {
    const { url, token } = config();
    const full = url + '/api/v1/link' + path;
    const target = new URL(full);
    const requestTarget = target.pathname + target.search;
    const body = json === undefined ? '' : JSON.stringify(json);
    // The token never leaves the server: the key id names it, the signature proves it.
    const headers = { Accept: 'application/json', 'X-Flute-Key': keyId(token) };
    if (body) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = String(Buffer.byteLength(body));
    }
    const nonce = newNonce();
    lastTimestamp = nextTimestamp(lastTimestamp, Date.now());
    headers['X-Flute-Nonce'] = nonce;
    headers['X-Flute-Timestamp'] = String(lastTimestamp);
    headers['X-Flute-Signature'] = requestSignature(token, lastTimestamp, method, requestTarget, Buffer.from(body, 'utf8'), nonce);

    const res = await transport(full, { method, headers, body });
    const restarting = res.status === 503 && String(res.headers?.['x-flute-restarting'] ?? '') === '1';
    const reply = restarting
      ? { status: 503, data: null, error: 'restarting', message: null }
      : res.status === 0
        ? { status: 0, data: null, error: null, message: null }
        : openSigned(token, nonce, res.status, res.text);
    reply.retryAfter = retryAfterSeconds(res.headers);
    return reply;
  }

  // A 503 marked as a restart ran nothing on the site, so the same request is simply sent again.
  async function request(method, path, json) {
    let reply = await once(method, path, json);
    for (let i = 0; i < RESTART_RETRIES && reply.error === 'restarting'; i++) {
      await wait((reply.retryAfter ?? 1) * 1000);
      reply = await once(method, path, json);
    }
    return reply;
  }

  return { request };
}

module.exports = { createClient, nodeTransport };
