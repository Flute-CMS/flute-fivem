'use strict';
const { first, second } = require('./result');

// Each give() checks room first and then adds the whole count at once, so a retry never doubles a half-given stack.
function ox(fx) {
  const inv = () => fx.exports('ox_inventory');
  return {
    name: 'ox_inventory',
    metadata: true,
    async give(src, item, count, metadata) {
      if (!(await inv().Items(item))) return 'invalid';
      if (first(await inv().CanCarryItem(src, item, count, metadata)) !== true) return 'full';
      return first(await inv().AddItem(src, item, count, metadata)) === true ? 'ok' : 'full';
    },
  };
}

function qbInventory(fx) {
  const inv = () => fx.exports('qb-inventory');
  return {
    name: 'qb-inventory',
    metadata: true,
    async give(src, item, count, metadata) {
      const can = await inv().CanAddItem(src, item, count);
      if (first(can) !== true) return second(can) ? 'full' : 'invalid';
      return first(await inv().AddItem(src, item, count, false, metadata ?? {}, 'Flute')) === true ? 'ok' : 'full';
    },
  };
}

function esxInventory(fx, framework) {
  return {
    name: 'es_extended',
    metadata: false,
    async give(src, item, count) {
      if ((await (await framework.shared()).GetItemLabel(item)) == null) return 'invalid';
      const character = await framework.character(src);
      if (!character) return 'offline';
      if (first(await character.handle.canCarryItem(item, count)) !== true) return 'full';
      return first(await character.handle.addInventoryItem(item, count)) === false ? 'full' : 'ok';
    },
  };
}

module.exports = { ox, qbInventory, esxInventory };
