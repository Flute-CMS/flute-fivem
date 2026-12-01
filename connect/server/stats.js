'use strict';
const { identityOf } = require('./identity');

const MAX = 999_999_999;

// What each player did since their last player.stats: deltas, never totals.
function createStats({ events, run }) {
  const open = new Map();
  const spans = new Map();

  function add(license, word, amount) {
    const step = Math.floor(amount);
    if (!license || !(step >= 1)) return;
    const counters = open.get(license) ?? {};
    open.set(license, counters);
    counters[word] = Math.min(MAX, (counters[word] ?? 0) + step);
  }

  // Spans keep counting after a quit, so a rejoin gets a new id and a resent batch keeps its old one.
  function cut(license = undefined) {
    let any = false;
    for (const id of license === undefined ? [...open.keys()] : [license]) {
      const counters = open.get(id);
      if (!counters) continue;
      open.delete(id);
      const span = (spans.get(id) ?? 0) + 1;
      spans.set(id, span);
      events.add('player.stats', identityOf(id), undefined, { counters }, `s-${run}-${id}-${span}`);
      any = true;
    }
    return any;
  }

  return { add, cut, get size() { return open.size; } };
}

module.exports = { createStats };
