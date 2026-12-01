'use strict';
const { isOk } = require('./reply');
const { isConfigured } = require('../config');

const ACK_BATCH = 100;

// Seconds to wait after the n-th failure in a row: half of the window fixed, half random.
function backoff(failures, max, random01) {
  const window = Math.min(2 * 2 ** Math.min(Math.max(failures, 1) - 1, 16), max);
  return window / 2 + (random01 * window) / 2;
}

const ERRORS = {
  unauthorized: 'the site did not accept the key: reset the token in the admin panel and set it again, or update the site',
  invalid_signature: 'the signature was rejected: check the server clock (60 s tolerance)',
  unsigned_answer: 'the site did not sign its answer: update the site. Nothing from it was run',
  bad_answer_signature: 'the answer is signed wrongly: it did not come from the site, or the token differs. Nothing from it was run',
  restarting: 'the site is restarting',
};

function describe(reply) {
  if (reply.error && ERRORS[reply.error]) return ERRORS[reply.error];
  if (reply.status === 0 && !reply.error) return 'the site is unreachable';
  return `${reply.error ?? `http_${reply.status}`}${reply.message ? `: ${reply.message}` : ''}`;
}

function createSync({ fx, config, client, queue, events, actions, players, menu, platform, metrics, now = () => Math.floor(Date.now() / 1000), random = Math.random }) {
  const state = { failures: 0, lastOk: 0, lastError: null, serverId: 0, nextAt: 0, inFlight: false, sentAt: 0, running: false };
  const waiters = [];
  let ticks = 0;

  const soon = (seconds) => {
    state.nextAt = Math.min(state.nextAt, now() + seconds);
  };

  async function runDue() {
    if (state.running) return;
    state.running = true;
    try {
      const queued = queue.queue.length;
      const due = queue.takeDue(now());
      for (const command of due) {
        let result;
        try {
          result = await actions.execute(command);
        } catch (error) {
          fx.warn(`Command #${command.id} (${command.action || 'raw'}) failed: ${error?.message ?? error}`);
          result = { status: 'failed', reason: 'exception' };
        }
        queue.finish(command, result, now());
        queue.save();
      }
      if (due.length > 0) soon(2);
      else if (queue.queue.length !== queued) queue.save();
    } finally {
      state.running = false;
    }
  }

  function onSynced(data, sentAcks) {
    state.failures = 0;
    state.lastOk = now();
    state.lastError = null;
    state.serverId = Number.isInteger(data.server_id) ? data.server_id : 0;
    events.confirm();
    queue.confirmAcks(sentAcks);
    for (const command of Array.isArray(data.commands) ? data.commands : []) queue.receive(command, now());
    menu.setState(data.menu_enabled !== false, typeof data.menu_version === 'string' ? data.menu_version : null);
    const next = Number.isFinite(data.next_sync) ? Math.max(2, Math.min(120, data.next_sync)) : 10;
    state.nextAt = now() + (events.size > 0 || queue.pendingAcks(1).length > 0 ? 2 : next);
  }

  function onFailed(reply) {
    state.failures++;
    let delay = backoff(state.failures, 300, random());
    if (reply.status === 429) {
      delay = Math.max(delay, reply.retryAfter ?? 60);
    } else if (reply.status >= 400 && reply.status < 500) {
      // The site refused this exact request: sending the same events again would loop forever.
      if (reply.status !== 401) events.confirm();
      delay = Math.max(delay, 60);
    }
    state.nextAt = now() + Math.ceil(delay);
    state.lastError = describe(reply);
    if (state.failures === 1 || state.failures % 10 === 0) fx.warn(`Sync failed (${state.lastError}); next try in ${Math.ceil(delay)} s`);
  }

  async function sync() {
    const cfg = config();
    if (!isConfigured(cfg) || state.inFlight) return null;
    state.inFlight = true;
    state.sentAt = now();
    const acks = queue.pendingAcks(ACK_BATCH);
    const body = {
      platform: platform(actions.available()),
      full: true,
      uptime: fx.uptime(),
      max_players: Number(fx.convar('sv_maxclients', '32')) || 32,
      metrics: metrics(),
      players: players.syncList(),
      acks,
      events: events.batch(),
    };
    let reply;
    try {
      reply = await client.request('POST', '/sync', body);
    } finally {
      state.inFlight = false;
    }
    if (isOk(reply)) {
      onSynced(reply.data, acks);
      queue.save();
      await runDue();
    } else {
      onFailed(reply);
    }
    for (const resolve of waiters.splice(0)) resolve(reply);
    return reply;
  }

  async function tick() {
    if (!isConfigured(config())) return;
    await runDue();
    ticks++;
    if (ticks % 30 === 0) actions.groups.expire();
    if (ticks % 3600 === 1) queue.prune(now());
    // A request whose answer never came must not stop the loop for good.
    if (state.inFlight && now() - state.sentAt > 90) state.inFlight = false;
    if (!state.inFlight && now() >= state.nextAt) await sync();
  }

  // Resolves with the answer of the next sync (flute_setup, flute_sync).
  function syncNow() {
    const promise = new Promise((resolve) => waiters.push(resolve));
    state.nextAt = 0;
    return promise;
  }

  return { tick, sync, syncNow, soon, state, describe };
}

module.exports = { createSync, backoff };
