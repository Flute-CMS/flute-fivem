'use strict';
const { identityOf } = require('./identity');
const { weaponName, ROADKILL } = require('./weapons');

const HIT_WINDOW_MS = 10_000;
const MAX_HITS = 4096;
const HEAD = 20;
const PED = 1;
const VEHICLE = 2;
const DRIVER_SEAT = -1;
const MAX_DAMAGE = 1000;

// onPedDeath and onPedHealthChanged come from the victim's own sync, weaponDamageEvent from the attacker's client.
// A kill or damage is credited only when both agree, so one modified client cannot hand out kills alone.
function createCombat({ fx, events, players, stats, soon }) {
  const hits = new Map();
  // RedM numbers hit components differently; read once, this runs on every weaponDamageEvent.
  const isGta = fx.convar('gamename', 'gta5') !== 'rdr3';
  let index = { at: 0, byPed: new Map() };

  function byPed(ped) {
    if (Date.now() - index.at > 1000) {
      const map = new Map();
      for (const p of players.list()) {
        const ped = fx.playerPed(p.src);
        if (p.rockstar && ped) map.set(ped, { ...p, ped });
      }
      index = { at: Date.now(), byPed: map };
    }
    return index.byPed.get(ped) ?? null;
  }

  // Keyed by attacker and victim net id; a flood of events only overwrites the same keys.
  function rememberHit(sender, data) {
    if (!(sender > 0) || !data) return;
    const head = isGta && data.hitComponent === HEAD;
    const at = Date.now();
    for (const netId of new Set([data.hitGlobalId, ...(Array.isArray(data.hitGlobalIds) ? data.hitGlobalIds : [])])) {
      if (!Number.isInteger(netId) || netId <= 0) continue;
      const key = `${sender}:${netId}`;
      hits.delete(key);
      hits.set(key, { at, head });
    }
    while (hits.size > MAX_HITS) hits.delete(hits.keys().next().value);
  }

  function recentHit(src, ped) {
    const hit = hits.get(`${src}:${fx.netIdOf(ped)}`);
    return hit && Date.now() - hit.at <= HIT_WINDOW_MS ? hit : null;
  }

  function prune() {
    const now = Date.now();
    for (const [key, hit] of hits) {
      if (now - hit.at <= HIT_WINDOW_MS) break;
      hits.delete(key);
    }
  }

  // A vehicle kills through whoever drives it.
  function playerBehind(entity) {
    if (!entity) return null;
    const type = fx.entityType(entity);
    if (type === VEHICLE) return byPed(fx.pedInVehicleSeat(entity, DRIVER_SEAT));
    return type === PED ? byPed(entity) : null;
  }

  function credited(victimPed, attacker) {
    const killer = playerBehind(attacker);
    if (!killer || killer.ped === victimPed) return null;
    const hit = recentHit(killer.src, victimPed);
    return hit ? { killer, hit } : null;
  }

  function onDeath(ped, attacker, weaponHash) {
    if (!fx.isPedAPlayer(ped)) return;
    const victim = byPed(ped);
    if (!victim) return;
    const weapon = weaponName(weaponHash);
    const data = { weapon, headshot: false };
    if (attacker === ped) {
      stats.add(victim.rockstar, 'suicides', 1);
    } else {
      const credit = credited(ped, attacker);
      if (credit) {
        data.attacker = identityOf(credit.killer.rockstar);
        data.attacker_name = credit.killer.name;
        data.headshot = credit.hit.head;
        if (ROADKILL.has(weapon)) data.tags = ['roadkill'];
      }
    }
    events.add('player.death', identityOf(victim.rockstar), victim.name, data);
    soon(2);
  }

  function onHealth(ped, oldHealth, health, oldArmour, armour, attacker) {
    const lost = Math.max(0, oldHealth - health) + Math.max(0, oldArmour - armour);
    if (lost <= 0 || !attacker || attacker === ped || !fx.isPedAPlayer(ped)) return;
    const victim = byPed(ped);
    const credit = victim && credited(ped, attacker);
    if (credit) stats.add(credit.killer.rockstar, 'damage', Math.min(lost, MAX_DAMAGE));
  }

  // Subscribing makes FXServer raise these for every ped, so it is done once and only when switched on.
  function watch() {
    fx.onServer('weaponDamageEvent', rememberHit);
    fx.onServer('onPedDeath', onDeath);
    fx.onServer('onPedHealthChanged', onHealth);
  }

  return { watch, prune };
}

module.exports = { createCombat };
