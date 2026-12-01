'use strict';
const { outcome, safeJson } = require('../link/queue');
const { formatUtc } = require('../locale');

// Control characters (line breaks, NUL, DEL) never reach storage or a kick screen: they could start a line of their own.
const text = (value, max) => (typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, max) : '');
const LICENSE = /^[0-9a-f]{40}$/;

// Both licenses of the player, from the live identifiers or the ones remembered at the last join.
function knownLicenses(kv, rockstar, player) {
  const known = player ? player.ids : (safeJson(kv.get(`seen:${rockstar}`)) ?? {});
  return [...new Set([rockstar, known.license, known.license2].filter((id) => LICENSE.test(id ?? '')))];
}

const matchesLicense = (ids, list) => Boolean((ids.license && list.includes(ids.license)) || (ids.license2 && list.includes(ids.license2)));

// The plugin's own ban list: txAdmin has no API for outside bans, so a site ban is enforced here at connect.
function banActions({ fx, kv, now, t, players }) {
  const bans = new Map();
  for (const name of kv.keys('ban:')) {
    const ban = safeJson(kv.get(name));
    if (ban && Array.isArray(ban.ids)) bans.set(name.slice(4), ban);
  }

  function remove(rockstar) {
    bans.delete(rockstar);
    kv.del(`ban:${rockstar}`);
  }

  function find(ids) {
    const at = now();
    for (const [rockstar, ban] of bans) {
      if (ban.until > 0 && ban.until <= at) {
        remove(rockstar);
        continue;
      }
      if (matchesLicense(ids, ban.ids)) return ban;
    }
    return null;
  }

  function message(ban) {
    const until = ban.until > 0 ? t('ban_until', { date: formatUtc(ban.until) }) : t('ban_forever');
    return t('banned', { reason: ban.reason || '-', until });
  }

  const actions = {
    'ban.apply': {
      available: () => true,
      run(command, player) {
        const duration = Number(command.args.duration ?? 0);
        if (!command.rockstar || !Number.isInteger(duration) || duration < 0) return outcome.failed('invalid_args');
        const ban = {
          ids: knownLicenses(kv, command.rockstar, player),
          until: duration > 0 ? now() + duration : 0,
          reason: text(command.args.reason, 128),
          admin: text(command.args.admin, 64),
          ref: text(command.args.ref, 64),
        };
        bans.set(command.rockstar, ban);
        kv.set(`ban:${command.rockstar}`, JSON.stringify(ban));
        if (player) fx.drop(player.src, message(ban));
        return outcome.done();
      },
    },
    'ban.lift': {
      available: () => true,
      run(command) {
        if (!command.rockstar) return outcome.failed('invalid_args');
        for (const [rockstar, ban] of bans) if (rockstar === command.rockstar || ban.ids.includes(command.rockstar)) remove(rockstar);
        return outcome.done();
      },
    },
  };

  function guardConnections() {
    fx.on('playerConnecting', (src, _name, setKickReason) => {
      const ban = find(players.idsOf(src));
      if (!ban) return;
      setKickReason(message(ban));
      fx.cancelEvent();
    });
  }

  return { actions, guardConnections, find };
}

module.exports = { banActions, knownLicenses, matchesLicense };
