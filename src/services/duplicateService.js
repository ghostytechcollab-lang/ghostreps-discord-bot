'use strict';

const { findProcessedLink, recordProcessedLink } = require('../database/repositories/linkRepo');
const { getGuildConfig } = require('../database/repositories/guildRepo');

function checkDuplicateStatus(guildId, platform, productId) {
  const guildCfg = getGuildConfig(guildId);
  const ttlHours = Number.isFinite(guildCfg.duplicate_ttl_hours) ? guildCfg.duplicate_ttl_hours : 24;

  if (ttlHours === 0) {
    return {
      isDuplicate: false,
      expired: true,
      ttlHours,
      record: null,
    };
  }

  const existing = findProcessedLink(guildId, platform, productId);
  if (!existing) {
    return {
      isDuplicate: false,
      expired: false,
      ttlHours,
      record: null,
    };
  }

  const now = Date.now();
  if (now >= Number(existing.expires_at)) {
    return {
      isDuplicate: false,
      expired: true,
      ttlHours,
      record: existing,
    };
  }

  return {
    isDuplicate: true,
    expired: false,
    ttlHours,
    remainingMs: Number(existing.expires_at) - now,
    record: existing,
  };
}

function saveProcessedLink(guildId, payload) {
  const guildCfg = getGuildConfig(guildId);
  const ttlHours = Number.isFinite(guildCfg.duplicate_ttl_hours) ? guildCfg.duplicate_ttl_hours : 24;
  return recordProcessedLink(guildId, {
    ...payload,
    ttlHours,
  });
}

module.exports = {
  checkDuplicateStatus,
  saveProcessedLink,
};
