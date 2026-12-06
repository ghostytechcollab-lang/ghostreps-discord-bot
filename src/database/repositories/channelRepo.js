'use strict';

const { getDb } = require('../db');
const { ensureGuildConfig } = require('./guildRepo');

function getMonitoredChannels(guildId) {
  ensureGuildConfig(guildId);
  const db = getDb();
  return db
    .prepare('SELECT channel_id, created_at FROM monitored_channels WHERE guild_id = ? ORDER BY created_at ASC')
    .all(guildId);
}

function setMonitoredChannels(guildId, channelIds) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const uniqueIds = [...new Set((channelIds || []).map((id) => String(id).trim()).filter(Boolean))];
  const now = Date.now();

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM monitored_channels WHERE guild_id = ?').run(guildId);
    const insert = db.prepare(`
      INSERT INTO monitored_channels (guild_id, channel_id, created_at)
      VALUES (?, ?, ?)
    `);
    for (const cid of uniqueIds) {
      insert.run(guildId, cid, now);
    }
  });

  tx();
  return getMonitoredChannels(guildId);
}

function getOutputChannels(guildId) {
  ensureGuildConfig(guildId);
  const db = getDb();
  return db
    .prepare('SELECT channel_id, created_at FROM output_channels WHERE guild_id = ? ORDER BY created_at ASC')
    .all(guildId);
}

function setOutputChannels(guildId, channelIds) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const uniqueIds = [...new Set((channelIds || []).map((id) => String(id).trim()).filter(Boolean))];
  const now = Date.now();

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM output_channels WHERE guild_id = ?').run(guildId);
    const insert = db.prepare(`
      INSERT INTO output_channels (guild_id, channel_id, created_at)
      VALUES (?, ?, ?)
    `);
    for (const cid of uniqueIds) {
      insert.run(guildId, cid, now);
    }
  });

  tx();
  return getOutputChannels(guildId);
}

// Dedykowane kanaly dla Link Convertera
function getConverterMonitoredChannels(guildId) {
  ensureGuildConfig(guildId);
  const db = getDb();
  return db
    .prepare('SELECT channel_id, created_at FROM converter_monitored_channels WHERE guild_id = ? ORDER BY created_at ASC')
    .all(guildId);
}

function setConverterMonitoredChannels(guildId, channelIds) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const uniqueIds = [...new Set((channelIds || []).map((id) => String(id).trim()).filter(Boolean))];
  const now = Date.now();

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM converter_monitored_channels WHERE guild_id = ?').run(guildId);
    const insert = db.prepare(`
      INSERT INTO converter_monitored_channels (guild_id, channel_id, created_at)
      VALUES (?, ?, ?)
    `);
    for (const cid of uniqueIds) {
      insert.run(guildId, cid, now);
    }
  });

  tx();
  return getConverterMonitoredChannels(guildId);
}

function getConverterOutputChannels(guildId) {
  ensureGuildConfig(guildId);
  const db = getDb();
  return db
    .prepare('SELECT channel_id, created_at FROM converter_output_channels WHERE guild_id = ? ORDER BY created_at ASC')
    .all(guildId);
}

function setConverterOutputChannels(guildId, channelIds) {
  ensureGuildConfig(guildId);
  const db = getDb();
  const uniqueIds = [...new Set((channelIds || []).map((id) => String(id).trim()).filter(Boolean))];
  const now = Date.now();

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM converter_output_channels WHERE guild_id = ?').run(guildId);
    const insert = db.prepare(`
      INSERT INTO converter_output_channels (guild_id, channel_id, created_at)
      VALUES (?, ?, ?)
    `);
    for (const cid of uniqueIds) {
      insert.run(guildId, cid, now);
    }
  });

  tx();
  return getConverterOutputChannels(guildId);
}

module.exports = {
  getMonitoredChannels,
  setMonitoredChannels,
  getOutputChannels,
  setOutputChannels,
  getConverterMonitoredChannels,
  setConverterMonitoredChannels,
  getConverterOutputChannels,
  setConverterOutputChannels,
};
