'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseIdentifiers, rockstarOf, normalizeRockstar, steamId64, extraOf } = require('../server/identity');
const { findBlocked, DEFAULT_BLACKLIST } = require('../server/actions/basic');

const A = 'a'.repeat(40);
const B = 'B'.repeat(40);

test('rockstar is license2, else license, lower-case', () => {
  assert.equal(rockstarOf(parseIdentifiers([`license:${A}`, `license2:${B}`])), 'b'.repeat(40));
  assert.equal(rockstarOf(parseIdentifiers([`license:${A}`])), A);
  assert.equal(rockstarOf(parseIdentifiers(['steam:110000112345678', 'license:xyz'])), null);
});

test('site values are normalised the same way', () => {
  assert.equal(normalizeRockstar(`license2:${B}`), 'b'.repeat(40));
  assert.equal(normalizeRockstar(` ${A} `), A);
  assert.equal(normalizeRockstar('fivem:123'), null);
  assert.equal(normalizeRockstar('a'.repeat(39)), null);
});

test('steam hex becomes SteamID64, extra keeps only well-formed ids', () => {
  assert.equal(steamId64('110000100000001'), '76561197960265729');
  const extra = extraOf(parseIdentifiers([`license:${A}`, 'steam:110000100000001', 'fivem:42', 'discord:123456789012345678', 'ip:1.2.3.4']));
  assert.deepEqual(extra, { license: A, steam: '76561197960265729', fivem: '42', discord: '123456789012345678' });
});

test('the raw blacklist checks every statement', () => {
  assert.equal(findBlocked('say hi', DEFAULT_BLACKLIST), null);
  assert.equal(findBlocked('say hi; quit', DEFAULT_BLACKLIST), 'quit');
  assert.equal(findBlocked('say hi\nadd_principal identifier.license:x group.admin', DEFAULT_BLACKLIST), 'add_principal');
  assert.equal(findBlocked('SV_LICENSEKEY x', DEFAULT_BLACKLIST), 'sv_*');
  assert.equal(findBlocked('"set" flute_token x', DEFAULT_BLACKLIST), 'unclear command name');
  assert.equal(findBlocked('txaEvent playerBanned {}', DEFAULT_BLACKLIST), 'txa*');
  assert.equal(findBlocked('settings', DEFAULT_BLACKLIST), null);
});

test('raw blacklist bypass attempts are refused', () => {
  const blocked = (line) => findBlocked(line, DEFAULT_BLACKLIST);
  assert.equal(blocked('say a;\tquit'), 'characters outside printable ASCII');
  assert.equal(blocked('\u000bquit'), 'characters outside printable ASCII');
  assert.equal(blocked('say a\u0000quit'), 'characters outside printable ASCII');
  assert.equal(blocked('say a\u007fb'), 'characters outside printable ASCII');
  assert.equal(blocked('/*x*/ quit'), 'comments');
  assert.equal(blocked('say a /*x*/; quit'), 'comments');
  assert.equal(blocked('"quit"'), 'unclear command name');
  assert.equal(blocked('qu"it"'), 'unclear command name');
  assert.equal(blocked('quit"x"'), 'unclear command name');
  assert.equal(blocked('say a; {"x":1}'), 'unclear command name');
  assert.equal(blocked('say привет'), 'characters outside printable ASCII');
  assert.equal(blocked('\u00a0quit'), 'characters outside printable ASCII');
  assert.equal(blocked('say a\u2028quit'), 'characters outside printable ASCII');
  assert.equal(blocked('qu\u0131t'), 'characters outside printable ASCII');
  assert.equal(blocked('give_item 1 water 2'), null);
  assert.equal(blocked('say "a b"; say c'), null);
  assert.equal(blocked('say "a;b"; QuIt'), 'unclear command name');
  assert.equal(blocked('say a; QuIt'), 'quit');
  assert.equal(blocked('   Exec server.cfg'), 'exec');
  assert.equal(blocked('alias x quit; x'), 'alias');
  assert.equal(blocked('vstr x'), 'vstr');
  assert.equal(blocked('+vstr a b'), '+vstr');
  assert.equal(blocked('con_addChannelFilter * noprint'), 'con_*');
  assert.equal(blocked('wait 100; quit'), 'wait');
  assert.equal(blocked('say {"a":1;"b":2}; quit'), 'unclear command name');
  assert.equal(blocked('remove_principal identifier.license:x group.admin'), 'remove_*');
  assert.equal(blocked('rcon_password x'), 'rcon_*');
  assert.equal(blocked('steam_webApiKey x'), 'steam_webapikey');
  assert.equal(blocked('mysql_connection_string x'), 'mysql_*');
  assert.equal(blocked('say a\r\nflute_token x'), 'flute_*');
  assert.equal(blocked('say all fine here'), null);
});
