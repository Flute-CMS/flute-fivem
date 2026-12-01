'use strict';
const { isOk } = require('./link/reply');
const { TOKEN, isConfigured, urlProblem } = require('./config');

// Console-only commands; the token is never printed back.
function registerConsole({ fx, config, sync, actions, bridges, events }) {
  // Source 0 is the server console and RCON; an in-game admin could point the resource at a site of their own.
  const consoleOnly = (fn) => (src, args) => {
    if (src !== 0) return;
    fn(args);
  };

  fx.command('flute_setup', consoleOnly(async (args) => {
    const [url, token] = args;
    if (fx.convar('flute_token', '')) {
      return fx.log('flute_token is set in server.cfg: the site URL and token come only from flute_url and flute_token there.');
    }
    if (!url || !token) return fx.log('Usage: flute_setup <site url> <server token>');
    const problem = urlProblem(url, config().allowInsecureHttp);
    if (problem) return fx.log(`Not saved: ${problem}.`);
    if (!TOKEN.test(token)) return fx.log('The token must look like flute_srv_ followed by 48 hex characters.');
    fx.kv.set('cfg:url', url.replace(/\/+$/, ''));
    fx.kv.set('cfg:token', token);
    fx.kv.flush();
    if (fx.convar('flute_url', '')) fx.warn('flute_url is also set in server.cfg and wins over flute_setup. Remove it or change it there.');
    fx.log('Saved. Connecting...');
    const reply = await sync.syncNow();
    fx.log(isOk(reply) ? `Connected to ${config().url} (server #${sync.state.serverId})` : `Connection failed: ${sync.describe(reply)}`);
    return undefined;
  }), true);

  fx.command('flute_sync', consoleOnly(async () => {
    if (!isConfigured(config())) return fx.log('Not configured yet. Run flute_setup <site url> <server token>.');
    const reply = await sync.syncNow();
    fx.log(isOk(reply) ? 'Synced.' : `Sync failed: ${sync.describe(reply)}`);
    return undefined;
  }), true);

  fx.command('flute_status', consoleOnly(() => {
    const cfg = config();
    const s = sync.state;
    const ago = s.lastOk ? `${Math.floor(Date.now() / 1000) - s.lastOk} s ago` : 'never';
    const lines = isConfigured(cfg)
      ? [
          `Site: ${cfg.url} (server #${s.serverId || '?'}), token ${cfg.token.slice(0, 16)}... from ${cfg.tokenFrom}`,
          `Last sync: ${ago}${s.lastError ? `; last error: ${s.lastError}` : ''}`,
          `Integrations: ${bridges.summary().join(', ') || 'none'}`,
          `Actions: ${actions.available().join(', ')}`,
          `Events waiting: ${events.size}`,
        ]
      : ['Site: not configured. Run flute_setup <site url> <server token>.'];
    for (const line of lines) fx.log(line);
  }), true);
}

module.exports = { registerConsole };
