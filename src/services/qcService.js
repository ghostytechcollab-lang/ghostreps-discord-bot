'use strict';

const { repsApiClient } = require('./repsApi');
const { cacheService } = require('./cacheService');
const { checkDuplicateStatus, saveProcessedLink } = require('./duplicateService');
const {
  trackLinkDetected,
  trackProductFound,
  trackQcResult,
  trackApiError,
  trackDuplicateSkipped,
} = require('./statisticsService');
const { buildQcEmbed } = require('./embedService');
const { createGallerySession, buildOpenGalleryButton } = require('./galleryService');
const { buildQcMessageComponents } = require('../linking/agentConverter');
const { getGuildConfig } = require('../database/repositories/guildRepo');
const { getEnabledPlatforms } = require('../database/repositories/platformRepo');
const { getAllActiveAgentsForGuild } = require('../database/repositories/agentRepo');
const { getOutputChannels } = require('../database/repositories/channelRepo');
const { parseMessageLinks } = require('../linking/urlParser');
const { logger } = require('../utils/logger');

async function resolveQcForItem(guildId, item, context = {}) {
  const { platform, productId, canonicalUrl, agentName, userId, channelId } = item;

  const dupStatus = checkDuplicateStatus(guildId, platform, productId);
  if (dupStatus.isDuplicate && !context.forceRefresh) {
    trackDuplicateSkipped(guildId, platform, agentName);
    const cachedQc = cacheService.getQc(platform, productId);
    return {
      status: 'duplicate',
      item,
      duplicate: dupStatus,
      qcData: cachedQc,
    };
  }

  let qcData = !context.forceRefresh ? cacheService.getQc(platform, productId) : null;
  if (!qcData) {
    const queryUrl = canonicalUrl || item.rawUrl;
    qcData = await repsApiClient.fetchQcByUrl(queryUrl, {
      platform,
      productId,
      canonicalUrl,
      rawUrl: item.rawUrl,
    });
    cacheService.setQc(platform, productId, qcData);
  }

  if (qcData.found) {
    trackProductFound(guildId, platform, agentName);
  }
  trackQcResult(guildId, platform, agentName, qcData.totalPhotos || 0);

  saveProcessedLink(guildId, {
    platform,
    productId,
    canonicalUrl: qcData.canonical || canonicalUrl || item.rawUrl,
    agentName,
    qcFound: qcData.found,
    photosCount: qcData.totalPhotos || 0,
    userId,
    channelId,
  });

  return {
    status: 'ok',
    item,
    qcData,
  };
}

