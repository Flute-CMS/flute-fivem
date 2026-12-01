'use strict';

const DEDUPE_SECONDS = 24 * 3600;
const MAX_ACKS = 500;
const TERMINAL = new Set(['unsupported_action', 'expired', 'invalid_args']);

const outcome = {
  done: () => ({ status: 'done' }),
  failed: (reason) => ({ status: 'failed', reason }),
  deferred: (reason, retryIn = 60) => ({ status: 'deferred', reason, retry_in: retryIn }),
};

function parseTime(value) {
  if (typeof value !== 'string' || value === '') return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

function parseCommand(json) {
  if (!json || typeof json !== 'object' || !Number.isInteger(json.id)) return null;
  const player = json.player && typeof json.player === 'object' ? json.player : null;
  const identity = player?.identity && typeof player.identity === 'object' ? player.identity : null;
  return {
    id: json.id,
    claim_token: typeof json.claim_token === 'string' ? json.claim_token : '',
    kind: json.kind === 'raw' ? 'raw' : 'action',
    command: typeof json.command === 'string' ? json.command : '',
    action: typeof json.action === 'string' ? json.action : '',
    args: json.args && typeof json.args === 'object' && !Array.isArray(json.args) ? json.args : {},
    identity: identity && typeof identity.type === 'string' && typeof identity.value === 'string' ? { type: identity.type, value: identity.value } : null,
    name: typeof player?.name === 'string' ? player.name : '',
    require_online: json.require_online === true,
    delay: Number.isFinite(json.delay) && json.delay > 0 ? Math.floor(json.delay) : 0,
    expires_at: parseTime(json.expires_at),
    received_at: 0,
  };
}

class CommandQueue {
  constructor(kv) {
    this.kv = kv;
    this.running = new Map();
    const saved = safeJson(kv.get('state'));
    this.queue = Array.isArray(saved?.queue) ? saved.queue : [];
    this.acks = Array.isArray(saved?.acks) ? saved.acks : [];
  }

  isDone(id) {
    return this.kv.get(`done:${id}`) !== null;
  }

  receive(json, now) {
    const command = parseCommand(json);
    if (!command) return 'malformed';
    if (this.isDone(command.id)) {
      this.addAck({ id: command.id, claim_token: command.claim_token, status: 'done' });
      return 'duplicate';
    }
    // Offered again after the site's claim timeout: only the newest claim token is accepted.
    const known = this.queue.find((c) => c.id === command.id) ?? this.running.get(command.id);
    if (known) {
      known.claim_token = command.claim_token;
      return 'already';
    }
    command.received_at = now;
    this.queue.push(command);
    return 'queued';
  }

  // Takes the commands whose delay has passed; expired ones are answered here and never run.
  takeDue(now) {
    const due = [];
    this.queue = this.queue.filter((command) => {
      if (command.expires_at > 0 && command.expires_at <= now) {
        this.finish(command, outcome.failed('expired'), now);
        return false;
      }
      if (command.received_at + command.delay > now) return true;
      this.running.set(command.id, command);
      due.push(command);
      return false;
    });
    return due;
  }

  finish(command, result, now) {
    this.running.delete(command.id);
    // The site re-offers an online-only command by the player list; a pause would hold it back after the join.
    const retryIn = result.status === 'deferred' && !command.require_online ? result.retry_in : undefined;
    const ack = { id: command.id, claim_token: command.claim_token, status: result.status };
    if (result.reason) ack.reason = result.reason;
    if (retryIn) ack.retry_in = retryIn;
    // A plain failure is retried by the site and must run again; only final answers are remembered.
    if (result.status === 'done' || (result.status === 'failed' && TERMINAL.has(result.reason))) {
      this.kv.set(`done:${command.id}`, String(now));
    }
    this.addAck(ack);
  }

  addAck(ack) {
    this.acks.push(ack);
    if (this.acks.length > MAX_ACKS) this.acks.splice(0, this.acks.length - MAX_ACKS);
  }

  pendingAcks(limit) {
    return this.acks.slice(0, limit);
  }

  confirmAcks(sent) {
    const sentSet = new Set(sent);
    this.acks = this.acks.filter((ack) => !sentSet.has(ack));
  }

  prune(now) {
    for (const key of this.kv.keys('done:')) {
      const at = Number(this.kv.get(key));
      if (!Number.isFinite(at) || now - at > DEDUPE_SECONDS) this.kv.del(key);
    }
  }

  // Executed ids reach the disk before their acks can leave: a crash must not run them twice.
  save() {
    this.kv.set('state', JSON.stringify({ queue: [...this.queue, ...this.running.values()], acks: this.acks }));
    this.kv.flush();
  }
}

function safeJson(text) {
  if (typeof text !== 'string') return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

module.exports = { CommandQueue, parseCommand, parseTime, outcome, safeJson, TERMINAL };
