'use strict';

const { repsApiClient } = require('./repsApi');
const { cacheService } = require('./cacheService');
const { trackLinkDetected, trackApiError } = require('./statisticsService');
const {
  buildLinkConverterEmbed,
  buildLinkConverterComponents,
} = require('../linking/agentConverter');
const { getGuildConfig } = require('../database/repositories/guildRepo');
const { getAllActiveAgentsForGuild, getQcFinderConfig } = require('../database/repositories/agentRepo');
const { getConverterOutputChannels } = require('../database/repositories/channelRepo');
const { extractUrlsFromText } = require('../linking/urlParser');
const { isValidHttpUrl } = require('../utils/validators');
const { logger } = require('../utils/logger');

async function resolveConvertedUrl(rawUrl) {
  const cached = cacheService.getConvert(rawUrl);
  if (cached) {
    return { ...cached, rawUrl };
  }
  const converted = await repsApiClient.convertUrl(rawUrl);
  cacheService.setConvert(rawUrl, converted);
  if (converted.canonical) {
    cacheService.setConvert(converted.canonical, converted);
  }
  return { ...converted, rawUrl };
}

async function processLinkConverterMessage(message) {
  const guildId = message.guildId;
  if (!guildId || !message.guild) return;

  const guildCfg = getGuildConfig(guildId);
  if (!guildCfg.bot_enabled || !guildCfg.converter_enabled) {
    return;
  }

  const urls = extractUrlsFromText(message.content).filter((u) => isValidHttpUrl(u));
  if (urls.length === 0) {
    return;
  }

  const activeAgents = getAllActiveAgentsForGuild(guildId);
  const qcFinderCfg = getQcFinderConfig(guildId);
  const outputChannels = getConverterOutputChannels(guildId);
  const targetChannels = [];

  if (outputChannels.length > 0) {
    for (const out of outputChannels) {
      const ch =
        message.guild.channels.cache.get(out.channel_id) ||
        (await message.guild.channels.fetch(out.channel_id).catch(() => null));
      if (ch && ch.isTextBased()) {
        targetChannels.push(ch);
      }
    }
  } else if (message.channel && message.channel.isTextBased()) {
    targetChannels.push(message.channel);
  }

  if (targetChannels.length === 0) return;

  const processedCanonicals = new Set();

  for (const rawUrl of urls.slice(0, 3)) {
    try {
      const converted = await resolveConvertedUrl(rawUrl);
      if (!converted || (!converted.canonical && Object.keys(converted.agents || {}).length === 0)) {
        continue;
      }

      const dedupeKey = converted.canonical || `${converted.platform}:${converted.id}` || rawUrl;
      if (processedCanonicals.has(dedupeKey)) {
        continue;
      }
      processedCanonicals.add(dedupeKey);

      trackLinkDetected(guildId, converted.platform || 'unknown', 'LinkConverter');

      const embed = buildLinkConverterEmbed(guildCfg, converted);
      const components = buildLinkConverterComponents({
        activeAgents,
        convertResult: converted,
        qcFinderCfg,
      });

      for (const targetCh of targetChannels) {
        await targetCh.send({ embeds: [embed], components }).catch((err) => {
          logger.error('CONVERTER', 'Blad wysylania embedu Link Convertera', {
            guildId,
            channelId: targetCh.id,
            error: err.message,
          });
        });
      }

      logger.info('CONVERTER', 'Wyslano skonwertowane linki agentow', {
        guildId,
        platform: converted.platform,
        productId: converted.id,
        agentsCount: Object.keys(converted.agents || {}).length,
      });
    } catch (err) {
      trackApiError(guildId, 'unknown', 'LinkConverter');
      logger.warn('CONVERTER', 'Nie udalo sie skonwertowac linku przez REPSAPI /v1/convert', {
        guildId,
        error: err.message,
      });
    }
  }
}

module.exports = {
  resolveConvertedUrl,
  processLinkConverterMessage,
};
