'use strict';

const { getDb } = require('../db');
const { ensureGuildConfig } = require('./guildRepo');

function recordMetric(guildId, metricType, options = {}) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const value = Number.isFinite(options.value) ? options.value : 1;
  db.prepare(`
    INSERT INTO statistics (guild_id, metric_type, platform, agent_name, value, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    guildId,
    String(metricType),
    options.platform || null,
    options.agentName || null,
    value,
    Date.now()
  );
}

function getTimeframeStartMs(timeframe) {
  const now = Date.now();
  switch (timeframe) {
    case '24h':
      return now - 24 * 3600 * 1000;
    case '7d':
      return now - 7 * 24 * 3600 * 1000;
    case '30d':
      return now - 30 * 24 * 3600 * 1000;
    case 'all':
    default:
      return 0;
  }
}

function getGuildStats(guildId, timeframe = '7d') {
  ensureGuildConfig(guildId);
  const db = getDb();
  const sinceMs = getTimeframeStartMs(timeframe);

  const metricRows = db
    .prepare(`
      SELECT metric_type, COALESCE(SUM(value), 0) AS total
      FROM statistics
      WHERE guild_id = ? AND created_at >= ?
      GROUP BY metric_type
    `)
    .all(guildId, sinceMs);

  const counts = {
    links_detected: 0,
    products_found: 0,
    qc_results: 0,
    photos_served: 0,
    api_errors: 0,
    duplicates_skipped: 0,
  };

  for (const row of metricRows) {
    if (Object.prototype.hasOwnProperty.call(counts, row.metric_type)) {
      counts[row.metric_type] = Number(row.total) || 0;
    }
  }

  const topPlatforms = db
    .prepare(`
      SELECT platform, COALESCE(SUM(value), 0) AS total
      FROM statistics
      WHERE guild_id = ? AND created_at >= ? AND platform IS NOT NULL AND platform != ''
      GROUP BY platform
      ORDER BY total DESC
      LIMIT 5
    `)
    .all(guildId, sinceMs);

  const topAgents = db
    .prepare(`
      SELECT agent_name, COALESCE(SUM(value), 0) AS total
      FROM statistics
      WHERE guild_id = ? AND created_at >= ? AND agent_name IS NOT NULL AND agent_name != ''
      GROUP BY agent_name
      ORDER BY total DESC
      LIMIT 5
    `)
    .all(guildId, sinceMs);

  const lastRow = db
    .prepare(`
      SELECT MAX(created_at) AS last_ts
      FROM statistics
      WHERE guild_id = ?
    `)
    .get(guildId);

  return {
    guildId,
    timeframe,
    counts,
    topPlatforms,
    topAgents,
    lastActivityAt: lastRow && lastRow.last_ts ? Number(lastRow.last_ts) : null,
  };
}

module.exports = {
  recordMetric,
  getGuildStats,
};
