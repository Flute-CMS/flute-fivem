'use strict';
const { first } = require('./result');

// The three purses of a VORP character, by the number addCurrency and removeCurrency take.
const CURRENCY = { money: 0, gold: 1, rol: 2 };

function vorp(fx) {
  let core = null;
  const shared = async () => (core ??= await fx.exports('vorp_core').GetCore());
  const known = (account) => Object.hasOwn(CURRENCY, account);

  return {
    name: 'vorp',
    cashAccount: 'money',
    reset: () => (core = null),
    // getUsedCharacter is a copy taken by getUser, and an empty table while the player is still picking a character.
    async character(src) {
      const user = await (await shared()).getUser(src);
      const ch = user?.getUsedCharacter;
      return ch?.charIdentifier ? { handle: ch, dead: Boolean(ch.isdead) } : null;
    },
    async deposit(ch, account, amount) {
      if (!known(account)) return 'invalid';
      await ch.addCurrency(CURRENCY[account], amount);
      return 'ok';
    },
    // removeCurrency neither checks the balance nor answers, so the balance is compared here.
    async withdraw(ch, account, amount) {
      if (!known(account)) return 'invalid';
      if (Number(ch[account]) < amount) return 'insufficient';
      await ch.removeCurrency(CURRENCY[account], amount);
      return 'ok';
    },
    // VORP takes any job name, as its own addJob command does; the label is the job name.
    async setJob(ch, job, grade) {
      await ch.setJob(job);
      await ch.setJobGrade(grade);
      await ch.setJobLabel(job);
      return 'ok';
    },
  };
}

function vorpInventory(fx) {
  const inv = () => fx.exports('vorp_inventory');
  return {
    name: 'vorp_inventory',
    metadata: true,
    async give(src, item, count, metadata) {
      if (!(await inv().getItemDB(item))) return 'invalid';
      if (first(await inv().canCarryItem(src, item, count)) !== true) return 'full';
      return first(await inv().addItem(src, item, count, metadata)) === true ? 'ok' : 'full';
    },
  };
}

module.exports = { vorp, vorpInventory };
