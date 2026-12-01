'use strict';
const { outcome, safeJson } = require('../link/queue');
const { formatUtc } = require('../locale');
const { createCooldown } = require('../players');
const { knownLicenses, matchesLicense } = require('./bans');

const TYPES = ['gag', 'mute'];
const NOTICE_MS = 5000;
const EXPIRED = Symbol('expired');
// Control characters (line breaks, NUL, DEL) never reach storage or a kick screen: they could start a line of their own.
const text = (value, max) => (typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, max) : '');

// The resource's own list of chat and voice blocks: neither the chat resource nor Mumble keeps one across a restart.
function commsActions({ fx, kv, now, t, players }) {
  const blocks = { gag: new Map(), mute: new Map() };
  for (const name of kv.keys('comms:')) {
    const [, type, rockstar] = name.split(':');
    const block = safeJson(kv.get(name));
    if (blocks[type] && block && Array.isArray(block.ids)) blocks[type].set(rockstar, block);
  }
  // Only these get unmuted: EasyAdmin and pma-voice mute through the same native.
  const mutedHere = new Set();
  const cooldown = createCooldown();

  const key = (type, rockstar) => `comms:${type}:${rockstar}`;
  const expired = (block) => block.until > 0 && block.until <= now();

  function remove(type, rockstar) {
    blocks[type].delete(rockstar);
    kv.del(key(type, rockstar));
  }

  // An expired block is still reported once, so a mute that ran out is lifted from the player it matched.
  function match(type, ids) {
    let found = null;
    for (const [rockstar, block] of blocks[type]) {
      if (!matchesLicense(ids, block.ids)) continue;
      if (!expired(block)) return block;
      remove(type, rockstar);
      found = EXPIRED;
    }
    return found;
  }

  function notice(type, src, block) {
    const until = block.until > 0 ? t('comms_until', { date: formatUtc(block.until) }) : t('comms_forever');
    fx.chat(src, t('prefix'), t(type === 'gag' ? 'gagged' : 'muted', { reason: block.reason || '-', until }));
  }

  const canGag = () => fx.started('chat');
  // With an external Mumble server (pma-voice voice_externalAddress) this server's voice has nobody to mute.
  const canMute = () => fx.canMute() && fx.convar('voice_externalAddress', '') === '';

  // Mumble drops the mute when the player reconnects to voice, and a client can lift its own, so it is set again.
  function enforce() {
    if (canMute() && (blocks.mute.size > 0 || mutedHere.size > 0)) {
      for (const p of players.list()) {
        const block = match('mute', p.ids);
        if (block && block !== EXPIRED) {
          if (!fx.isMuted(p.src)) fx.mute(p.src, true);
          mutedHere.add(p.src);
        } else if (mutedHere.delete(p.src) || block === EXPIRED) {
          fx.mute(p.src, false);
        }
      }
    }
    for (const type of TYPES) for (const [rockstar, block] of blocks[type]) if (expired(block)) remove(type, rockstar);
  }

  const block = (type, available) => ({
    available,
    run(command, player) {
      const duration = Number(command.args.duration ?? 0);
      if (!command.rockstar || !Number.isInteger(duration) || duration < 0) return outcome.failed('invalid_args');
      // record: "site" changes nothing here: this list is how the block is enforced, not a second copy of it.
      const entry = {
        ids: knownLicenses(kv, command.rockstar, player),
        until: duration > 0 ? now() + duration : 0,
        reason: text(command.args.reason, 128),
        admin: text(command.args.admin, 64),
        ref: text(command.args.ref, 64),
      };
      blocks[type].set(command.rockstar, entry);
      kv.set(key(type, command.rockstar), JSON.stringify(entry));
      if (player) {
        if (type === 'mute') enforce();
        notice(type, player.src, entry);
      }
      return outcome.done();
    },
  });

  const actions = {
    'comms.gag': block('gag', canGag),
    'comms.mute': block('mute', canMute),
    'comms.unblock': {
      // Always taken: a lift refused while chat restarts would be terminal and the block would come back.
      available: () => true,
      run(command, player) {
        const types = command.args.type === 'all' ? TYPES : TYPES.filter((type) => type === command.args.type);
        if (!command.rockstar || types.length === 0) return outcome.failed('invalid_args');
        let unmute = false;
        for (const type of types) {
          for (const [rockstar, entry] of blocks[type]) {
            if (rockstar !== command.rockstar && !entry.ids.includes(command.rockstar)) continue;
            remove(type, rockstar);
            unmute ||= type === 'mute';
          }
        }
        if (player && types.includes('mute')) {
          const mutedByUs = mutedHere.delete(player.src);
          if ((unmute || mutedByUs) && canMute()) fx.mute(player.src, false);
        }
        return outcome.done();
      },
    },
  };

  function watch() {
    // The stock chat resource raises chatMessage before it sends a line to anyone and drops it when it is cancelled.
    fx.on('chatMessage', (_source, sender) => {
      const src = Number(sender);
      if (!(src > 0)) return;
      const gag = match('gag', players.idsOf(src));
      if (!gag || gag === EXPIRED) return;
      fx.cancelEvent();
      if (cooldown(`gag:${src}`, NOTICE_MS)) notice('gag', src, gag);
    });
    fx.on('playerDropped', (src) => mutedHere.delete(src));
  }

  return { actions, watch, enforce };
}

module.exports = { commsActions };
