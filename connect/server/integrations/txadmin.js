'use strict';
const { parseIdentifiers, rockstarOf, identityOf } = require('../identity');

const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');

// txAdmin raises these from its own resource; a client or another resource cannot, so the invoker is checked.
function watchTxAdmin({ fx, events, now = () => Math.floor(Date.now() / 1000) }) {
  const fromTxAdmin = () => fx.invokingResource() === 'monitor';

  fx.on('txAdmin:events:playerBanned', (_src, data) => {
    if (!fromTxAdmin() || !data || typeof data !== 'object') return;
    const rockstar = rockstarOf(parseIdentifiers(data.targetIds));
    if (!rockstar) return;
    const duration = typeof data.expiration === 'number' ? Math.max(1, Math.floor(data.expiration - now())) : 0;
    events.add(
      'ban.issued',
      identityOf(rockstar),
      data.targetName && data.targetName !== 'identifiers' ? text(data.targetName, 64) : null,
      { reason: text(data.reason, 200), duration, admin_name: text(data.author, 64), source: 'txadmin' },
      data.actionId ? `tx-ban-${text(String(data.actionId), 32)}` : undefined,
    );
  });

  fx.on('txAdmin:events:actionRevoked', (_src, data) => {
    if (!fromTxAdmin() || !data || data.actionType !== 'ban') return;
    const rockstar = rockstarOf(parseIdentifiers(data.playerIds));
    if (!rockstar) return;
    events.add(
      'ban.lifted',
      identityOf(rockstar),
      typeof data.playerName === 'string' ? text(data.playerName, 64) : null,
      { admin_name: text(data.revokedBy, 64), source: 'txadmin' },
      data.actionId ? `tx-unban-${text(String(data.actionId), 32)}` : undefined,
    );
  });
}

module.exports = { watchTxAdmin };
