'use strict';

const { ensureGuildConfig } = require('../database/repositories/guildRepo');
const { logger } = require('../utils/logger');

module.exports = {
  name: 'guildCreate',
  once: false,
  execute(guild) {
    ensureGuildConfig(guild.id);
    logger.info('GUILD_JOIN', `Bot dolaczyl do serwera: ${guild.name} (${guild.id})`, {
      guildId: guild.id,
      memberCount: guild.memberCount,
    });
  },
};
