'use strict';

const { ActivityType } = require('discord.js');
const { logger } = require('../utils/logger');
const { ensureGuildConfig } = require('../database/repositories/guildRepo');

module.exports = {
  name: 'ready',
  once: true,
  execute(client) {
    logger.info('BOT', `Zalogowano jako ${client.user.tag} (${client.user.id})`, {
      guilds: client.guilds.cache.size,
    });

    client.user.setActivity('/panel • Repscore.eu', { type: ActivityType.Watching });

    for (const [, guild] of client.guilds.cache) {
      ensureGuildConfig(guild.id);
    }
  },
};
