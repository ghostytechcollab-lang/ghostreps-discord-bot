'use strict';

const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
} = require('discord.js');
const { getGuildConfig } = require('../../database/repositories/guildRepo');
const { getMonitoredChannels, getOutputChannels } = require('../../database/repositories/channelRepo');
const {
  getMissingChannelPermissions,
  REQUIRED_MONITOR_CHANNEL_PERMS,
  REQUIRED_OUTPUT_CHANNEL_PERMS,
} = require('../../utils/permissions');
const { normalizeHexColor } = require('../../utils/validators');

function renderChannelsSection(guildId, sessionId, guild, botUserId) {
  const cfg = getGuildConfig(guildId);
  const isEn = cfg.language === 'en';
  const monitored = getMonitoredChannels(guildId);
  const outputs = getOutputChannels(guildId);

  const monitoredText =
    monitored.length > 0
      ? monitored
          .map((m) => {
            const ch = guild ? guild.channels.cache.get(m.channel_id) : null;
            const missing = ch ? getMissingChannelPermissions(ch, botUserId, REQUIRED_MONITOR_CHANNEL_PERMS) : [];
            const warn = missing.length > 0 ? ' ⚠️' : ' ✅';
            return `<#${m.channel_id}>${warn}`;
          })
          .join(', ')
      : isEn
        ? 'None selected (bot will not monitor messages)'
        : 'Brak wybranych kanalow (bot nie nasluchuje zadnego kanalu)';

  const outputsText =
    outputs.length > 0
      ? outputs
          .map((o) => {
            const ch = guild ? guild.channels.cache.get(o.channel_id) : null;
            const missing = ch ? getMissingChannelPermissions(ch, botUserId, REQUIRED_OUTPUT_CHANNEL_PERMS) : [];
            const warn = missing.length > 0 ? ' ⚠️' : ' ✅';
            return `<#${o.channel_id}>${warn}`;
          })
          .join(', ')
      : isEn
        ? 'Same channel as detected message'
        : 'Ten sam kanal, na ktorym wykryto link';

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(cfg.embed_color))
    .setTitle(isEn ? 'Section B — Channels & Permissions' : 'Sekcja B — Kanaly i uprawnienia')
    .setDescription(
      isEn
        ? 'Choose monitored channels (where links are detected) and output channels (where QC embeds are posted). Selecting a menu replaces the list for that role; use Clear to reset.'
        : 'Wybierz kanaly nasluchujace (gdzie bot wykrywa linki) oraz wynikowe (gdzie trafiaja wyniki QC). Wybor w menu aktualizuje liste; przycisk Czysc usuwa liste.'
    )
    .addFields(
      { name: isEn ? 'Monitored Channels' : 'Kanaly nasluchujace', value: monitoredText.slice(0, 1024), inline: false },
      { name: isEn ? 'Output Channels' : 'Kanaly wynikowe', value: outputsText.slice(0, 1024), inline: false }
    );

  const monitorMenu = new ActionRowBuilder().addComponents(
    new ChannelSelectMenuBuilder()
      .setCustomId(`pnl_ch_monitor:${sessionId}`)
      .setPlaceholder(isEn ? 'Select monitored text channels...' : 'Wybierz kanaly nasluchujace...')
      .setChannelTypes([ChannelType.GuildText, ChannelType.GuildAnnouncement])
      .setMinValues(0)
      .setMaxValues(10)
  );

  const outputMenu = new ActionRowBuilder().addComponents(
    new ChannelSelectMenuBuilder()
      .setCustomId(`pnl_ch_output:${sessionId}`)
      .setPlaceholder(isEn ? 'Select output text channels...' : 'Wybierz kanaly wynikowe...')
      .setChannelTypes([ChannelType.GuildText, ChannelType.GuildAnnouncement])
      .setMinValues(0)
      .setMaxValues(10)
  );

  const btnRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`pnl_ch_check:${sessionId}`)
      .setLabel(isEn ? 'Check Permissions' : 'Sprawdz uprawnienia')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`pnl_ch_clear_mon:${sessionId}`)
      .setLabel(isEn ? 'Clear Monitored' : 'Czysc nasluchujace')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_ch_clear_out:${sessionId}`)
      .setLabel(isEn ? 'Clear Output' : 'Czysc wynikowe')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_home:${sessionId}`)
      .setLabel(isEn ? 'Back' : 'Powrot')
      .setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [monitorMenu, outputMenu, btnRow] };
}

module.exports = {
  renderChannelsSection,
};
