'use strict';
const { parseIdentifiers, rockstarOf, matchesRockstar, extraOf, identityOf } = require('./identity');

function createPlayers(fx) {
  const describe = (p) => {
    const ids = parseIdentifiers(p.identifiers);
    return { src: p.src, name: p.name, ping: p.ping, ids, rockstar: rockstarOf(ids) };
  };

  const list = () => fx.players().map(describe);

  return {
    list,
    find: (rockstar) => list().find((p) => matchesRockstar(p.ids, rockstar)) ?? null,
    bySource: (src) => list().find((p) => p.src === src) ?? null,
    idsOf: (src) => parseIdentifiers(fx.identifiers(src)),
    // Players without a Rockstar license (LAN clients, a broken ticket) stay unknown to the site.
    syncList: () =>
      list()
        .filter((p) => p.rockstar)
        .map((p) => ({ identity: identityOf(p.rockstar), name: p.name, ping: p.ping, extra: { flutefivem: extraOf(p.ids) } })),
  };
}

function createCooldown() {
  const last = new Map();
  return (key, ms) => {
    const now = Date.now();
    if (now - (last.get(key) ?? 0) < ms) return false;
    last.set(key, now);
    return true;
  };
}

module.exports = { createPlayers, createCooldown };
