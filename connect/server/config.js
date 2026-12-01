'use strict';
const { DEFAULT_BLACKLIST } = require('./actions/basic');

const TOKEN = /^flute_srv_[0-9a-f]{48}$/;
const truthy = (value) => ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
const list = (value) => String(value).split(',').map((s) => s.trim()).filter(Boolean);

// Convars from server.cfg win; flute_setup keeps its values in the KVP so they survive restarts.
function createConfig(fx) {
  return () => {
    const tokenConvar = fx.convar('flute_token', '').trim();
    const urlConvar = fx.convar('flute_url', '').trim();
    const blacklist = list(fx.convar('flute_raw_blacklist', ''));
    return {
      // A token from server.cfg goes only to the URL from server.cfg: a saved flute_setup URL must not redirect it.
      url: (tokenConvar ? urlConvar : urlConvar || fx.kv.get('cfg:url') || '').replace(/\/+$/, ''),
      token: tokenConvar || fx.kv.get('cfg:token') || '',
      tokenFrom: tokenConvar ? 'convar flute_token' : 'flute_setup',
      allowInsecureHttp: truthy(fx.convar('flute_allow_insecure_http', 'false')),
      allowRaw: truthy(fx.convar('flute_allow_raw', 'false')),
      allowPrivilegedGroups: truthy(fx.convar('flute_allow_privileged_groups', 'false')),
      protectedGroups: list(fx.convar('flute_protected_groups', 'admin,superadmin,god,owner,root')).map((g) => g.toLowerCase()),
      rawBlacklist: blacklist.length > 0 ? blacklist : DEFAULT_BLACKLIST,
      locale: fx.convar('flute_locale', 'en').trim().toLowerCase(),
      reportDeaths: truthy(fx.convar('flute_report_deaths', 'true')),
      commands: {
        link: fx.convar('flute_cmd_link', 'link'),
        login: fx.convar('flute_cmd_login', 'login'),
        menu: fx.convar('flute_cmd_menu', 'flute'),
        settings: fx.convar('flute_cmd_settings', 'settings'),
      },
    };
  };
}

// null when the resource may talk to this URL, else why not. Plain http shows the whole exchange to anyone on the way.
function urlProblem(url, allowInsecureHttp) {
  if (!/^https?:\/\/[^\s/]+/.test(url)) return 'the site URL must start with https://';
  if (url.startsWith('http://') && !allowInsecureHttp) {
    return 'http:// is refused: use https://, or set flute_allow_insecure_http true when the site is on this machine';
  }
  return null;
}

const isConfigured = (cfg) => urlProblem(cfg.url, cfg.allowInsecureHttp) === null && TOKEN.test(cfg.token);

module.exports = { createConfig, isConfigured, urlProblem, TOKEN };
