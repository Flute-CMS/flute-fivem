'use strict';
const fs = require('fs');
const path = require('path');
const { createActions } = require('../server/actions');
const { createPlayers } = require('../server/players');
const { createBridges } = require('../server/bridges');
const { createConfig } = require('../server/config');
const { createLocale } = require('../server/locale');

const ROOT = path.join(__dirname, '..');
const hex = (seed) => seed.repeat(40).slice(0, 40);
const ROCKSTAR = hex('b');

// Stands in for server/fx.js: records what the plugin asked FXServer to do.
function createFakeFx({ convars = {}, players = [], resources = {}, ace = (principal) => !principal.startsWith('group.'), mumble = false, store = new Map(), entities = new Map() } = {}) {
  const handlers = new Map();
  const commands = new Map();
  const fx = {
    resource: 'FluteFiveMConnect',
    store,
    executed: [],
    dropped: [],
    chats: [],
    nuis: [],
    muted: new Map(),
    logs: [],
    invoker: null,
    cancelled: false,
    online: players,
    kv: {
      get: (key) => (store.has(key) ? store.get(key) : null),
      set: (key, value) => store.set(key, String(value)),
      del: (key) => store.delete(key),
      keys: (prefix) => [...store.keys()].filter((key) => key.startsWith(prefix)),
      flush: () => {},
    },
    convar: (name, fallback) => (name in convars ? convars[name] : fallback),
    players: () => fx.online.map((p) => ({ src: p.src, name: p.name, ping: p.ping ?? 30, identifiers: p.identifiers })),
    identifiers: (src) => fx.online.find((p) => p.src === src)?.identifiers ?? [],
    playerName: (src) => fx.online.find((p) => p.src === src)?.name ?? '',
    execute: (command) => fx.executed.push(command),
    drop: (src, reason) => fx.dropped.push({ src, reason }),
    chat: (src, author, text) => fx.chats.push({ src, text }),
    nui: (src, message) => fx.nuis.push({ src, ...message }),
    aceAllowed: (principal, object) => ace(principal, object),
    started: (name) => name in resources,
    exports: (name) => resources[name],
    on: (event, fn) => handlers.set(event, [...(handlers.get(event) ?? []), fn]),
    onNet: (event, fn) => handlers.set(event, [...(handlers.get(event) ?? []), fn]),
    onServer: (event, fn) => handlers.set(event, [...(handlers.get(event) ?? []), (_src, ...args) => fn(...args)]),
    // A player's ped is 100 + src; other entities are described in `entities`: { type, driver }.
    playerPed: (src) => (fx.online.some((p) => p.src === src) ? 100 + src : 0),
    isPedAPlayer: (ped) => fx.online.some((p) => 100 + p.src === ped),
    entityType: (entity) => entities.get(entity)?.type ?? (fx.online.some((p) => 100 + p.src === entity) ? 1 : 0),
    pedInVehicleSeat: (vehicle) => entities.get(vehicle)?.driver ?? 0,
    netIdOf: (entity) => entity + 5000,
    command: (name, fn) => commands.set(name, fn),
    invokingResource: () => fx.invoker,
    cancelEvent: () => (fx.cancelled = true),
    canMute: () => mumble,
    mute: (src, on) => fx.muted.set(src, on),
    isMuted: (src) => fx.muted.get(src) === true,
    uptime: () => 120,
    readFile: (file) => fs.readFileSync(path.join(ROOT, file), 'utf8'),
    log: (text) => fx.logs.push(text),
    warn: (text) => fx.logs.push(text),
    emit: (event, src, ...args) => Promise.all((handlers.get(event) ?? []).map((fn) => fn(src, ...args))),
    run: (name, src, args = []) => commands.get(name)(src, args),
  };
  return fx;
}

const player = (src, seed, name = `Player${src}`) => ({
  src,
  name,
  identifiers: [`license:${hex(seed)}`, `license2:${hex(String.fromCharCode(seed.charCodeAt(0) + 1))}`, 'steam:110000112345678', 'fivem:123456', 'ip:127.0.0.1'],
});

// The action layer over a fake server; run() sends one command about ROCKSTAR, the license2 of player(1, 'a').
function setupActions({ resources = {}, online = [player(1, 'a')], convars = {}, ace, mumble, store } = {}) {
  const fx = createFakeFx({ resources, players: online, convars, ace, mumble, store });
  const config = createConfig(fx);
  const { t } = createLocale(fx, config);
  let clock = 1790000000;
  const dropped = [];
  const actions = createActions({
    fx, kv: fx.kv, config, t, now: () => clock, players: createPlayers(fx), bridges: createBridges(fx),
    menu: { drop: (who) => dropped.push(who) },
  });
  const run = (action, args = {}, extra = {}) =>
    actions.execute({ id: 1, kind: 'action', action, command: '', args, identity: { type: 'rockstar', value: ROCKSTAR }, require_online: false, ...extra });
  return { fx, actions, run, tick: (s) => (clock += s), dropped };
}

module.exports = { createFakeFx, setupActions, player, hex, ROCKSTAR };