async function processGuildMessage(message) {
  const guildId = message.guildId;
  if (!guildId || !message.guild) return;

  const guildCfg = getGuildConfig(guildId);
  if (!guildCfg.bot_enabled || !guildCfg.auto_detect) {
    return;
  }

  const activeAgents = getAllActiveAgentsForGuild(guildId);
  const parsed = parseMessageLinks(message.content, activeAgents);

  if (parsed.totalUrls === 0) {
    return;
  }

  const enabledPlatforms = getEnabledPlatforms(guildId);
  const allowedItems = [];
  const disabledPlatformItems = [];

  for (const item of parsed.resolvedItems) {
    trackLinkDetected(guildId, item.platform, item.agentName);
    if (enabledPlatforms[item.platform]) {
      allowedItems.push(item);
    } else {
      disabledPlatformItems.push(item);
    }
  }

  logger.info('LINK_DETECT', `Wykryto linki na serwerze ${guildId}`, {
    channelId: message.channel.id,
    userId: message.author.id,
    resolved: allowedItems.length,
    disabledPlatform: disabledPlatformItems.length,
    unresolved: parsed.unresolvedItems.length,
  });

  if (parsed.unresolvedItems.length > 0 && allowedItems.length === 0) {
    const isEn = guildCfg.language === 'en';
    const notes = parsed.unresolvedItems
      .map((u) => `• \`${u.rawUrl.slice(0, 80)}\` — ${u.reason}`)
      .join('\n');
    await message
      .reply({
        content: (isEn ? 'Link analysis notice:\n' : 'Informacja o wykrytych linkach:\n') + notes.slice(0, 1800),
        allowedMentions: { repliedUser: false },
      })
      .catch(() => null);
  }

  if (allowedItems.length === 0) {
    return;
  }

  const outputChannels = getOutputChannels(guildId);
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

  for (const item of allowedItems) {
    try {
      const outcome = await resolveQcForItem(guildId, item, {
        userId: message.author.id,
        channelId: message.channel.id,
      });

      if (outcome.status === 'duplicate') {
        const isEn = guildCfg.language === 'en';
        const remHours = Math.max(1, Math.ceil((outcome.duplicate.remainingMs || 0) / 3600000));
        await message
          .reply({
            content: isEn
              ? `Duplicate link detected (\`${item.platform.toUpperCase()} • ${item.productId}\`). Already checked within the last ${guildCfg.duplicate_ttl_hours}h (~${remHours}h remaining).`
              : `Wykryto duplikat (\`${item.platform.toUpperCase()} • ${item.productId}\`). Link byl juz sprawdzany w ramach ustawionego czasu waznosci (${guildCfg.duplicate_ttl_hours}h, pozostalo ~${remHours}h).`,
            allowedMentions: { repliedUser: false },
          })
          .catch(() => null);
        continue;
      }

      const qcData = outcome.qcData;
      const embed = buildQcEmbed(guildId, qcData, { agentName: item.agentName });
      const gallerySession = createGallerySession({
        guildId,
        userId: message.author.id,
        qcData,
      });

      const galleryBtn =
        guildCfg.auto_send_photos && qcData.allPhotos && qcData.allPhotos.length > 0
          ? buildOpenGalleryButton(gallerySession.galleryId, guildCfg.language === 'en')
          : null;

      const components = buildQcMessageComponents({
        activeAgents,
        qcItem: {
          platform: qcData.platform || item.platform,
          productId: qcData.productId || item.productId,
          canonicalUrl: qcData.canonical || item.canonicalUrl || item.rawUrl,
          rawUrl: item.rawUrl,
        },
        galleryButton: galleryBtn,
      });

      let firstSentMessage = null;
      for (const targetCh of targetChannels) {
        const sent = await targetCh.send({ embeds: [embed], components }).catch((err) => {
          logger.error('DISCORD', 'Blad wysylania wyniku QC na kanal', {
            guildId,
            channelId: targetCh.id,
            error: err.message,
          });
          return null;
        });
        if (!firstSentMessage && sent) {
          firstSentMessage = sent;
        }
        if (
          sent &&
          guildCfg.auto_publish &&
          typeof sent.crosspost === 'function' &&
          targetCh.type === 15
        ) {
          await sent.crosspost().catch(() => null);
        }
      }

      if (firstSentMessage) {
        saveProcessedLink(guildId, {
          platform: item.platform,
          productId: item.productId,
          canonicalUrl: qcData.canonical || item.canonicalUrl || item.rawUrl,
          agentName: item.agentName,
          qcFound: qcData.found,
          photosCount: qcData.totalPhotos || 0,
          userId: message.author.id,
          channelId: message.channel.id,
          outputMessageId: firstSentMessage.id,
        });
      }

      logger.info('QC_RESULT', 'Opublikowano wynik QC', {
        guildId,
        platform: item.platform,
        productId: item.productId,
        found: qcData.found,
        photos: qcData.totalPhotos || 0,
      });
    } catch (err) {
      trackApiError(guildId, item.platform, item.agentName);
      logger.error('REPSAPI', 'Blad przetwarzania zapytania QC', {
        guildId,
        platform: item.platform,
        productId: item.productId,
        error: err.message,
      });

      const isEn = guildCfg.language === 'en';
      await message
        .reply({
          content: isEn
            ? `Could not fetch QC data for \`${item.platform.toUpperCase()} • ${item.productId}\`: ${err.message}`
            : `Nie udalo sie pobrac danych QC dla \`${item.platform.toUpperCase()} • ${item.productId}\`: ${err.message}`,
          allowedMentions: { repliedUser: false },
        })
        .catch(() => null);
    }
  }
}

module.exports = {
  resolveQcForItem,
  processGuildMessage,
};
