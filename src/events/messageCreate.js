'use strict';

const { getGuildConfig } = require('../database/repositories/guildRepo');
const { getMonitoredChannels } = require('../database/repositories/channelRepo');
const { queueService } = require('../services/queueService');
const { processGuildMessage } = require('../services/qcService');
const { logger } = require('../utils/logger');

module.exports = {
  name: 'messageCreate',
  once: false,
  async execute(message, client) {
    if (!message || message.author?.bot) return;
    if (!message.inGuild() || !message.guildId) return;

    const guildId = message.guildId;
    const guildCfg = getGuildConfig(guildId);
    if (!guildCfg.bot_enabled || !guildCfg.auto_detect) {
      return;
    }

    const monitored = getMonitoredChannels(guildId);
    const isMonitored = monitored.some((m) => m.channel_id === message.channel.id);
    if (!isMonitored) {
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

    queueService
      .enqueue(() => processGuildMessage(message, client), `msg:${guildId}:${message.id}`)
      .catch((err) => {
        logger.error('QUEUE', 'Nieobslugiwany blad zadania wiadomosci', {
          guildId,
          messageId: message.id,
          error: err.message,
        });
      });
  },
};
