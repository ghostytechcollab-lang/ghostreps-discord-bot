'use strict';

const { getDb } = require('../db');
const { ensureGuildConfig } = require('./guildRepo');

function addAuditLog(guildId, actorId, action, details = null) {
  ensureGuildConfig(guildId);
  const db = getDb();
  db.prepare(`
    INSERT INTO audit_logs (guild_id, actor_id, action, details, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    guildId,
    String(actorId || 'system'),
    String(action),
    details ? String(details).slice(0, 500) : null,
    Date.now()
  );
}

function getRecentAuditLogs(guildId, limit = 10) {
  ensureGuildConfig(guildId);
  const db = getDb();
  return db
    .prepare(`
      SELECT actor_id, action, details, created_at
      FROM audit_logs
      WHERE guild_id = ?
      ORDER BY created_at DESC
      LIMIT ?
    `)
    .all(guildId, limit);
}

module.exports = {
  addAuditLog,
  getRecentAuditLogs,
};
