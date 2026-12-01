'use strict';
const { first, second } = require('./result');
const { qbPlayer, downed } = require('./frameworks');

// The inventory item a deposit becomes when rsg-core keeps that money as items.
const MONEY_ITEMS = { cash: 'dollar', bloodmoney: 'blood_dollar' };

function rsg(fx) {
  let core = null;
  const shared = async () => (core ??= await fx.exports('rsg-core').GetCoreObject());

  async function moneyItem(account) {
    const config = (await shared()).Config ?? {};
    if (account === 'gold') return config.Gold?.EnableGoldItems ? (config.Money?.GoldItem ?? null) : null;
    return config.Money?.EnableMoneyItems ? (MONEY_ITEMS[account] ?? null) : null;
  }

  return {
    name: 'rsg',
    cashAccount: 'cash',
    reset: () => (core = null),
    async character(src) {
      const p = await (await shared()).Functions.GetPlayer(src);
      return p?.PlayerData ? { handle: p, dead: downed(p.PlayerData.metadata) } : null;
    },
    // Money kept as items that do not fit is lost, so the room is checked first, as for an item.
    async deposit(p, account, amount) {
      const item = p.PlayerData.money?.[account] === undefined ? null : await moneyItem(account);
      if (item && fx.started('rsg-inventory') && first(await fx.exports('rsg-inventory').CanAddItem(p.PlayerData.source, item, amount)) !== true) {
        return 'full';
      }
      return qbPlayer.deposit(p, account, amount);
    },
    withdraw: qbPlayer.withdraw,
    setJob: qbPlayer.setJob,
  };
}

function rsgInventory(fx) {
  const inv = () => fx.exports('rsg-inventory');
  return {
    name: 'rsg-inventory',
    metadata: true,
    async give(src, item, count, metadata) {
      const can = await inv().CanAddItem(src, item, count);
      if (first(can) !== true) return second(can) === 'invalid_item' ? 'invalid' : 'full';
      return first(await inv().AddItem(src, item, count, metadata ?? {}, null, 'Flute')) === true ? 'ok' : 'full';
    },
  };
}

module.exports = { rsg, rsgInventory };
