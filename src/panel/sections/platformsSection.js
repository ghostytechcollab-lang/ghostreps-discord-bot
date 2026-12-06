'use strict';

const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { getGuildConfig } = require('../../database/repositories/guildRepo');
const { getEnabledPlatforms } = require('../../database/repositories/platformRepo');
const { normalizeHexColor } = require('../../utils/validators');

function renderPlatformsSection(guildId, sessionId) {
  const cfg = getGuildConfig(guildId);
  const isEn = cfg.language === 'en';
  const platforms = getEnabledPlatforms(guildId);

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(cfg.embed_color))
    .setTitle(isEn ? 'Section C — Supported Platforms' : 'Sekcja C — Obslugiwane platformy')
    .setDescription(
      isEn
        ? 'Toggle which direct marketplace platforms are enabled on this server.'
        : 'Wlacz lub wylacz obsluge bezposrednich linkow do platform na tym serwerze.'
    )
    .addFields(
      { name: 'Weidian', value: platforms.weidian ? '✅ Enabled' : '⛔ Disabled', inline: true },
      { name: 'Taobao', value: platforms.taobao ? '✅ Enabled' : '⛔ Disabled', inline: true },
      { name: '1688', value: platforms['1688'] ? '✅ Enabled' : '⛔ Disabled', inline: true }
    );

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`pnl_plt_toggle:weidian:${sessionId}`)
      .setLabel(`Weidian (${platforms.weidian ? 'ON' : 'OFF'})`)
      .setStyle(platforms.weidian ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_plt_toggle:taobao:${sessionId}`)
      .setLabel(`Taobao (${platforms.taobao ? 'ON' : 'OFF'})`)
      .setStyle(platforms.taobao ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_plt_toggle:1688:${sessionId}`)
      .setLabel(`1688 (${platforms['1688'] ? 'ON' : 'OFF'})`)
      .setStyle(platforms['1688'] ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_home:${sessionId}`)
      .setLabel(isEn ? 'Back' : 'Powrot')
      .setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [row] };
}

module.exports = {
  renderPlatformsSection,
};
