'use strict';
const { outcome } = require('../link/queue');
const { normalizeRockstar } = require('../identity');
const { basicActions } = require('./basic');
const { groupActions } = require('./groups');
const { banActions } = require('./bans');
const { commsActions } = require('./comms');
const { gameActions } = require('./game');

function createActions(ctx) {
  const groups = groupActions(ctx);
  const bans = banActions(ctx);
  const comms = commsActions(ctx);
  const handlers = { ...basicActions(ctx), ...groups.actions, ...bans.actions, ...comms.actions, ...gameActions(ctx) };

  const available = () => Object.keys(handlers).filter((name) => handlers[name].available());

  async function execute(command) {
    const name = command.kind === 'raw' ? 'raw' : command.action;
    const handler = Object.hasOwn(handlers, name) ? handlers[name] : null;
    if (!handler || !handler.available()) return outcome.failed('unsupported_action');

    const rockstar = command.identity?.type === 'rockstar' ? normalizeRockstar(command.identity.value) : null;
    if (command.identity && !rockstar && (name !== 'raw' || command.require_online)) return outcome.failed('invalid_args');
    const player = rockstar ? ctx.players.find(rockstar) : null;
    if (command.require_online && !player) return outcome.deferred('player_offline');
    return handler.run({ ...command, rockstar }, player);
  }

  return { execute, available, groups, bans, comms };
}

module.exports = { createActions };
