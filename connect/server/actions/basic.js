'use strict';
const { outcome } = require('../link/queue');

// Always checked, whatever flute_raw_blacklist says: indirection, code loading, permissions and the resource's own settings.
const CORE_BLACKLIST = [
  'alias', 'unalias', 'exec', 'vstr', '+vstr', '-vstr', 'bind', 'rcon', 'rcon_*', 'quit',
  'run', 'crun', 'runcode', 'start', 'stop', 'ensure', 'restart', 'refresh',
  'add_ace', 'add_principal', 'remove_*', 'add_unsafe_*', 'add_filesystem_permission', 'add_convar_permission',
  'set', 'sets', 'setr', 'seta', 'flute_*',
];

const DEFAULT_BLACKLIST = [
  'quit', 'exec', 'alias', 'unalias', 'vstr', '+vstr', '-vstr', 'wait', 'toggle', 'cmdlist', 'con_*',
  'start', 'stop', 'ensure', 'restart', 'refresh',
  'add_ace', 'add_principal', 'remove_*', 'add_unsafe_*', 'add_filesystem_permission', 'add_convar_permission',
  'set', 'sets', 'setr', 'seta', 'rcon_*', 'sv_*', 'steam_webapikey', 'mysql_*', 'onesync*', 'endpoint_*', 'txa*', 'flute_*',
  'run', 'crun', 'runcode', 'profiler', 'neteventlog',
];

// Only printable ASCII and the line breaks the console splits on: anything else may parse differently there.
const UNSAFE = /[^\x20-\x7e\r\n]/;
const NAME = /^[a-z0-9_.\-+]+/i;

// Returns the rule a console line breaks (or why it was refused), or null. The split is wider than the console's
// (it also cuts inside quotes and JSON), so every statement the console runs starts where one is checked here,
// and a statement whose command name is not plain is refused rather than guessed at.
function findBlocked(line, rules) {
  if (UNSAFE.test(line)) return 'characters outside printable ASCII';
  if (line.includes('/*')) return 'comments';
  const list = rules.map((r) => r.trim().toLowerCase()).filter(Boolean);
  for (const statement of line.split(/[;\r\n]/)) {
    const text = statement.replace(/^ +/, '');
    if (text === '') continue;
    const match = NAME.exec(text);
    if (!match) return 'unclear command name';
    const after = text.charAt(match[0].length);
    if (after !== '' && after !== ' ') return 'unclear command name';
    const name = match[0].toLowerCase();
    for (const rule of list) {
      if (rule.endsWith('*') ? name.startsWith(rule.slice(0, -1)) : name === rule) return rule;
    }
  }
  return null;
}

function basicActions({ fx, config, t, menu }) {
  const ensureOnline = (player) => (player ? null : outcome.deferred('player_offline'));
  const text = (value, max = 500) => (typeof value === 'string' ? value.slice(0, max) : '');

  return {
    raw: {
      available: () => config().allowRaw && fx.aceAllowed(`resource.${fx.resource}`, 'command'),
      run(command, player) {
        let line = command.command;
        if (line.includes('{source}')) {
          if (!player) return outcome.deferred('player_offline');
          line = line.replaceAll('{source}', String(player.src));
        }
        if (!line.trim()) return outcome.failed('invalid_args');
        const rule = findBlocked(line, [...CORE_BLACKLIST, ...config().rawBlacklist]);
        if (rule) {
          fx.warn(`Command #${command.id} refused by the blacklist ('${rule}')`);
          return outcome.failed('invalid_args');
        }
        fx.execute(line);
        return outcome.done();
      },
    },
    'player.kick': {
      available: () => true,
      run(command, player) {
        if (player) fx.drop(player.src, text(command.args.reason) || t('kicked'));
        return outcome.done();
      },
    },
    'message.player': {
      available: () => true,
      run(command, player) {
        if (!player) return outcome.deferred('player_offline');
        fx.chat(player.src, t('prefix'), text(command.args.text, 2000));
        return outcome.done();
      },
    },
    'message.broadcast': {
      available: () => true,
      run(command) {
        fx.chat(-1, t('prefix'), text(command.args.text, 2000));
        return outcome.done();
      },
    },
    'message.title': {
      available: () => true,
      run(command, player) {
        const offline = ensureOnline(player);
        if (offline) return offline;
        const stay = Number(command.args.stay);
        fx.nui(player.src, {
          type: 'title',
          title: text(command.args.title, 120),
          subtitle: text(command.args.subtitle, 200),
          stay: Number.isFinite(stay) && stay > 0 ? Math.min(stay, 30) : 5,
        });
        return outcome.done();
      },
    },
    'notify.player': {
      available: () => true,
      run(command, player) {
        const offline = ensureOnline(player);
        if (offline) return offline;
        const title = text(command.args.title, 120);
        const body = text(command.args.text, 2000);
        fx.nui(player.src, { type: 'notify', title, text: body, icon: text(command.args.icon, 32) });
        fx.chat(player.src, t('prefix'), title && body ? `${title}: ${body}` : title || body);
        return outcome.done();
      },
    },
    'menu.refresh': {
      available: () => true,
      run(command, player) {
        menu.drop(command.identity ? (player?.rockstar ?? command.identity.value) : null);
        return outcome.done();
      },
    },
  };
}

module.exports = { basicActions, findBlocked, CORE_BLACKLIST, DEFAULT_BLACKLIST };
