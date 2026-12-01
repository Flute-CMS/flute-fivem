'use strict';

const HEX40 = /^[0-9a-f]{40}$/;

function parseIdentifiers(list) {
  const ids = {};
  for (const raw of list ?? []) {
    if (typeof raw !== 'string') continue;
    const at = raw.indexOf(':');
    if (at <= 0) continue;
    const type = raw.slice(0, at).toLowerCase();
    if (!(type in ids)) ids[type] = raw.slice(at + 1).toLowerCase();
  }
  return ids;
}

// license2 when the game gave one, otherwise license: the same choice Qbox and the Cfx docs make.
function rockstarOf(ids) {
  if (HEX40.test(ids.license2 ?? '')) return ids.license2;
  if (HEX40.test(ids.license ?? '')) return ids.license;
  return null;
}

function normalizeRockstar(value) {
  if (typeof value !== 'string') return null;
  const bare = value.trim().toLowerCase().replace(/^(license2|license):/, '');
  return HEX40.test(bare) ? bare : null;
}

const matchesRockstar = (ids, value) => value !== null && (ids.license2 === value || ids.license === value);

function steamId64(hex) {
  if (!/^[0-9a-f]{1,16}$/.test(hex ?? '')) return null;
  return BigInt('0x' + hex).toString();
}

// What the site may need to merge one person's ids; kept under the plugin's own key.
function extraOf(ids) {
  const out = {};
  if (ids.license) out.license = ids.license;
  if (ids.license2) out.license2 = ids.license2;
  const steam = steamId64(ids.steam);
  if (steam) out.steam = steam;
  if (/^\d{1,10}$/.test(ids.fivem ?? '')) out.fivem = ids.fivem;
  if (/^\d{15,22}$/.test(ids.discord ?? '')) out.discord = ids.discord;
  return out;
}

const identityOf = (rockstar) => ({ type: 'rockstar', value: rockstar });

module.exports = { parseIdentifiers, rockstarOf, normalizeRockstar, matchesRockstar, steamId64, extraOf, identityOf };
