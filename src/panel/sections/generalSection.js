'use strict';

const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { getGuildConfig } = require('../../database/repositories/guildRepo');
const { normalizeHexColor } = require('../../utils/validators');

function renderGeneralSection(guildId, sessionId, confirmReset = false) {
  const cfg = getGuildConfig(guildId);
  const isEn = cfg.language === 'en';

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(cfg.embed_color))
    .setTitle(isEn ? 'Section A — General Settings' : 'Sekcja A — Ustawienia ogolne')
    .setDescription(
      isEn
        ? 'Manage global bot state on this server, automatic link detection, QC gallery buttons, language, duplicate TTL, and reset.'
        : 'Zarzadzaj stanem bota na tym serwerze, auto-wykrywaniem linkow, przyciskiem galerii QC, jezykiem, czasem duplikatow oraz resetem.'
    )
    .addFields(
      { name: isEn ? 'Bot Status' : 'Stan bota', value: cfg.bot_enabled ? '✅ ON' : '⛔ OFF', inline: true },
      { name: isEn ? 'Auto-detect Links' : 'Auto-wykrywanie', value: cfg.auto_detect ? '✅ ON' : '⛔ OFF', inline: true },
      { name: isEn ? 'QC Gallery Button' : 'Przycisk galerii', value: cfg.auto_send_photos ? '✅ ON' : '⛔ OFF', inline: true },
      { name: isEn ? 'Language' : 'Jezyk', value: `\`${cfg.language.toUpperCase()}\``, inline: true },
      { name: isEn ? 'Duplicate TTL' : 'Waznosc duplikatu', value: `\`${cfg.duplicate_ttl_hours}h\``, inline: true }
    );

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`pnl_gen_bot:${sessionId}`)
      .setLabel(cfg.bot_enabled ? (isEn ? 'Disable Bot' : 'Wylacz bota') : (isEn ? 'Enable Bot' : 'Wlacz bota'))
      .setStyle(cfg.bot_enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`pnl_gen_detect:${sessionId}`)
      .setLabel(isEn ? 'Toggle Auto-Detect' : 'Auto-wykrywanie')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_gen_photos:${sessionId}`)
      .setLabel(isEn ? 'Toggle Gallery' : 'Galeria QC')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_gen_ttl_modal:${sessionId}`)
      .setLabel(isEn ? 'Set Dup TTL' : 'Czas duplikatu')
      .setStyle(ButtonStyle.Primary)
  );

  const langMenu = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`pnl_gen_lang:${sessionId}`)
      .setPlaceholder(isEn ? 'Select server language...' : 'Wybierz jezyk serwera...')
      .addOptions([
        { label: 'Polski (PL)', value: 'pl', default: cfg.language === 'pl' },
        { label: 'English (EN)', value: 'en', default: cfg.language === 'en' },
      ])
  );

  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`pnl_home:${sessionId}`)
      .setLabel(isEn ? 'Back to Panel' : 'Powrot do panelu')
      .setStyle(ButtonStyle.Secondary),
    confirmReset
      ? new ButtonBuilder()
          .setCustomId(`pnl_gen_reset_confirm:${sessionId}`)
          .setLabel(isEn ? 'CONFIRM SERVER RESET' : 'POTWIERDZ RESET SERWERA')
          .setStyle(ButtonStyle.Danger)
      : new ButtonBuilder()
          .setCustomId(`pnl_gen_reset_ask:${sessionId}`)
          .setLabel(isEn ? 'Reset Settings' : 'Resetuj ustawienia')
          .setStyle(ButtonStyle.Danger)
  );

  return { embeds: [embed], components: [row1, langMenu, row3] };
}

function buildTtlModal(sessionId, currentTtlHours) {
  const modal = new ModalBuilder()
    .setCustomId(`pnl_modal_ttl:${sessionId}`)
    .setTitle('Czas waznosci duplikatu (w godzinach)');

  const input = new TextInputBuilder()
    .setCustomId('ttl_hours')
    .setLabel('Liczba godzin (0 = zawsze sprawdzaj, max 8760)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue(String(currentTtlHours ?? 24));

  modal.addComponents(new ActionRowBuilder().addComponents(input));
  return modal;
}

module.exports = {
  renderGeneralSection,
  buildTtlModal,
};
