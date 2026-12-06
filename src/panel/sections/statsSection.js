'use strict';

const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
} = require('discord.js');
const { getGuildConfig } = require('../../database/repositories/guildRepo');
const { getStatisticsForGuild } = require('../../services/statisticsService');
const { normalizeHexColor } = require('../../utils/validators');

function renderStatsSection(guildId, sessionId, timeframe = '7d', includeBackButton = true) {
  const cfg = getGuildConfig(guildId);
  const isEn = cfg.language === 'en';
  const stats = getStatisticsForGuild(guildId, timeframe);
  const c = stats.counts;

  const platformsText =
    stats.topPlatforms.length > 0
      ? stats.topPlatforms.map((p) => `• \`${String(p.platform).toUpperCase()}\`: **${p.total}**`).join('\n')
      : isEn
        ? 'No data yet'
        : 'Brak danych';

  const agentsText =
    stats.topAgents.length > 0
      ? stats.topAgents.map((a) => `• **${a.agent_name}**: **${a.total}**`).join('\n')
      : isEn
        ? 'No agent data yet'
        : 'Brak danych o agentach';

  const lastActivity = stats.lastActivityAt
    ? `<t:${Math.floor(stats.lastActivityAt / 1000)}:R>`
    : isEn
      ? 'No activity yet'
      : 'Brak aktywnosci';

  const tfLabelMap = {
    '24h': isEn ? 'Last 24h' : 'Ostatnie 24h',
    '7d': isEn ? 'Last 7 days' : 'Ostatnie 7 dni',
    '30d': isEn ? 'Last 30 days' : 'Ostatnie 30 dni',
    all: isEn ? 'All time' : 'Calosc',
  };

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(cfg.embed_color))
    .setTitle(
      isEn
        ? `Server Statistics (${tfLabelMap[timeframe] || timeframe})`
        : `Statystyki serwera (${tfLabelMap[timeframe] || timeframe})`
    )
    .addFields(
      { name: isEn ? 'Detected Links' : 'Wykryte linki', value: `**${c.links_detected}**`, inline: true },
      { name: isEn ? 'Products Found' : 'Znalezione produkty', value: `**${c.products_found}**`, inline: true },
      { name: isEn ? 'QC Results' : 'Wyniki QC', value: `**${c.qc_results}**`, inline: true },
      { name: isEn ? 'QC Photos' : 'Zdjecia QC', value: `**${c.photos_served}**`, inline: true },
      { name: isEn ? 'API Errors' : 'Bledy API', value: `**${c.api_errors}**`, inline: true },
      { name: isEn ? 'Duplicates Skipped' : 'Pominiete duplikaty', value: `**${c.duplicates_skipped}**`, inline: true },
      { name: isEn ? 'Top Platforms' : 'Top platformy', value: platformsText, inline: true },
      { name: isEn ? 'Top Agents' : 'Top agenci', value: agentsText, inline: true },
      { name: isEn ? 'Last Activity' : 'Ostatnia aktywnosc', value: lastActivity, inline: false }
    );

  const selectMenu = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`pnl_stats_tf:${sessionId}`)
      .setPlaceholder(isEn ? 'Select timeframe...' : 'Wybierz zakres czasu...')
      .addOptions([
        { label: isEn ? 'Last 24 hours' : 'Ostatnie 24h', value: '24h', default: timeframe === '24h' },
        { label: isEn ? 'Last 7 days' : 'Ostatnie 7 dni', value: '7d', default: timeframe === '7d' },
        { label: isEn ? 'Last 30 days' : 'Ostatnie 30 dni', value: '30d', default: timeframe === '30d' },
        { label: isEn ? 'All time' : 'Calosc', value: 'all', default: timeframe === 'all' },
      ])
  );

  const components = [selectMenu];

  if (includeBackButton) {
    components.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`pnl_home:${sessionId}`)
          .setLabel(isEn ? 'Back to Panel' : 'Powrot do panelu')
          .setStyle(ButtonStyle.Secondary)
      )
    );
  }

  return { embeds: [embed], components };
}

module.exports = {
  renderStatsSection,
};
