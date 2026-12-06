'use strict';

const { getGuildConfig } = require('../database/repositories/guildRepo');
const { getMonitoredChannels, getConverterMonitoredChannels } = require('../database/repositories/channelRepo');
const { queueService } = require('../services/queueService');
const { processGuildMessage } = require('../services/qcService');
const { processLinkConverterMessage } = require('../services/converterService');
const { tryHandlePendingLogoAttachment } = require('../panel/panelManager');
const { logger } = require('../utils/logger');

module.exports = {
  name: 'messageCreate',
  once: false,
  async execute(message, client) {
    if (!message || message.author?.bot) return;
    if (!message.inGuild() || !message.guildId) return;

    // 1. Sprawdz, czy administrator przesyla zdjecie z galerii jako logo agenta lub QC Findera
    const handledLogo = await tryHandlePendingLogoAttachment(message).catch((err) => {
      logger.error('LOGO_UPLOAD', 'Blad podczas przetwarzania zalacznika logo', {
        guildId: message.guildId,
        error: err.message,
      });
      return false;
    });
    if (handledLogo) {
      return;
    }

    const guildId = message.guildId;
    const guildCfg = getGuildConfig(guildId);
    if (!guildCfg.bot_enabled) {
      return;
    }

    const qcMonitored = getMonitoredChannels(guildId);
    const isQcChannel = guildCfg.auto_detect && qcMonitored.some((m) => m.channel_id === message.channel.id);

    const convMonitored = getConverterMonitoredChannels(guildId);
    const isConverterChannel =
      guildCfg.converter_enabled && convMonitored.some((m) => m.channel_id === message.channel.id);

    if (!isQcChannel && !isConverterChannel) {
      return;
    }

    const cd = queueService.checkUserCooldown(guildId, message.author.id);
    if (cd.onCooldown) {
      logger.debug('COOLDOWN', 'Pominieto wiadomosc z powodu cooldownu uzytkownika', {
        guildId,
        userId: message.author.id,
        remainingMs: cd.remainingMs,
      });
      return;
    }

    queueService.touchUserCooldown(guildId, message.author.id);

    if (isConverterChannel) {
      queueService
        .enqueue(() => processLinkConverterMessage(message, client), `conv:${guildId}:${message.id}`)
        .catch((err) => {
          logger.error('QUEUE', 'Nieobslugiwany blad zadania Link Convertera', {
            guildId,
            messageId: message.id,
            error: err.message,
          });
        });
    }

    if (isQcChannel) {
      queueService
        .enqueue(() => processGuildMessage(message, client), `qc:${guildId}:${message.id}`)
        .catch((err) => {
          logger.error('QUEUE', 'Nieobslugiwany blad zadania QC', {
            guildId,
            messageId: message.id,
            error: err.message,
          });
        });
    }
  },
};
