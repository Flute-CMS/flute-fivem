'use strict';
/* global GetCurrentResourceName, GetConvar, GetResourceKvpString, SetResourceKvpNoSync, DeleteResourceKvpNoSync,
   FlushResourceKvp, StartFindKvp, FindKvp, EndFindKvp, GetNumPlayerIndices, GetPlayerFromIndex, GetPlayerName,
   GetPlayerPing, GetNumPlayerIdentifiers, GetPlayerIdentifier, ExecuteCommand, DropPlayer, emitNet, IsPrincipalAceAllowed,
   GetResourceState, on, onNet, RegisterCommand, GetInvokingResource, GetGameTimer, LoadResourceFile, CancelEvent,
   MumbleSetPlayerMuted, MumbleIsPlayerMuted, GetPlayerPed, IsPedAPlayer, GetEntityType, GetPedInVehicleSeat,
   NetworkGetNetworkIdFromEntity */

// The only file that touches FXServer globals; tests replace it with tests/fake-fx.js.
function createFx() {
  const resource = GetCurrentResourceName();

  const identifiers = (src) => {
    const out = [];
    const count = GetNumPlayerIdentifiers(String(src));
    for (let i = 0; i < count; i++) out.push(GetPlayerIdentifier(String(src), i));
    return out;
  };

  const kv = {
    get: (key) => GetResourceKvpString(key) ?? null,
    set: (key, value) => SetResourceKvpNoSync(key, value),
    del: (key) => DeleteResourceKvpNoSync(key),
    keys(prefix) {
      const out = [];
      const handle = StartFindKvp(prefix);
      if (handle === -1) return out;
      for (let key = FindKvp(handle); key; key = FindKvp(handle)) out.push(key);
      EndFindKvp(handle);
      return out;
    },
    flush: () => FlushResourceKvp(),
  };

  // `source` is a global in JS handlers: it is read before anything can await and change it.
  const withSource = (fn) => (...args) => fn(Number(global.source), ...args);

  return {
    resource,
    kv,
    convar: (name, fallback) => GetConvar(name, fallback),
    players() {
      const list = [];
      for (let i = 0; i < GetNumPlayerIndices(); i++) {
        const src = Number(GetPlayerFromIndex(i));
        list.push({ src, name: GetPlayerName(String(src)) ?? '', ping: GetPlayerPing(String(src)) ?? 0, identifiers: identifiers(src) });
      }
      return list;
    },
    identifiers,
    playerName: (src) => GetPlayerName(String(src)) ?? '',
    execute: (command) => ExecuteCommand(command),
    drop: (src, reason) => DropPlayer(String(src), reason),
    chat: (src, author, text) => emitNet('chat:addMessage', src, { color: [91, 155, 213], multiline: true, args: [author, text] }),
    nui: (src, message) => emitNet('flute:nui', src, message),
    aceAllowed: (principal, object) => IsPrincipalAceAllowed(principal, object),
    started: (name) => GetResourceState(name) === 'started',
    exports: (name) => global.exports[name],
    on: (event, fn) => on(event, withSource(fn)),
    onNet: (event, fn) => onNet(event, withSource(fn)),
    onServer: (event, fn) => on(event, fn),
    playerPed: (src) => GetPlayerPed(String(src)),
    isPedAPlayer: (ped) => Boolean(IsPedAPlayer(ped)),
    entityType: (entity) => GetEntityType(entity),
    pedInVehicleSeat: (vehicle, seat) => GetPedInVehicleSeat(vehicle, seat),
    netIdOf: (entity) => NetworkGetNetworkIdFromEntity(entity),
    command: (name, fn, restricted) => RegisterCommand(name, (src, args, raw) => fn(Number(src), args, raw), restricted),
    invokingResource: () => GetInvokingResource(),
    cancelEvent: () => CancelEvent(),
    canMute: () => typeof MumbleSetPlayerMuted === 'function' && typeof MumbleIsPlayerMuted === 'function',
    mute: (src, on) => MumbleSetPlayerMuted(Number(src), on),
    isMuted: (src) => Boolean(MumbleIsPlayerMuted(Number(src))),
    uptime: () => Math.floor(GetGameTimer() / 1000),
    readFile: (path) => LoadResourceFile(resource, path),
    log: (text) => console.log(`[${resource}] ${text}`),
    warn: (text) => console.log(`^3[${resource}] ${text}^7`),
  };
}

module.exports = { createFx };
