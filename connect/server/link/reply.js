'use strict';
const { answerSignature, sameText } = require('./sign');

function parseEnvelope(status, text) {
  const reply = { status, data: null, error: null, message: null };
  if (!text) return reply;
  let envelope;
  try {
    envelope = JSON.parse(text);
  } catch {
    reply.message = 'not a JSON answer';
    return reply;
  }
  if (envelope && typeof envelope.data === 'object' && !Array.isArray(envelope.data)) reply.data = envelope.data;
  const first = Array.isArray(envelope?.errors) ? envelope.errors[0] : null;
  if (first && typeof first === 'object') {
    reply.error = typeof first.code === 'string' ? first.code : null;
    reply.message = typeof first.message === 'string' ? first.message : null;
  }
  return reply;
}

// Nothing from an unsigned or wrongly signed answer is believed; a plain 401 is the one answer the site cannot sign.
function openSigned(token, nonce, status, text) {
  let outer = null;
  try {
    outer = text ? JSON.parse(text) : null;
  } catch {
    outer = null;
  }
  const signed = typeof outer?.signed === 'string' ? outer.signed : null;
  const signature = typeof outer?.signature === 'string' ? outer.signature : null;
  if (signed === null || signature === null) {
    if (status === 401) return { status: 401, data: null, error: 'unauthorized', message: null };
    return { status: 0, data: null, error: status >= 500 ? `http_${status}` : 'unsigned_answer', message: null };
  }
  if (!sameText(signature, answerSignature(token, nonce, status, signed))) {
    return { status: 0, data: null, error: 'bad_answer_signature', message: null };
  }
  return parseEnvelope(status, signed);
}

const isOk = (reply) => reply.status >= 200 && reply.status < 300 && reply.data !== null;

module.exports = { parseEnvelope, openSigned, isOk };
