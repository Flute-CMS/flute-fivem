'use strict';
const { identityOf } = require('../identity');

const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '');

// EasyAdmin raises this with TriggerEvent from its own resource; anything else could put words in a player's mouth.
function watchEasyAdmin({ fx, events, players }) {
  fx.on('EasyAdmin:reportAdded', (_src, report) => {
    if (fx.invokingResource() !== 'EasyAdmin' || !report || typeof report !== 'object') return;
    // Type 1 is /report against a player; type 0 is /calladmin with nobody named.
    if (report.type !== 1) return;
    const reporter = players.bySource(Number(report.reporter));
    const target = players.bySource(Number(report.reported));
    if (!reporter?.rockstar || !target?.rockstar || reporter.rockstar === target.rockstar) return;
    // EasyAdmin reuses report numbers within a session, the time keeps the event id unique.
    const id = Number.isInteger(report.id) && Number.isInteger(report.reportTime) ? `ea-report-${report.id}-${report.reportTime}` : undefined;
    events.add(
      'chat.report',
      identityOf(reporter.rockstar),
      reporter.name,
      { target: identityOf(target.rockstar), target_name: text(target.name, 64), reason: text(report.reason, 200) },
      id,
    );
  });
}

module.exports = { watchEasyAdmin };
