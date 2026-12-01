'use strict';
const { outcome, parseTime } = require('../link/queue');

const GROUP = /^[A-Za-z0-9_.-]{1,64}$/;
// A group allowed any of these (directly or through a parent principal) can run the console: never granted by the site.
const PRIVILEGED_ACES = ['command', 'command.add_ace', 'command.add_principal', 'command.exec', 'command.quit', 'command.run', 'command.set', 'command.start', 'command.ensure'];

// ACE keeps nothing across restarts, so every grant lives in the KVP and is replayed at start.
function groupActions({ fx, kv, now, config }) {
  const key = (rockstar, group) => `grp:${rockstar}:${group}`;

  // Returns why the site may not grant this group, or null.
  function privileged(group) {
    const cfg = config();
    if (cfg.allowPrivilegedGroups) return null;
    if (cfg.protectedGroups.includes(group.toLowerCase())) return 'listed in flute_protected_groups';
    const ace = PRIVILEGED_ACES.find((object) => fx.aceAllowed(`group.${group}`, object));
    return ace ? `the group is allowed ACE '${ace}'` : null;
  }

  // The site's value is license2 or license without its prefix; whichever it is, one principal matches.
  function apply(rockstar, group, add) {
    for (const type of ['license2', 'license']) {
      fx.execute(`${add ? 'add' : 'remove'}_principal identifier.${type}:${rockstar} group.${group}`);
    }
  }

  function sweep({ restore }) {
    const at = now();
    for (const name of kv.keys('grp:')) {
      const [, rockstar, group] = name.split(':');
      const until = Number(kv.get(name));
      if (!GROUP.test(group ?? '') || !/^[0-9a-f]{40}$/.test(rockstar ?? '')) continue;
      if (until > 0 && until <= at) {
        apply(rockstar, group, false);
        kv.del(name);
      } else if (restore && !privileged(group)) {
        apply(rockstar, group, true);
      }
    }
  }

  const available = () => fx.aceAllowed(`resource.${fx.resource}`, 'command.add_principal')
    && fx.aceAllowed(`resource.${fx.resource}`, 'command.remove_principal');

  const actions = {
    'group.add': {
      available,
      run(command) {
        const group = command.args.group;
        if (!command.rockstar || !GROUP.test(group ?? '')) return outcome.failed('invalid_args');
        const refused = privileged(group);
        if (refused) {
          fx.warn(`Command #${command.id}: group.${group} is not granted from the site (${refused}); set flute_allow_privileged_groups true to allow it`);
          return outcome.failed('invalid_args');
        }
        const until = parseTime(command.args.expires_at);
        if (until > 0 && until <= now()) return outcome.done();
        kv.set(key(command.rockstar, group), String(until));
        apply(command.rockstar, group, true);
        return outcome.done();
      },
    },
    'group.remove': {
      available,
      run(command) {
        const group = command.args.group;
        if (!command.rockstar || !GROUP.test(group ?? '')) return outcome.failed('invalid_args');
        kv.del(key(command.rockstar, group));
        apply(command.rockstar, group, false);
        return outcome.done();
      },
    },
  };

  return { actions, restore: () => sweep({ restore: true }), expire: () => sweep({ restore: false }) };
}

module.exports = { groupActions };
