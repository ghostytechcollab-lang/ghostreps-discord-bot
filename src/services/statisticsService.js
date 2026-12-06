'use strict';

const { recordMetric, getGuildStats } = require('../database/repositories/statsRepo');

function trackLinkDetected(guildId, platform, agentName = null) {
  recordMetric(guildId, 'links_detected', { platform, agentName, value: 1 });
}

function trackProductFound(guildId, platform, agentName = null) {
  recordMetric(guildId, 'products_found', { platform, agentName, value: 1 });
}

function trackQcResult(guildId, platform, agentName, photosCount) {
  recordMetric(guildId, 'qc_results', { platform, agentName, value: 1 });
  if (photosCount > 0) {
    recordMetric(guildId, 'photos_served', { platform, agentName, value: photosCount });
  }
}

function trackApiError(guildId, platform = null, agentName = null) {
  recordMetric(guildId, 'api_errors', { platform, agentName, value: 1 });
}

function trackDuplicateSkipped(guildId, platform, agentName = null) {
  recordMetric(guildId, 'duplicates_skipped', { platform, agentName, value: 1 });
}

function getStatisticsForGuild(guildId, timeframe = '7d') {
  return getGuildStats(guildId, timeframe);
}

module.exports = {
  trackLinkDetected,
  trackProductFound,
  trackQcResult,
  trackApiError,
  trackDuplicateSkipped,
  getStatisticsForGuild,
};
