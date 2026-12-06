'use strict';

const { logger } = require('../utils/logger');

module.exports = {
  name: 'guildDelete',
  once: false,
  execute(guild) {
    logger.info('GUILD_LEAVE', `Bot opuscil serwer: ${guild.name || 'Unknown'} (${guild.id})`, {
      guildId: guild.id,
    });
  },
};
