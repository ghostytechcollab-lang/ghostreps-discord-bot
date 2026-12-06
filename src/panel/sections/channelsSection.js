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
const {
  getMonitoredChannels,
  getOutputChannels,
  getConverterMonitoredChannels,
  getConverterOutputChannels,
} = require('../../database/repositories/channelRepo');
const {
  getMissingChannelPermissions,
  REQUIRED_MONITOR_CHANNEL_PERMS,
  REQUIRED_OUTPUT_CHANNEL_PERMS,
} = require('../../utils/permissions');
const { normalizeHexColor } = require('../../utils/validators');

function formatChannelList(rows, guild, botUserId, perms, emptyText) {
  if (!rows || rows.length === 0) return emptyText;
  return rows
    .map((m) => {
      const ch = guild ? guild.channels.cache.get(m.channel_id) : null;
      const missing = ch ? getMissingChannelPermissions(ch, botUserId, perms) : [];
      const warn = missing.length > 0 ? ' ⚠️' : ' ✅';
      return `<#${m.channel_id}>${warn}`;
    })
    .join(', ');
}

function renderChannelsSection(guildId, sessionId, guild, botUserId, mode = 'converter') {
  const cfg = getGuildConfig(guildId);
  const isEn = cfg.language === 'en';
  const isConverter = mode === 'converter';

  const qcMon = getMonitoredChannels(guildId);
  const qcOut = getOutputChannels(guildId);
  const convMon = getConverterMonitoredChannels(guildId);
  const convOut = getConverterOutputChannels(guildId);

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(cfg.embed_color))
    .setTitle(
      isEn
        ? `Section B — Channels (${isConverter ? 'Link Converter' : 'QC Finder'})`
        : `Sekcja B — Kanaly (${isConverter ? 'Link Converter' : 'QC Finder'})`
    )
    .setDescription(
      isEn
        ? 'Configure where the bot listens for links and where it sends embeds. Switch mode below between Link Converter and QC Finder.'
        : 'Ustaw, na ktorych kanalach bot ma nasluchiwac linkow oraz gdzie ma wysylac embedy. Przelacz tryb ponizej miedzy Link Converterem a QC Finderem.'
    )
    .addFields(
      {
        name: '🔄 Link Converter — Nasluch',
        value: formatChannelList(
          convMon,
          guild,
          botUserId,
          REQUIRED_MONITOR_CHANNEL_PERMS,
          isEn ? 'None' : 'Brak wybranych'
        ).slice(0, 1024),
        inline: true,
      },
      {
        name: '🔄 Link Converter — Wyniki',
        value: formatChannelList(
          convOut,
          guild,
          botUserId,
          REQUIRED_OUTPUT_CHANNEL_PERMS,
          isEn ? 'Same channel' : 'Ten sam kanal'
        ).slice(0, 1024),
        inline: true,
      },
      { name: '\u200B', value: '\u200B', inline: false },
      {
        name: '📸 QC Finder — Nasluch',
        value: formatChannelList(
          qcMon,
          guild,
          botUserId,
          REQUIRED_MONITOR_CHANNEL_PERMS,
          isEn ? 'None' : 'Brak wybranych'
        ).slice(0, 1024),
        inline: true,
      },
      {
        name: '📸 QC Finder — Wyniki',
        value: formatChannelList(
          qcOut,
          guild,
          botUserId,
          REQUIRED_OUTPUT_CHANNEL_PERMS,
          isEn ? 'Same channel' : 'Ten sam kanal'
        ).slice(0, 1024),
        inline: true,
      }
    );

  const monitorMenu = new ActionRowBuilder().addComponents(
    new ChannelSelectMenuBuilder()
      .setCustomId(isConverter ? `pnl_ch_conv_mon:${sessionId}` : `pnl_ch_monitor:${sessionId}`)
      .setPlaceholder(
        isConverter
          ? 'Link Converter: Wybierz kanaly nasluchujace...'
          : 'QC Finder: Wybierz kanaly nasluchujace...'
      )
      .setChannelTypes([ChannelType.GuildText, ChannelType.GuildAnnouncement])
      .setMinValues(0)
      .setMaxValues(10)
  );

  const outputMenu = new ActionRowBuilder().addComponents(
    new ChannelSelectMenuBuilder()
      .setCustomId(isConverter ? `pnl_ch_conv_out:${sessionId}` : `pnl_ch_output:${sessionId}`)
      .setPlaceholder(
        isConverter
          ? 'Link Converter: Wybierz kanaly wynikowe...'
          : 'QC Finder: Wybierz kanaly wynikowe...'
      )
      .setChannelTypes([ChannelType.GuildText, ChannelType.GuildAnnouncement])
      .setMinValues(0)
      .setMaxValues(10)
  );

  const modeRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`pnl_ch_mode:converter:${sessionId}`)
      .setLabel('🔄 Kanaly Link Converter')
      .setStyle(isConverter ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_ch_mode:qc:${sessionId}`)
      .setLabel('📸 Kanaly QC Finder')
      .setStyle(!isConverter ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_ch_check:${sessionId}`)
      .setLabel(isEn ? 'Check Permissions' : 'Sprawdz uprawnienia')
      .setStyle(ButtonStyle.Primary)
  );

  const btnRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(isConverter ? `pnl_ch_clear_conv_mon:${sessionId}` : `pnl_ch_clear_mon:${sessionId}`)
      .setLabel(isEn ? 'Clear Monitored' : 'Czysc nasluch')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(isConverter ? `pnl_ch_clear_conv_out:${sessionId}` : `pnl_ch_clear_out:${sessionId}`)
      .setLabel(isEn ? 'Clear Output' : 'Czysc wyniki')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_home:${sessionId}`)
      .setLabel(isEn ? 'Back' : 'Powrot')
      .setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [monitorMenu, outputMenu, modeRow, btnRow] };
}

module.exports = {
  renderChannelsSection,
};
