'use strict';
const crypto = require('crypto');
const { createConfig, isConfigured, urlProblem } = require('./config');
const { createLocale } = require('./locale');
const { createClient } = require('./link/http');
const { CommandQueue } = require('./link/queue');
const { EventBuffer } = require('./link/events');
const { createSync } = require('./link/sync');
const { createPlayers, createCooldown } = require('./players');
const { createBridges } = require('./bridges');
const { createActions } = require('./actions');
const { createMenu } = require('./menu');
const { createAccount } = require('./account');
const { registerConsole } = require('./console');
const { watchTxAdmin } = require('./integrations/txadmin');
const { watchEasyAdmin } = require('./integrations/easyadmin');
const { identityOf } = require('./identity');
const { createStats } = require('./stats');
const { createCombat } = require('./combat');

const VERSION = '1.0.0';
const MENU_CAPABILITIES = { images: true, descriptions: true, html: true, qr: true, colors: false, input: false, max_items_per_page: 10, max_title_len: 48 };

function createApp(fx, { transport } = {}) {
  const config = createConfig(fx);
  const { t, table, code } = createLocale(fx, config);
  const client = createClient({ config, transport });
  const queue = new CommandQueue(fx.kv);
  const events = new EventBuffer(crypto.randomBytes(4).toString('hex'));
  const players = createPlayers(fx);
  const bridges = createBridges(fx);
  const cooldown = createCooldown();
  const now = () => Math.floor(Date.now() / 1000);

  let sync = null;
  const menu = createMenu({ fx, config, client, t, table, locale: code, players, cooldown, onDelivered: () => sync?.soon(2) });
  const actions = createActions({ fx, kv: fx.kv, config, t, now, players, bridges, menu });
  const account = createAccount({ fx, config, client, t, players, cooldown });

  const game = () => (fx.convar('gamename', 'gta5') === 'rdr3' ? 'RedM' : 'FiveM');
  const platform = (available) => ({
    game: 'fivem',
    software: `${game()} ${fx.convar('version', '')}`.trim(),
    plugin: `FluteFiveMConnect/${VERSION}`,
    // Without the Cfx ticket check (sv_lan) any client can claim any license.
    auth_mode: fx.convar('sv_lan', 'false') === 'true' ? 'offline' : 'online',
    capabilities: { actions: available, link: true, menu: MENU_CAPABILITIES },
  });
  const metrics = () => ({
    hostname: fx.convar('sv_projectName', '') || fx.convar('sv_hostname', ''),
    version: fx.convar('version', ''),
    game: fx.convar('gamename', 'gta5'),
  });

  sync = createSync({ fx, config, client, queue, events, actions, players, menu, platform, metrics });
  const stats = createStats({ events, run: crypto.randomBytes(4).toString('hex') });
  const combat = createCombat({ fx, events, players, stats, soon: (s) => sync.soon(s) });

  // Kept from the join: by the time playerDropped fires the player may be gone from the native list.
  const sessions = new Map();

  function watchPlayers() {
    fx.on('playerJoining', (src) => {
      const player = players.bySource(src);
      if (!player?.rockstar) return;
      sessions.set(src, { at: now(), rockstar: player.rockstar, name: player.name });
      fx.kv.set(`seen:${player.rockstar}`, JSON.stringify({ license: player.ids.license, license2: player.ids.license2 }));
      events.add('player.join', identityOf(player.rockstar), player.name);
      sync.soon(1);
    });
    fx.on('playerDropped', (src, reason) => {
      const session = sessions.get(src);
      sessions.delete(src);
      menu.closed(src);
      if (!session) return;
      stats.cut(session.rockstar);
      const data = { seconds: now() - session.at, reason: typeof reason === 'string' ? reason.slice(0, 200) : '' };
      events.add('player.quit', identityOf(session.rockstar), session.name, data);
      sync.soon(1);
    });
  }

  function registerPlayerCommands() {
    const { commands } = config();
    fx.command(commands.link, (src, args) => src > 0 && account.link(src, args), false);
    fx.command(commands.login, (src) => src > 0 && account.login(src), false);
    fx.command(commands.menu, (src) => src > 0 && menu.show(src, null), false);
    fx.command(commands.settings, (src) => src > 0 && menu.show(src, 'core.settings'), false);
    fx.onNet('flute:menu:select', (src, itemId, payload) => menu.select(src, itemId, payload));
    fx.onNet('flute:menu:closed', (src) => menu.closed(src));
  }

  function warnIfNotConfigured(cfg) {
    if (isConfigured(cfg)) return;
    const problem = cfg.url ? urlProblem(cfg.url, cfg.allowInsecureHttp) : null;
    if (cfg.tokenFrom === 'convar flute_token' && !cfg.url) fx.warn('flute_token is set in server.cfg but flute_url is not: that token is sent only to a URL from server.cfg. Not connecting.');
    else if (problem) fx.warn(`Not connecting to ${cfg.url}: ${problem}`);
    else fx.warn('Not connected to a site yet. Run in the server console: flute_setup <site url> <server token>');
  }

  function start() {
    for (const p of players.list()) if (p.rockstar) sessions.set(p.src, { at: now(), rockstar: p.rockstar, name: p.name });
    actions.groups.restore();
    actions.bans.guardConnections();
    actions.comms.watch();
    watchPlayers();
    watchTxAdmin({ fx, events });
    watchEasyAdmin({ fx, events, players });
    registerPlayerCommands();
    if (config().reportDeaths) combat.watch();
    registerConsole({ fx, config, sync, actions, bridges, events });
    fx.on('onResourceStart', (_src, name) => name !== fx.resource && bridges.reset());
    warnIfNotConfigured(config());
    const available = actions.available();
    if (!available.includes('group.add') || (config().allowRaw && !available.includes('raw'))) {
      fx.warn(`Console commands and groups are off: add "add_ace resource.${fx.resource} command allow" to server.cfg`);
    }
    let seconds = 0;
    return setInterval(() => {
      if (++seconds % 60 === 0) {
        combat.prune();
        // While the site is down the deltas keep adding up here instead of crowding deaths out of the event buffer.
        if (sync.state.failures === 0 && stats.cut()) sync.soon(2);
      }
      if (seconds % 5 === 0) {
        try {
          actions.comms.enforce();
        } catch (error) {
          fx.warn(`Voice blocks failed: ${error?.message ?? error}`);
        }
      }
      sync.tick().catch((error) => fx.warn(`Tick failed: ${error?.stack ?? error}`));
    }, 1000);
  }

  return { start, sync, queue, events, actions, menu, account, players, config, stats };
}

module.exports = { createApp, VERSION };
