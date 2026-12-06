'use strict';

const { getDb } = require('../db');
const { ensureGuildConfig } = require('./guildRepo');

function findProcessedLink(guildId, platform, productId) {
  ensureGuildConfig(guildId);
  const db = getDb();
  return db
    .prepare(`
      SELECT *
      FROM processed_links
      WHERE guild_id = ? AND platform = ? AND product_id = ?
    `)
    .get(guildId, platform, productId);
}

function recordProcessedLink(guildId, record) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const now = Date.now();
  const ttlHours = Number.isFinite(record.ttlHours) ? record.ttlHours : 24;
  const expiresAt = now + ttlHours * 3600 * 1000;

  db.prepare(`
    INSERT INTO processed_links (
      guild_id, platform, product_id, canonical_url, agent_name,
      qc_found, photos_count, detected_by_user_id, source_channel_id,
      output_message_id, detected_at, expires_at
    ) VALUES (
      @guild_id, @platform, @product_id, @canonical_url, @agent_name,
      @qc_found, @photos_count, @detected_by_user_id, @source_channel_id,
      @output_message_id, @detected_at, @expires_at
    )
    ON CONFLICT(guild_id, platform, product_id) DO UPDATE SET
      canonical_url = excluded.canonical_url,
      agent_name = excluded.agent_name,
      qc_found = excluded.qc_found,
      photos_count = excluded.photos_count,
      detected_by_user_id = excluded.detected_by_user_id,
      source_channel_id = excluded.source_channel_id,
      output_message_id = COALESCE(excluded.output_message_id, processed_links.output_message_id),
      detected_at = excluded.detected_at,
      expires_at = excluded.expires_at
  `).run({
    guild_id: guildId,
    platform: record.platform,
    product_id: record.productId,
    canonical_url: record.canonicalUrl,
    agent_name: record.agentName || null,
    qc_found: record.qcFound ? 1 : 0,
    photos_count: Number.isFinite(record.photosCount) ? record.photosCount : 0,
    detected_by_user_id: record.userId || null,
    source_channel_id: record.channelId || null,
    output_message_id: record.outputMessageId || null,
    detected_at: now,
    expires_at: expiresAt,
  });

  return findProcessedLink(guildId, record.platform, record.productId);
}

module.exports = {
  findProcessedLink,
  recordProcessedLink,
};
