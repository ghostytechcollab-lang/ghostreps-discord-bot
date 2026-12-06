'use strict';

const { getDb } = require('../db');
const { ensureGuildConfig } = require('./guildRepo');
const { config } = require('../../config');

function safeParseJsonArray(raw, fallback = []) {
  if (!raw || typeof raw !== 'string') return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch (_) {
    return fallback;
  }
}

function getGuildAgentLogosMap(guildId) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const rows = db
    .prepare('SELECT agent_slug, emoji_value, emoji_id, logo_url FROM custom_agent_logos WHERE guild_id = ?')
    .all(guildId);
  const map = new Map();
  for (const r of rows) {
    map.set(r.agent_slug, {
      emojiValue: r.emoji_value || '',
      emojiId: r.emoji_id || null,
      logoUrl: r.logo_url || '',
    });
  }
  return map;
}

function setAgentLogoForGuild(guildId, agentSlug, { emojiValue = '', emojiId = null, logoUrl = '' }) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const slug = String(agentSlug || '').trim().toLowerCase();
  if (!slug) throw new Error('Wymagany slug agenta.');

  db.prepare(`
    INSERT INTO custom_agent_logos (guild_id, agent_slug, emoji_value, emoji_id, logo_url, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(guild_id, agent_slug) DO UPDATE SET
      emoji_value = excluded.emoji_value,
      emoji_id = excluded.emoji_id,
      logo_url = excluded.logo_url,
      updated_at = excluded.updated_at
  `).run(guildId, slug, emojiValue || '', emojiId || null, logoUrl || '', Date.now());
}

function clearAgentLogoForGuild(guildId, agentSlug) {
  ensureGuildConfig(guildId);
  const db = getDb();
  db.prepare('DELETE FROM custom_agent_logos WHERE guild_id = ? AND agent_slug = ?').run(
    guildId,
    String(agentSlug || '').trim().toLowerCase()
  );
}

function getQcFinderConfig(guildId) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const row = db.prepare('SELECT * FROM qc_finder_configs WHERE guild_id = ?').get(guildId);
  return (
    row || {
      guild_id: guildId,
      logo_emoji: '🔍',
      logo_emoji_id: null,
      logo_url: '',
      button_label: 'Sprawdź QC',
      target_base_url: 'https://www.repscore.eu',
      updated_at: Date.now(),
    }
  );
}

function updateQcFinderConfig(guildId, patch) {
  ensureGuildConfig(guildId);
  const current = getQcFinderConfig(guildId);
  const db = getDb();
  const next = {
    guild_id: guildId,
    logo_emoji: patch.logo_emoji !== undefined ? String(patch.logo_emoji || '').trim() : current.logo_emoji,
    logo_emoji_id: patch.logo_emoji_id !== undefined ? patch.logo_emoji_id || null : current.logo_emoji_id,
    logo_url: patch.logo_url !== undefined ? String(patch.logo_url || '').trim() : current.logo_url,
    button_label:
      patch.button_label !== undefined
        ? String(patch.button_label || 'Sprawdź QC').trim().slice(0, 60)
        : current.button_label,
    target_base_url:
      patch.target_base_url !== undefined
        ? String(patch.target_base_url || 'https://www.repscore.eu').trim().replace(/\/+$/, '')
        : current.target_base_url,
    updated_at: Date.now(),
  };

  db.prepare(`
    INSERT INTO qc_finder_configs (
      guild_id, logo_emoji, logo_emoji_id, logo_url, button_label, target_base_url, updated_at
    ) VALUES (
      @guild_id, @logo_emoji, @logo_emoji_id, @logo_url, @button_label, @target_base_url, @updated_at
    )
    ON CONFLICT(guild_id) DO UPDATE SET
      logo_emoji = excluded.logo_emoji,
      logo_emoji_id = excluded.logo_emoji_id,
      logo_url = excluded.logo_url,
      button_label = excluded.button_label,
      target_base_url = excluded.target_base_url,
      updated_at = excluded.updated_at
  `).run(next);

  return getQcFinderConfig(guildId);
}

