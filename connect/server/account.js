'use strict';
const { isOk } = require('./link/reply');
const { isConfigured } = require('./config');
const { identityOf } = require('./identity');

const ERRORS = {
  link_code_invalid: 'link_invalid',
  already_linked: 'link_taken',
  too_many_requests: 'too_many',
  not_linked: 'not_linked',
  login_disabled: 'login_disabled',
  identity_unverified: 'identity_unverified',
};

// /link and /login: the site answers in the account's language, the plugin only adds its own lines.
function createAccount({ fx, config, client, t, players, cooldown }) {
  const say = (src, text) => fx.chat(src, t('prefix'), text);

  function ready(src) {
    const player = players.bySource(src);
    if (!player?.rockstar) return say(src, t('no_identity'));
    if (!isConfigured(config())) return say(src, t('not_configured'));
    if (!cooldown(`account:${src}`, 3000)) return say(src, t('cooldown'));
    return player;
  }

  const fail = (src, reply) => say(src, t(ERRORS[reply.error] ?? 'site_error', { cmd: config().commands.link }));

  async function link(src, args) {
    const code = String(args[0] ?? '').trim();
    if (!/^[A-Za-z0-9]{4,16}$/.test(code)) return say(src, t('link_usage', { cmd: config().commands.link }));
    const player = ready(src);
    if (!player?.rockstar) return undefined;
    const reply = await client.request('POST', '/accounts/link', { identity: identityOf(player.rockstar), name: player.name, code });
    if (!isOk(reply)) return fail(src, reply);
    const data = reply.data;
    if (data.pending === true) return say(src, typeof data.message === 'string' && data.message ? data.message : t('link_pending'));
    return say(src, t('link_already', { name: typeof data.name === 'string' ? data.name : '' }));
  }

  async function login(src) {
    const player = ready(src);
    if (!player?.rockstar) return undefined;
    const reply = await client.request('POST', '/accounts/login-url', { identity: identityOf(player.rockstar) });
    if (!isOk(reply) || typeof reply.data.url !== 'string') return fail(src, reply);
    say(src, t('login_url', { url: reply.data.url }));
    fx.nui(src, { type: 'url', url: reply.data.url, mode: 'qr', labels: { menu_link_hint: t('login_hint'), menu_copy: t('menu_copy'), menu_copied: t('menu_copied'), menu_close: t('menu_close') } });
    return undefined;
  }

  return { link, login };
}

module.exports = { createAccount };
