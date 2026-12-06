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

function getGuildPresetAgents(guildId) {
  ensureGuildConfig(guildId);
  const db = getDb();

  const presets = db.prepare('SELECT * FROM agents ORDER BY id ASC').all();
  const insertMissing = db.prepare(`
    INSERT OR IGNORE INTO guild_agents (guild_id, agent_id, enabled)
    VALUES (?, ?, ?)
  `);
  for (const preset of presets) {
    insertMissing.run(guildId, preset.id, preset.default_enabled ? 1 : 0);
  }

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
        ga.enabled
      FROM agents a
      INNER JOIN guild_agents ga ON ga.agent_id = a.id
      WHERE ga.guild_id = ?
      ORDER BY a.id ASC
    `)
    .all(guildId);

  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    domains: safeParseJsonArray(r.domains_json, []),
    paramNames: safeParseJsonArray(r.param_names_json, ['url', 'link', 'goodsUrl']),
    regexPattern: r.regex_pattern || null,
    convertTemplate: r.convert_template || null,
    description: r.description || '',
    enabled: Boolean(r.enabled),
    isCustom: false,
  }));
}

function togglePresetAgent(guildId, agentId) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const row = db
    .prepare('SELECT enabled FROM guild_agents WHERE guild_id = ? AND agent_id = ?')
    .get(guildId, agentId);

  const nextVal = row && row.enabled ? 0 : 1;
  db.prepare(`
    INSERT INTO guild_agents (guild_id, agent_id, enabled)
    VALUES (?, ?, ?)
    ON CONFLICT(guild_id, agent_id) DO UPDATE SET enabled = excluded.enabled
  `).run(guildId, agentId, nextVal);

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
    name: r.name,
    domains: safeParseJsonArray(r.domains_json, []),
    paramNames: safeParseJsonArray(r.param_names_json, ['url', 'link', 'goodsUrl']),
    regexPattern: r.regex_pattern || null,
    convertTemplate: r.convert_template || null,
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
        guild_id, name, domains_json, param_names_json, regex_pattern, convert_template, enabled, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    `)
    .run(
      guildId,
      data.name,
      JSON.stringify(data.domains),
      JSON.stringify(data.paramNames),
      data.regexPattern || null,
      data.convertTemplate || null,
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
    name: r.name,
    domains: safeParseJsonArray(r.domains_json, []),
    paramNames: safeParseJsonArray(r.param_names_json, ['url', 'link', 'goodsUrl']),
    regexPattern: r.regex_pattern || null,
    convertTemplate: r.convert_template || null,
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
    SET name = ?, domains_json = ?, param_names_json = ?, regex_pattern = ?, convert_template = ?, updated_at = ?
    WHERE guild_id = ? AND id = ?
  `).run(
    data.name,
    JSON.stringify(data.domains),
    JSON.stringify(data.paramNames),
    data.regexPattern || null,
    data.convertTemplate || null,
    now,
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
  getGuildPresetAgents,
  togglePresetAgent,
  getCustomAgents,
  createCustomAgent,
  getCustomAgentById,
  updateCustomAgent,
  toggleCustomAgent,
  deleteCustomAgent,
  getAllActiveAgentsForGuild,
  getAllConfiguredAgentsForGuild,
};