function getGuildPresetAgents(guildId) {
  ensureGuildConfig(guildId);
  const db = getDb();

  const presets = db.prepare('SELECT * FROM agents ORDER BY id ASC').all();
  const insertMissing = db.prepare(`
    INSERT OR IGNORE INTO guild_agents (guild_id, agent_id, enabled)
    VALUES (?, ?, ?)
  `);
  const insertMissingBtn = db.prepare(`
    INSERT OR IGNORE INTO guild_agent_buttons (guild_id, agent_slug, enabled, sort_order)
    VALUES (?, ?, ?, ?)
  `);
  presets.forEach((preset, idx) => {
    const def = preset.default_enabled ? 1 : 0;
    insertMissing.run(guildId, preset.id, def);
    insertMissingBtn.run(guildId, preset.slug, def, idx);
  });

  const logosMap = getGuildAgentLogosMap(guildId);

  const rows = db
    .prepare(`
      SELECT
        a.id,
        a.slug,
        a.name,
        a.domains_json,
        a.param_names_json,
        a.regex_pattern,
        a.convert_template,
        a.description,
        COALESCE(gab.enabled, ga.enabled) AS enabled
      FROM agents a
      LEFT JOIN guild_agents ga ON ga.agent_id = a.id AND ga.guild_id = ?
      LEFT JOIN guild_agent_buttons gab ON gab.agent_slug = a.slug AND gab.guild_id = ?
      ORDER BY COALESCE(gab.sort_order, a.id) ASC, a.id ASC
    `)
    .all(guildId, guildId);

  return rows.map((r) => {
    const logoInfo = logosMap.get(r.slug) || { emojiValue: '', emojiId: null, logoUrl: '' };
    return {
      id: r.id,
      slug: r.slug,
      name: r.name,
      domains: safeParseJsonArray(r.domains_json, []),
      paramNames: safeParseJsonArray(r.param_names_json, ['url', 'link', 'goodsUrl']),
      regexPattern: r.regex_pattern || null,
      convertTemplate: r.convert_template || null,
      description: r.description || '',
      logoEmoji: logoInfo.emojiValue || '',
      logoEmojiId: logoInfo.emojiId || null,
      logoUrl: logoInfo.logoUrl || '',
      enabled: Boolean(r.enabled),
      isCustom: false,
    };
  });
}

function togglePresetAgent(guildId, agentId) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const agentRow = db.prepare('SELECT id, slug FROM agents WHERE id = ?').get(agentId);
  if (!agentRow) return getGuildPresetAgents(guildId);

  const btnRow = db
    .prepare('SELECT enabled FROM guild_agent_buttons WHERE guild_id = ? AND agent_slug = ?')
    .get(guildId, agentRow.slug);
  const gaRow = db
    .prepare('SELECT enabled FROM guild_agents WHERE guild_id = ? AND agent_id = ?')
    .get(guildId, agentId);

  const currentEnabled = btnRow ? Boolean(btnRow.enabled) : Boolean(gaRow && gaRow.enabled);
  const nextVal = currentEnabled ? 0 : 1;

  db.prepare(`
    INSERT INTO guild_agents (guild_id, agent_id, enabled)
    VALUES (?, ?, ?)
    ON CONFLICT(guild_id, agent_id) DO UPDATE SET enabled = excluded.enabled
  `).run(guildId, agentId, nextVal);

  db.prepare(`
    INSERT INTO guild_agent_buttons (guild_id, agent_slug, enabled, sort_order)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(guild_id, agent_slug) DO UPDATE SET enabled = excluded.enabled
  `).run(guildId, agentRow.slug, nextVal, agentId);

  return getGuildPresetAgents(guildId);
}

