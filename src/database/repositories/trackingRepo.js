'use strict';

const { getDb } = require('../db');
const { ensureGuildConfig } = require('./guildRepo');
const { normalizeHexColor } = require('../../utils/validators');

function getDefaultTrackingConfig(guildId, now = Date.now()) {
  return {
    guild_id: guildId,
    enabled: 1,
    panel_channel_id: '',
    panel_message_id: '',
    delivery_mode: 'channel', // 'dm' | 'channel'
    language: 'pl', // 'pl' | 'en'
    brand_name: 'Repscore.eu',
    footer_text: '© Repscore.eu',
    panel_title: '🗺️ × TRACKING!',
    panel_description: '',
    button_label: '📍 Sprawdź paczkę',
    embed_color: '#09090B',
    icon_url: '',
    updated_at: now,
  };
}

function ensureTrackingConfig(guildId) {
  if (!guildId) throw new Error('Wymagany guildId');
  ensureGuildConfig(guildId);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM tracking_configs WHERE guild_id = ?').get(guildId);
  if (existing) {
    return existing;
  }

  const defaults = getDefaultTrackingConfig(guildId, Date.now());
  db.prepare(`
    INSERT INTO tracking_configs (
      guild_id, enabled, panel_channel_id, panel_message_id, delivery_mode, language,
      brand_name, footer_text, panel_title, panel_description, button_label, embed_color, icon_url, updated_at
    ) VALUES (
      @guild_id, @enabled, @panel_channel_id, @panel_message_id, @delivery_mode, @language,
      @brand_name, @footer_text, @panel_title, @panel_description, @button_label, @embed_color, @icon_url, @updated_at
    )
  `).run(defaults);

  return db.prepare('SELECT * FROM tracking_configs WHERE guild_id = ?').get(guildId);
}

function getTrackingConfig(guildId) {
  return ensureTrackingConfig(guildId);
}

function updateTrackingConfig(guildId, patch) {
  ensureTrackingConfig(guildId);
  const db = getDb();

  const allowed = [
    'enabled',
    'panel_channel_id',
    'panel_message_id',
    'delivery_mode',
    'language',
    'brand_name',
    'footer_text',
    'panel_title',
    'panel_description',
    'button_label',
    'embed_color',
    'icon_url',
  ];

  const updates = [];
  const params = { guild_id: guildId, updated_at: Date.now() };

  for (const key of allowed) {
    if (!Object.prototype.hasOwnProperty.call(patch, key)) continue;
    let val = patch[key];
    if (key === 'enabled') {
      val = val ? 1 : 0;
    } else if (key === 'delivery_mode') {
      val = val === 'dm' ? 'dm' : 'channel';
    } else if (key === 'language') {
      val = String(val).toLowerCase() === 'en' ? 'en' : 'pl';
    } else if (key === 'embed_color') {
      val = normalizeHexColor(val, '#09090B');
    } else if (typeof val === 'string') {
      val = val.trim().slice(0, 500);
    } else {
      val = '';
    }
    updates.push(`${key} = @${key}`);
    params[key] = val;
  }

  if (updates.length === 0) {
    return getTrackingConfig(guildId);
  }

  updates.push('updated_at = @updated_at');
  db.prepare(`UPDATE tracking_configs SET ${updates.join(', ')} WHERE guild_id = @guild_id`).run(params);
  return getTrackingConfig(guildId);
}

module.exports = {
  ensureTrackingConfig,
  getTrackingConfig,
  updateTrackingConfig,
};
