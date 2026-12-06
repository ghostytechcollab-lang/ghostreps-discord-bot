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
    converter_enabled: 1,
    converter_brand_name: 'Repscore.eu · Link Converter',
    converter_description: 'Otwórz produkt u wybranego agenta lub sprawdź jego zdjęcia QC.',
    converter_footer: 'Repscore.eu · Linki zakupowe',
    converter_color: '#09090B',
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
    // Upewnij sie, ze istnieje tez rekord qc_finder_configs dla danego serwera
    db.prepare(`
      INSERT OR IGNORE INTO qc_finder_configs (
        guild_id, logo_emoji, logo_emoji_id, logo_url, button_label, target_base_url, updated_at
      ) VALUES (?, '🔍', NULL, '', 'Sprawdź QC', 'https://www.repscore.eu', ?)
    `).run(guildId, Date.now());
    return existing;
  }

  const now = Date.now();
  const defaults = getDefaultConfigValues(guildId, now);

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO guild_configs (
        guild_id, bot_enabled, auto_detect, auto_send_photos, auto_publish,
        converter_enabled, converter_brand_name, converter_description, converter_footer, converter_color,
        language, duplicate_ttl_hours, embed_color, embed_title, embed_author,
        embed_footer, embed_icon_url, embed_thumbnail_url,
        show_provider, show_photos_count, show_batches, show_sku, show_weight, show_preview,
        created_at, updated_at
      ) VALUES (
        @guild_id, @bot_enabled, @auto_detect, @auto_send_photos, @auto_publish,
        @converter_enabled, @converter_brand_name, @converter_description, @converter_footer, @converter_color,
        @language, @duplicate_ttl_hours, @embed_color, @embed_title, @embed_author,
        @embed_footer, @embed_icon_url, @embed_thumbnail_url,
        @show_provider, @show_photos_count, @show_batches, @show_sku, @show_weight, @show_preview,
        @created_at, @updated_at
      )
    `).run(defaults);

    db.prepare(`
      INSERT OR IGNORE INTO qc_finder_configs (
        guild_id, logo_emoji, logo_emoji_id, logo_url, button_label, target_base_url, updated_at
      ) VALUES (?, '🔍', NULL, '', 'Sprawdź QC', 'https://www.repscore.eu', ?)
    `).run(guildId, now);

    const insertPlatform = db.prepare(`
      INSERT OR IGNORE INTO enabled_platforms (guild_id, platform, enabled)
      VALUES (?, ?, 1)
    `);
    for (const p of DEFAULT_PLATFORMS) {
      insertPlatform.run(guildId, p);
    }

    const presets = db.prepare('SELECT id, slug, default_enabled FROM agents ORDER BY id ASC').all();
    const insertGuildAgent = db.prepare(`
      INSERT OR IGNORE INTO guild_agents (guild_id, agent_id, enabled)
      VALUES (?, ?, ?)
    `);
    const insertAgentBtn = db.prepare(`
      INSERT OR IGNORE INTO guild_agent_buttons (guild_id, agent_slug, enabled, sort_order)
      VALUES (?, ?, ?, ?)
    `);
    presets.forEach((preset, idx) => {
      const isEnabled = preset.default_enabled ? 1 : 0;
      insertGuildAgent.run(guildId, preset.id, isEnabled);
      insertAgentBtn.run(guildId, preset.slug, isEnabled, idx);
    });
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
    'converter_enabled',
    'converter_brand_name',
    'converter_description',
    'converter_footer',
    'converter_color',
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
      if (key === 'embed_color' || key === 'converter_color') {
        val = normalizeHexColor(val);
      } else if (
        [
          'bot_enabled',
          'auto_detect',
          'auto_send_photos',
          'auto_publish',
          'converter_enabled',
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
        val = val.trim().slice(0, 400);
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
        converter_enabled = @converter_enabled,
        converter_brand_name = @converter_brand_name,
        converter_description = @converter_description,
        converter_footer = @converter_footer,
        converter_color = @converter_color,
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

    const presets = db.prepare('SELECT id, slug, default_enabled FROM agents').all();
    const updPreset = db.prepare('UPDATE guild_agents SET enabled = ? WHERE guild_id = ? AND agent_id = ?');
    const updBtn = db.prepare('UPDATE guild_agent_buttons SET enabled = ? WHERE guild_id = ? AND agent_slug = ?');
    for (const pr of presets) {
      const isEn = pr.default_enabled ? 1 : 0;
      updPreset.run(isEn, guildId, pr.id);
      updBtn.run(isEn, guildId, pr.slug);
    }

    db.prepare('DELETE FROM monitored_channels WHERE guild_id = ?').run(guildId);
    db.prepare('DELETE FROM output_channels WHERE guild_id = ?').run(guildId);
    db.prepare('DELETE FROM converter_monitored_channels WHERE guild_id = ?').run(guildId);
    db.prepare('DELETE FROM converter_output_channels WHERE guild_id = ?').run(guildId);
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
