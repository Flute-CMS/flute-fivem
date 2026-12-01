'use strict';
const frameworks = require('./frameworks');
const inventories = require('./inventories');
const { nd } = require('./nd');
const { vorp, vorpInventory } = require('./vorp');
const { rsg, rsgInventory } = require('./rsg');

// Picks the integrations that run right now; Qbox also provides 'qb-core', so it is checked first.
function createBridges(fx) {
  const all = {
    qbx: frameworks.qbx(fx),
    nd: nd(fx),
    esx: frameworks.esx(fx),
    qb: frameworks.qb(fx),
    vorp: vorp(fx),
    rsg: rsg(fx),
    ox: inventories.ox(fx),
    qbInventory: inventories.qbInventory(fx),
    vorpInventory: vorpInventory(fx),
    rsgInventory: rsgInventory(fx),
  };
  all.esxInventory = inventories.esxInventory(fx, all.esx);

  function framework() {
    if (fx.started('qbx_core')) return all.qbx;
    if (fx.started('ND_Core')) return all.nd;
    if (fx.started('es_extended')) return all.esx;
    if (fx.started('qb-core')) return all.qb;
    if (fx.started('vorp_core')) return all.vorp;
    if (fx.started('rsg-core')) return all.rsg;
    return null;
  }

  function inventory() {
    if (fx.started('ox_inventory')) return all.ox;
    if (fx.started('qb-inventory')) return all.qbInventory;
    if (fx.started('vorp_inventory')) return all.vorpInventory;
    if (fx.started('rsg-inventory')) return all.rsgInventory;
    if (framework() === all.esx) return all.esxInventory;
    return null;
  }

  const vehicles = () => (framework() === all.qbx && fx.started('qbx_vehicles') ? fx.exports('qbx_vehicles') : null);

  return {
    framework,
    inventory,
    vehicles,
    // A cached core object holds function references that die when that framework restarts.
    reset: () => Object.values(all).forEach((bridge) => bridge.reset?.()),
    summary: () => [framework()?.name, inventory()?.name, vehicles() ? 'qbx_vehicles' : null].filter(Boolean),
  };
}

module.exports = { createBridges };
