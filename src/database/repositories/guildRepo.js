'use strict';

const { getDb } = require('../db');
const { config } = require('../../config');
const { normalizeHexColor } = require('../../utils/validators');

const DEFAULT_PLATFORMS = ['weidian', 'taobao', '1688'];

function getDefaultConfigValues(guildId, now = Date.now()) {
  return {
    guild_id: guildId,
    bot_enabled: 1,
    auto_detect: 1,
    auto_send_photos: 1,
    auto_publish: 1,
    language: 'pl',
    duplicate_ttl_hours: config.defaultDuplicateTtlHours,
    embed_color: config.defaultEmbedColor,
    embed_title: 'Product {{product_id}}',
    embed_author: 'Repscore.eu',
    embed_footer: 'Repscore.eu — QC Search Engine',
    embed_icon_url: '',
    embed_thumbnail_url: '',
    show_provider: 1,
    show_photos_count: 1,
    show_batches: 1,
    show_sku: 1,
    show_weight: 1,
    show_preview: 1,
    created_at: now,
    updated_at: now,
  };
}

function ensureGuildConfig(guildId) {
  if (!guildId) throw new Error('Wymagany guildId');
  const db = getDb();
  const existing = db.prepare('SELECT * FROM guild_configs WHERE guild_id = ?').get(guildId);
  if (existing) {
    return existing;
  }

  const now = Date.now();
  const defaults = getDefaultConfigValues(guildId, now);

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO guild_configs (
        guild_id, bot_enabled, auto_detect, auto_send_photos, auto_publish,
        language, duplicate_ttl_hours, embed_color, embed_title, embed_author,
        embed_footer, embed_icon_url, embed_thumbnail_url,
        show_provider, show_photos_count, show_batches, show_sku, show_weight, show_preview,
        created_at, updated_at
      ) VALUES (
        @guild_id, @bot_enabled, @auto_detect, @auto_send_photos, @auto_publish,
        @language, @duplicate_ttl_hours, @embed_color, @embed_title, @embed_author,
        @embed_footer, @embed_icon_url, @embed_thumbnail_url,
        @show_provider, @show_photos_count, @show_batches, @show_sku, @show_weight, @show_preview,
        @created_at, @updated_at
      )
    `).run(defaults);

    const insertPlatform = db.prepare(`
      INSERT OR IGNORE INTO enabled_platforms (guild_id, platform, enabled)
      VALUES (?, ?, 1)
    `);
    for (const p of DEFAULT_PLATFORMS) {
      insertPlatform.run(guildId, p);
    }

    const presets = db.prepare('SELECT id, default_enabled FROM agents').all();
    const insertGuildAgent = db.prepare(`
      INSERT OR IGNORE INTO guild_agents (guild_id, agent_id, enabled)
      VALUES (?, ?, ?)
    `);
    for (const preset of presets) {
      insertGuildAgent.run(guildId, preset.id, preset.default_enabled ? 1 : 0);
    }
  });

  tx();
  return db.prepare('SELECT * FROM guild_configs WHERE guild_id = ?').get(guildId);
}

function getGuildConfig(guildId) {
  return ensureGuildConfig(guildId);
}

function updateGuildConfig(guildId, patch) {
  if (!guildId) throw new Error('Wymagany guildId');
  ensureGuildConfig(guildId);
  const db = getDb();

  const allowedFields = [
    'bot_enabled',
    'auto_detect',
    'auto_send_photos',
    'auto_publish',
    'language',
    'duplicate_ttl_hours',
    'embed_color',
    'embed_title',
    'embed_author',
    'embed_footer',
    'embed_icon_url',
    'embed_thumbnail_url',
    'show_provider',
    'show_photos_count',
    'show_batches',
    'show_sku',
    'show_weight',
    'show_preview',
  ];

  const updates = [];
  const params = { guild_id: guildId, updated_at: Date.now() };

  for (const key of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(patch, key)) {
      let val = patch[key];
      if (key === 'embed_color') {
        val = normalizeHexColor(val);
      } else if (
        [
          'bot_enabled',
          'auto_detect',
          'auto_send_photos',
          'auto_publish',
          'show_provider',
          'show_photos_count',
          'show_batches',
          'show_sku',
          'show_weight',
          'show_preview',
        ].includes(key)
      ) {
        val = val ? 1 : 0;
      } else if (key === 'duplicate_ttl_hours') {
        const n = Number.parseInt(String(val), 10);
        val = Number.isFinite(n) && n >= 0 && n <= 8760 ? n : config.defaultDuplicateTtlHours;
      } else if (key === 'language') {
        val = ['pl', 'en'].includes(String(val).toLowerCase()) ? String(val).toLowerCase() : 'pl';
      } else if (typeof val === 'string') {
        val = val.trim().slice(0, 256);
      }
      updates.push(`${key} = @${key}`);
      params[key] = val;
    }
  }

  if (updates.length === 0) {
    return getGuildConfig(guildId);
  }

  updates.push('updated_at = @updated_at');
  db.prepare(`UPDATE guild_configs SET ${updates.join(', ')} WHERE guild_id = @guild_id`).run(params);
  return getGuildConfig(guildId);
}

function resetGuildConfig(guildId) {
  if (!guildId) throw new Error('Wymagany guildId');
  const db = getDb();
  const current = db.prepare('SELECT created_at FROM guild_configs WHERE guild_id = ?').get(guildId);
  const createdAt = current ? current.created_at : Date.now();
  const now = Date.now();
  const defaults = getDefaultConfigValues(guildId, now);
  defaults.created_at = createdAt;

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE guild_configs SET
        bot_enabled = @bot_enabled,
        auto_detect = @auto_detect,
        auto_send_photos = @auto_send_photos,
        auto_publish = @auto_publish,
        language = @language,
        duplicate_ttl_hours = @duplicate_ttl_hours,
        embed_color = @embed_color,
        embed_title = @embed_title,
        embed_author = @embed_author,
        embed_footer = @embed_footer,
        embed_icon_url = @embed_icon_url,
        embed_thumbnail_url = @embed_thumbnail_url,
        show_provider = @show_provider,
        show_photos_count = @show_photos_count,
        show_batches = @show_batches,
        show_sku = @show_sku,
        show_weight = @show_weight,
        show_preview = @show_preview,
        updated_at = @updated_at
      WHERE guild_id = @guild_id
    `).run(defaults);

    for (const p of DEFAULT_PLATFORMS) {
      db.prepare(`
        INSERT INTO enabled_platforms (guild_id, platform, enabled)
        VALUES (?, ?, 1)
        ON CONFLICT(guild_id, platform) DO UPDATE SET enabled = 1
      `).run(guildId, p);
    }

    const presets = db.prepare('SELECT id, default_enabled FROM agents').all();
    const updPreset = db.prepare('UPDATE guild_agents SET enabled = ? WHERE guild_id = ? AND agent_id = ?');
    for (const pr of presets) {
      updPreset.run(pr.default_enabled ? 1 : 0, guildId, pr.id);
    }

    db.prepare('DELETE FROM monitored_channels WHERE guild_id = ?').run(guildId);
    db.prepare('DELETE FROM output_channels WHERE guild_id = ?').run(guildId);
  });

  tx();
  return getGuildConfig(guildId);
}

module.exports = {
  ensureGuildConfig,
  getGuildConfig,
  updateGuildConfig,
  resetGuildConfig,
  DEFAULT_PLATFORMS,
};
