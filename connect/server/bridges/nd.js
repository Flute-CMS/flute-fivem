'use strict';
const { first } = require('./result');
const { REASON } = require('./frameworks');

const ACCOUNTS = ['cash', 'bank'];

function nd(fx) {
  const core = () => fx.exports('ND_Core');
  return {
    name: 'nd',
    cashAccount: 'cash',
    reset() {},
    async character(src) {
      const p = await core().getPlayer(src);
      return p?.id ? { handle: p, dead: Boolean(p.metadata?.dead) } : null;
    },
    async deposit(p, account, amount) {
      if (!ACCOUNTS.includes(account)) return 'invalid';
      return first(await p.addMoney(account, amount, REASON)) === true ? 'ok' : 'failed';
    },
    // deductMoney lets the balance go below zero, so it is compared here.
    async withdraw(p, account, amount) {
      if (!ACCOUNTS.includes(account)) return 'invalid';
      if (Number(p[account]) < amount) return 'insufficient';
      return first(await p.deductMoney(account, amount, REASON)) === true ? 'ok' : 'failed';
    },
    // setJob also grants the ACE principal group.<job>, so only a group ND marks as a job, at one of its ranks, is set.
    async setJob(p, job, grade) {
      const group = await core().getGroupData(job);
      const ranks = Object.values(group?.ranksData ?? {});
      if (!group?.isJob || !ranks.some((rank) => Number(rank?.weight) === grade)) return 'invalid';
      return (await p.setJob(job, grade)) ? 'ok' : 'failed';
    },
  };
}

module.exports = { nd };
