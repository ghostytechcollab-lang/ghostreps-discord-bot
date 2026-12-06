'use strict';

const { getDb } = require('../db');
const { ensureGuildConfig, DEFAULT_PLATFORMS } = require('./guildRepo');

function getEnabledPlatforms(guildId) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const rows = db
    .prepare('SELECT platform, enabled FROM enabled_platforms WHERE guild_id = ?')
    .all(guildId);

  const map = {};
  for (const p of DEFAULT_PLATFORMS) {
    map[p] = true;
  }
  for (const row of rows) {
    map[row.platform] = Boolean(row.enabled);
  }
  return map;
}

function togglePlatform(guildId, platform) {
  ensureGuildConfig(guildId);
  const normalized = String(platform || '').toLowerCase().trim();
  if (!DEFAULT_PLATFORMS.includes(normalized)) {
    throw new Error(`Nieobslugiwana platforma: ${platform}`);
  }
  const db = getDb();
  const currentMap = getEnabledPlatforms(guildId);
  const nextVal = currentMap[normalized] ? 0 : 1;

  db.prepare(`
    INSERT INTO enabled_platforms (guild_id, platform, enabled)
    VALUES (?, ?, ?)
    ON CONFLICT(guild_id, platform) DO UPDATE SET enabled = excluded.enabled
  `).run(guildId, normalized, nextVal);

  return getEnabledPlatforms(guildId);
}

module.exports = {
  getEnabledPlatforms,
  togglePlatform,
};
