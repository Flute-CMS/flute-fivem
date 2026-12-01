'use strict';
const { first } = require('./result');

const REASON = 'Flute';
const downed = (metadata) => Boolean(metadata?.isdead || metadata?.inlaststand);

function esx(fx) {
  let core = null;
  const shared = async () => (core ??= await fx.exports('es_extended').getSharedObject());
  const player = async (src) => (await (await shared()).GetPlayerFromId(src)) ?? null;

  return {
    name: 'esx',
    cashAccount: 'money',
    reset: () => (core = null),
    shared,
    async character(src) {
      const p = await player(src);
      return p ? { handle: p, dead: false } : null;
    },
    async deposit(p, account, amount) {
      if (!(await p.getAccount(account))) return 'invalid';
      return first(await p.addAccountMoney(account, amount, REASON)) === true ? 'ok' : 'failed';
    },
    async withdraw(p, account, amount) {
      const current = await p.getAccount(account);
      if (!current) return 'invalid';
      if (Number(current.money) < amount) return 'insufficient';
      return first(await p.removeAccountMoney(account, amount, REASON)) === true ? 'ok' : 'failed';
    },
    async setJob(p, job, grade) {
      if (first(await (await shared()).DoesJobExist(job, grade)) !== true) return 'invalid';
      await p.setJob(job, grade);
      return 'ok';
    },
  };
}

// QBCore and its RedM fork RSG keep money and jobs on Player.Functions with the same answers.
const qbPlayer = {
  async deposit(p, account, amount) {
    if (p.PlayerData.money?.[account] === undefined) return 'invalid';
    return first(await p.Functions.AddMoney(account, amount, REASON)) === true ? 'ok' : 'failed';
  },
  async withdraw(p, account, amount) {
    const current = p.PlayerData.money?.[account];
    if (current === undefined) return 'invalid';
    if (Number(current) < amount) return 'insufficient';
    return first(await p.Functions.RemoveMoney(account, amount, REASON)) === true ? 'ok' : 'failed';
  },
  async setJob(p, job, grade) {
    return first(await p.Functions.SetJob(job, String(grade))) === false ? 'invalid' : 'ok';
  },
};

function qb(fx) {
  const core = () => fx.exports('qb-core');
  return {
    name: 'qbcore',
    cashAccount: 'cash',
    reset() {},
    async character(src) {
      const p = await core().GetPlayer(src);
      return p?.PlayerData ? { handle: p, dead: downed(p.PlayerData.metadata) } : null;
    },
    ...qbPlayer,
  };
}

function qbx(fx) {
  const core = () => fx.exports('qbx_core');
  return {
    name: 'qbox',
    cashAccount: 'cash',
    reset() {},
    async character(src) {
      const p = await core().GetPlayer(src);
      return p?.PlayerData ? { handle: p, dead: downed(p.PlayerData.metadata), src } : null;
    },
    async deposit(p, account, amount) {
      if (p.PlayerData.money?.[account] === undefined) return 'invalid';
      return first(await core().AddMoney(p.PlayerData.source, account, amount, REASON)) === true ? 'ok' : 'failed';
    },
    async withdraw(p, account, amount) {
      const current = p.PlayerData.money?.[account];
      if (current === undefined) return 'invalid';
      if (Number(current) < amount) return 'insufficient';
      return first(await core().RemoveMoney(p.PlayerData.source, account, amount, REASON)) === true ? 'ok' : 'failed';
    },
    // A bare false means an unknown job or grade; false with an error object is a failure inside Qbox.
    async setJob(p, job, grade) {
      const result = await core().SetJob(p.PlayerData.source, job, grade);
      if (result === true || first(result) === true) return 'ok';
      return Array.isArray(result) ? 'failed' : 'invalid';
    },
  };
}

module.exports = { esx, qb, qbx, qbPlayer, downed, REASON };