function getCustomAgents(guildId) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM custom_agents WHERE guild_id = ? ORDER BY id ASC')
    .all(guildId);

  return rows.map((r) => ({
    id: r.id,
    guildId: r.guild_id,
    slug: `custom_${r.id}`,
    name: r.name,
    domains: safeParseJsonArray(r.domains_json, []),
    paramNames: safeParseJsonArray(r.param_names_json, ['url', 'link', 'goodsUrl']),
    regexPattern: r.regex_pattern || null,
    convertTemplate: r.convert_template || null,
    logoEmoji: r.logo_emoji || '',
    enabled: Boolean(r.enabled),
    isCustom: true,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

function createCustomAgent(guildId, data) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const countRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM custom_agents WHERE guild_id = ?')
    .get(guildId);

  if (countRow && countRow.cnt >= config.maxCustomAgentsPerGuild) {
    throw new Error(`Osiagnieto limit wlasnych agentow na serwerze (${config.maxCustomAgentsPerGuild}).`);
  }

  const now = Date.now();
  const info = db
    .prepare(`
      INSERT INTO custom_agents (
        guild_id, name, domains_json, param_names_json, regex_pattern, convert_template, logo_emoji, enabled, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `)
    .run(
      guildId,
      data.name,
      JSON.stringify(data.domains),
      JSON.stringify(data.paramNames),
      data.regexPattern || null,
      data.convertTemplate || null,
      data.logoEmoji || '',
      now,
      now
    );

  return getCustomAgentById(guildId, info.lastInsertRowid);
}

function getCustomAgentById(guildId, agentId) {
  const db = getDb();
  const r = db
    .prepare('SELECT * FROM custom_agents WHERE guild_id = ? AND id = ?')
    .get(guildId, agentId);
  if (!r) return null;
  return {
    id: r.id,
    guildId: r.guild_id,
    slug: `custom_${r.id}`,
    name: r.name,
    domains: safeParseJsonArray(r.domains_json, []),
    paramNames: safeParseJsonArray(r.param_names_json, ['url', 'link', 'goodsUrl']),
    regexPattern: r.regex_pattern || null,
    convertTemplate: r.convert_template || null,
    logoEmoji: r.logo_emoji || '',
    enabled: Boolean(r.enabled),
    isCustom: true,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function updateCustomAgent(guildId, agentId, data) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const existing = getCustomAgentById(guildId, agentId);
  if (!existing) {
    throw new Error('Nie znaleziono wlasnego agenta na tym serwerze.');
  }

  const now = Date.now();
  db.prepare(`
    UPDATE custom_agents
    SET name = ?, domains_json = ?, param_names_json = ?, regex_pattern = ?, convert_template = ?, logo_emoji = COALESCE(?, logo_emoji), updated_at = ?
    WHERE guild_id = ? AND id = ?
  `).run(
    data.name,
    JSON.stringify(data.domains),
    JSON.stringify(data.paramNames),
    data.regexPattern || null,
    data.convertTemplate || null,
    data.logoEmoji !== undefined ? data.logoEmoji : null,
    now,
    guildId,
    agentId
  );

  return getCustomAgentById(guildId, agentId);
}

function setCustomAgentLogo(guildId, agentId, logoEmoji) {
  ensureGuildConfig(guildId);
  const db = getDb();
  db.prepare('UPDATE custom_agents SET logo_emoji = ?, updated_at = ? WHERE guild_id = ? AND id = ?').run(
    logoEmoji || '',
    Date.now(),
    guildId,
    agentId
  );
  return getCustomAgentById(guildId, agentId);
}

function toggleCustomAgent(guildId, agentId) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const existing = getCustomAgentById(guildId, agentId);
  if (!existing) {
    throw new Error('Nie znaleziono wlasnego agenta na tym serwerze.');
  }
  const nextVal = existing.enabled ? 0 : 1;
  db.prepare('UPDATE custom_agents SET enabled = ?, updated_at = ? WHERE guild_id = ? AND id = ?').run(
    nextVal,
    Date.now(),
    guildId,
    agentId
  );
  return getCustomAgentById(guildId, agentId);
}

function deleteCustomAgent(guildId, agentId) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const result = db.prepare('DELETE FROM custom_agents WHERE guild_id = ? AND id = ?').run(guildId, agentId);
  return result.changes > 0;
}

function getAllActiveAgentsForGuild(guildId) {
  const presets = getGuildPresetAgents(guildId).filter((a) => a.enabled);
  const customs = getCustomAgents(guildId).filter((a) => a.enabled);
  return [...presets, ...customs];
}

function getAllConfiguredAgentsForGuild(guildId) {
  const presets = getGuildPresetAgents(guildId);
  const customs = getCustomAgents(guildId);
  return [...presets, ...customs];
}

module.exports = {
  getGuildAgentLogosMap,
  setAgentLogoForGuild,
  clearAgentLogoForGuild,
  getQcFinderConfig,
  updateQcFinderConfig,
  getGuildPresetAgents,
  togglePresetAgent,
  getCustomAgents,
  createCustomAgent,
  getCustomAgentById,
  updateCustomAgent,
  setCustomAgentLogo,
  toggleCustomAgent,
  deleteCustomAgent,
  getAllActiveAgentsForGuild,
  getAllConfiguredAgentsForGuild,
};
