'use strict';
const crypto = require('crypto');
const { isOk } = require('./link/reply');
const { isConfigured } = require('./config');
const { identityOf } = require('./identity');

const ITEM_ID = /^[a-z0-9][a-z0-9_.:-]{0,127}$/;
const LABELS = ['menu_back', 'menu_close', 'menu_yes', 'menu_no', 'menu_on', 'menu_off', 'menu_link_hint', 'menu_copy', 'menu_copied', 'menu_empty', 'menu_error', 'menu_move', 'menu_pick'];

// The site builds the tree; this side fetches it, caches it per player and relays clicks.
function createMenu({ fx, config, client, t, table, locale, players, cooldown, onDelivered }) {
  const cache = new Map();
  const open = new Map();
  let enabled = true;
  let version = null;

  function setState(isEnabled, newVersion) {
    if (newVersion !== null && newVersion !== version) {
      version = newVersion;
      cache.clear();
    }
    enabled = isEnabled;
    if (!enabled) closeAll();
  }

  function drop(rockstar) {
    if (rockstar === null) cache.clear();
    else cache.delete(rockstar);
  }

  function closeAll() {
    for (const src of open.keys()) fx.nui(src, { type: 'close' });
    open.clear();
  }

  const say = (src, key, vars) => fx.chat(src, t('prefix'), t(key, vars));

  async function fetchTree(player) {
    const query = `identity=${encodeURIComponent(`rockstar:${player.rockstar}`)}&locale=${locale()}&name=${encodeURIComponent(player.name)}`;
    const reply = await client.request('GET', `/menu?${query}`);
    if (!isOk(reply)) return { error: reply.error === 'feature_disabled' ? 'menu_disabled' : 'site_error' };
    if (reply.data.enabled === false) return { error: 'menu_disabled' };
    if (!reply.data.root || typeof reply.data.root !== 'object') return { error: 'menu_empty' };
    cache.set(player.rockstar, reply.data.root);
    return { root: reply.data.root };
  }

  async function show(src, start) {
    const player = players.bySource(src);
    if (!player?.rockstar) return say(src, 'no_identity');
    if (!isConfigured(config())) return say(src, 'not_configured');
    if (!enabled) return say(src, 'menu_disabled');
    if (!cooldown(`menu:${src}`, 1000)) return undefined;
    const tree = cache.has(player.rockstar) ? { root: cache.get(player.rockstar) } : await fetchTree(player);
    if (tree.error) return say(src, tree.error);
    open.set(src, player.rockstar);
    fx.nui(src, { type: 'open', root: tree.root, start: typeof start === 'string' ? start : null, labels: table(LABELS) });
    return undefined;
  }

  async function select(src, itemId, payload) {
    const rockstar = open.get(src);
    if (!rockstar || typeof itemId !== 'string' || !ITEM_ID.test(itemId)) return;
    if (!cooldown(`select:${src}`, 400)) return;
    const body = { request_id: crypto.randomBytes(16).toString('hex') };
    if (payload?.confirmed === true) body.confirmed = true;
    if (typeof payload?.value === 'boolean') body.value = payload.value;

    const reply = await client.request('POST', '/menu/action', { identity: identityOf(rockstar), item_id: itemId, payload: body });
    if (!isOk(reply)) {
      if (reply.error === 'feature_disabled') {
        open.delete(src);
        fx.nui(src, { type: 'close' });
        return say(src, 'menu_disabled');
      }
      if (reply.error === 'unknown_menu_item') drop(rockstar);
      const known = reply.error === 'menu_item_disabled' || reply.error === 'insufficient_funds' || reply.error === 'purchases_blocked';
      return fx.nui(src, { type: 'result', result: 'error', message: known && reply.message ? reply.message : t('site_error') });
    }

    const data = reply.data;
    fx.nui(src, {
      type: 'result',
      result: typeof data.result === 'string' ? data.result : 'ok',
      message: typeof data.message === 'string' ? data.message : '',
      notify: data.notify && typeof data.notify === 'object' ? data.notify : null,
      open_url: data.open_url && typeof data.open_url.url === 'string' ? data.open_url : null,
      confirm: data.confirm ?? null,
      item_id: itemId,
    });
    if (data.result === 'ok') onDelivered();
    if (data.refresh === true) {
      drop(rockstar);
      const tree = await fetchTree({ rockstar, name: fx.playerName(src) });
      if (tree.root) fx.nui(src, { type: 'update', root: tree.root });
    }
    return undefined;
  }

  const closed = (src) => open.delete(src);

  return { setState, drop, show, select, closed, isEnabled: () => enabled };
}

module.exports = { createMenu };
