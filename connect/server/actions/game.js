'use strict';
const { outcome } = require('../link/queue');
const { first, second } = require('../bridges/result');

const NAME = /^[A-Za-z0-9_.:-]{1,64}$/;
const ACCOUNT = /^[a-z0-9_]{1,32}$/;
const MAX_AMOUNT = 1e9;

function objectArg(value, maxBytes) {
  if (value === undefined || value === null) return { ok: true, value: undefined };
  if (typeof value !== 'object' || Array.isArray(value)) return { ok: false };
  return JSON.stringify(value).length <= maxBytes ? { ok: true, value } : { ok: false };
}

function intArg(value, fallback, min, max) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

function gameActions({ fx, t, bridges }) {
  // Nothing is given while it does not fit; the player is told, and the command comes back in a minute.
  function full(player) {
    fx.chat(player.src, t('prefix'), t('inventory_full'));
    return outcome.deferred('inventory_full', 60);
  }

  // The framework object of the active character; null while the player is still choosing one.
  async function character(player) {
    const framework = bridges.framework();
    return framework ? framework.character(player.src) : null;
  }

  const money = (deposit) => ({
    available: () => bridges.framework() !== null,
    async run(command, player) {
      const amount = intArg(command.args.amount, null, 1, MAX_AMOUNT);
      const currency = command.args.currency === undefined || command.args.currency === null ? null : String(command.args.currency).toLowerCase();
      if (!command.rockstar || amount === null || (currency !== null && !ACCOUNT.test(currency))) return outcome.failed('invalid_args');
      if (!player) return outcome.deferred('player_offline');
      const framework = bridges.framework();
      const ch = await framework.character(player.src);
      if (!ch) return outcome.deferred('player_offline');
      const account = currency ?? framework.cashAccount;
      if (deposit && ch.dead && account === framework.cashAccount) return outcome.deferred('player_dead');
      const result = await (deposit ? framework.deposit(ch.handle, account, amount) : framework.withdraw(ch.handle, account, amount));
      if (result === 'ok') return outcome.done();
      if (result === 'invalid') return outcome.failed('invalid_args');
      if (result === 'insufficient') return outcome.failed('insufficient_funds');
      if (result === 'full') return full(player);
      return outcome.failed('refused_by_framework');
    },
  });

  return {
    'economy.deposit': money(true),
    'economy.withdraw': money(false),
    'fivem.item.give': {
      available: () => bridges.inventory() !== null,
      async run(command, player) {
        const item = command.args.item;
        const count = intArg(command.args.count, 1, 1, 1000);
        const metadata = objectArg(command.args.metadata, 1024);
        if (!command.rockstar || !NAME.test(item ?? '') || count === null || !metadata.ok) return outcome.failed('invalid_args');
        if (!player) return outcome.deferred('player_offline');
        const ch = await character(player);
        if (bridges.framework() && !ch) return outcome.deferred('player_offline');
        if (ch?.dead) return outcome.deferred('player_dead');
        const result = await bridges.inventory().give(player.src, item, count, metadata.value);
        if (result === 'ok') return outcome.done();
        if (result === 'invalid') return outcome.failed('invalid_args');
        if (result === 'offline') return outcome.deferred('player_offline');
        return full(player);
      },
    },
    'fivem.vehicle.give': {
      available: () => bridges.vehicles() !== null,
      async run(command, player) {
        const { model, garage } = command.args;
        const props = objectArg(command.args.props, 4096);
        if (!command.rockstar || !/^[A-Za-z0-9_]{1,64}$/.test(model ?? '') || !props.ok) return outcome.failed('invalid_args');
        if (garage !== undefined && garage !== null && !/^[A-Za-z0-9_-]{1,64}$/.test(String(garage))) return outcome.failed('invalid_args');
        if (!player) return outcome.deferred('player_offline');
        const ch = await character(player);
        const citizenid = ch?.handle?.PlayerData?.citizenid;
        if (!citizenid) return outcome.deferred('player_offline');
        const result = await bridges.vehicles().CreatePlayerVehicle({ model, citizenid, garage: garage ?? undefined, props: props.value });
        if (typeof first(result) === 'number') return outcome.done();
        return outcome.failed(String(second(result)?.code ?? 'refused_by_framework').slice(0, 64));
      },
    },
    'fivem.job.set': {
      available: () => bridges.framework() !== null,
      async run(command, player) {
        const job = command.args.job;
        const grade = intArg(command.args.grade, 0, 0, 1000);
        if (!command.rockstar || !/^[A-Za-z0-9_-]{1,64}$/.test(job ?? '') || grade === null) return outcome.failed('invalid_args');
        if (!player) return outcome.deferred('player_offline');
        const ch = await character(player);
        if (!ch) return outcome.deferred('player_offline');
        const result = await bridges.framework().setJob(ch.handle, job, grade);
        if (result === 'ok') return outcome.done();
        return result === 'invalid' ? outcome.failed('invalid_args') : outcome.failed('refused_by_framework');
      },
    },
  };
}

module.exports = { gameActions };
