'use strict';

const { EmbedBuilder } = require('discord.js');
const { getDb } = require('../database/db');
const { isValidHttpUrl } = require('../utils/validators');
const { logger } = require('../utils/logger');

function ordinalSuffix(n) {
  const num = Math.abs(Number(n) || 0);
  const mod100 = num % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${num}th`;
  switch (num % 10) {
    case 1:
      return `${num}st`;
    case 2:
      return `${num}nd`;
    case 3:
      return `${num}rd`;
    default:
      return `${num}th`;
  }
}

module.exports = {
  name: 'guildMemberAdd',
  once: false,
  async execute(member) {
    try {
      if (!member || !member.guild) return;
      const db = getDb();
      const cfg = db.prepare('SELECT * FROM welcome_configs WHERE guild_id = ?').get(member.guild.id);
      if (!cfg || !cfg.enabled || !cfg.channel_id) return;

      const ch =
        member.guild.channels.cache.get(cfg.channel_id) ||
        (await member.guild.channels.fetch(cfg.channel_id).catch(() => null));
      if (!ch || !ch.isTextBased()) return;

      const ord = ordinalSuffix(member.guild.memberCount || 1);
      const customText = (cfg.welcome_message || 'Welcome to our community!').trim();

      const embed = new EmbedBuilder()
        .setColor('#09090B')
        .setTitle('Repscore.eu × WELCOME')
        .setDescription(
          [
            `Welcome <@${member.id}> (**${member.user.tag}**) to **${member.guild.name}**!`,
            '',
            `You are the **${ord}** member on our server!`,
            '',
            customText,
            '',
            'We hope you enjoy your stay and stick around with us!',
          ].join('\n').slice(0, 4096)
        )
        .setFooter({ text: 'Repscore.eu' })
        .setTimestamp();

      const thumbUrl = cfg.thumbnail_url && isValidHttpUrl(cfg.thumbnail_url)
        ? cfg.thumbnail_url
        : member.user.displayAvatarURL({ size: 256 });
      if (thumbUrl && isValidHttpUrl(thumbUrl)) {
        embed.setThumbnail(thumbUrl);
      }

      await ch.send({ embeds: [embed] });
    } catch (err) {
      logger.warn('WELCOME', 'Failed to send welcome embed', {
        guildId: member?.guild?.id,
        error: err.message,
      });
    }
  },
};
