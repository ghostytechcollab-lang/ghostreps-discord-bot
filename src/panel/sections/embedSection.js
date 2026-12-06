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

function renderEmbedSection(guildId, sessionId) {
  const cfg = getGuildConfig(guildId);
  const isEn = cfg.language === 'en';

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(cfg.embed_color))
    .setTitle(isEn ? 'Section E — Embed Appearance' : 'Sekcja E — Wyglad embedow QC')
    .setDescription(
      isEn
        ? 'Customize colors, author, title, footer, icon/thumbnail URLs, toggleable fields, and preview the embed.'
        : 'Dostosuj kolor, autora, tytul, stopke, ikone/miniature, widocznosc pol oraz sprawdz podglad embedu.'
    )
    .addFields(
      { name: isEn ? 'Color' : 'Kolor', value: `\`${cfg.embed_color}\``, inline: true },
      { name: isEn ? 'Author' : 'Autor', value: `\`${cfg.embed_author || '-'}\``, inline: true },
      { name: isEn ? 'Footer' : 'Stopka', value: `\`${cfg.embed_footer || '-'}\``, inline: true },
      { name: isEn ? 'Title Template' : 'Szablon tytulu', value: `\`${cfg.embed_title}\``, inline: false },
      {
        name: isEn ? 'Fields' : 'Pola',
        value: [
          `Provider: ${cfg.show_provider ? '✅' : '⛔'}`,
          `Photos: ${cfg.show_photos_count ? '✅' : '⛔'}`,
          `Batches: ${cfg.show_batches ? '✅' : '⛔'}`,
          `SKU: ${cfg.show_sku ? '✅' : '⛔'}`,
          `Preview: ${cfg.show_preview ? '✅' : '⛔'}`,
        ].join(' • '),
        inline: false,
      }
    );

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`pnl_emb_style_modal:${sessionId}`)
      .setLabel(isEn ? 'Edit Color / Title' : 'Kolor i tytul')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`pnl_emb_meta_modal:${sessionId}`)
      .setLabel(isEn ? 'Author / Footer / URLs' : 'Autor / Stopka / URL')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`pnl_emb_preview:${sessionId}`)
      .setLabel(isEn ? 'Preview Embed' : 'Podglad Embed')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`pnl_home:${sessionId}`)
      .setLabel(isEn ? 'Back' : 'Powrot')
      .setStyle(ButtonStyle.Secondary)
  );

  const fieldMenu = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`pnl_emb_toggle_field:${sessionId}`)
      .setPlaceholder(isEn ? 'Toggle embed field visibility...' : 'Przelacz widocznosc pola w embedzie...')
      .addOptions([
        { label: `Provider (${cfg.show_provider ? 'ON' : 'OFF'})`, value: 'show_provider' },
        { label: `Photos Count (${cfg.show_photos_count ? 'ON' : 'OFF'})`, value: 'show_photos_count' },
        { label: `Batches (${cfg.show_batches ? 'ON' : 'OFF'})`, value: 'show_batches' },
        { label: `SKU Variants (${cfg.show_sku ? 'ON' : 'OFF'})`, value: 'show_sku' },
        { label: `Preview Image (${cfg.show_preview ? 'ON' : 'OFF'})`, value: 'show_preview' },
      ])
  );

  return { embeds: [embed], components: [row1, fieldMenu] };
}

function buildEmbedStyleModal(sessionId, cfg) {
  const modal = new ModalBuilder()
    .setCustomId(`pnl_modal_emb_style:${sessionId}`)
    .setTitle('Kolor i tytul embedu QC');

  const colorInput = new TextInputBuilder()
    .setCustomId('embed_color')
    .setLabel('Kolor HEX (np. #2563EB)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue(cfg.embed_color || '#2563EB');

  const titleInput = new TextInputBuilder()
    .setCustomId('embed_title')
    .setLabel('Tytul ({{platform}}, {{product_id}}, {{provider}})')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue(cfg.embed_title || 'Repscore QC — {{platform}} ({{product_id}})');

  modal.addComponents(
    new ActionRowBuilder().addComponents(colorInput),
    new ActionRowBuilder().addComponents(titleInput)
  );
  return modal;
}

function buildEmbedMetaModal(sessionId, cfg) {
  const modal = new ModalBuilder()
    .setCustomId(`pnl_modal_emb_meta:${sessionId}`)
    .setTitle('Autor, stopka oraz URL ikony / miniatury');

  const authorInput = new TextInputBuilder()
    .setCustomId('embed_author')
    .setLabel('Autor embedu')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setValue(cfg.embed_author || '');

  const footerInput = new TextInputBuilder()
    .setCustomId('embed_footer')
    .setLabel('Stopka embedu')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setValue(cfg.embed_footer || '');

  const iconInput = new TextInputBuilder()
    .setCustomId('embed_icon_url')
    .setLabel('URL ikony (https://... lub puste)')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setValue(cfg.embed_icon_url || '');

  const thumbInput = new TextInputBuilder()
    .setCustomId('embed_thumbnail_url')
    .setLabel('URL miniatury (https://... lub puste)')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setValue(cfg.embed_thumbnail_url || '');

  modal.addComponents(
    new ActionRowBuilder().addComponents(authorInput),
    new ActionRowBuilder().addComponents(footerInput),
    new ActionRowBuilder().addComponents(iconInput),
    new ActionRowBuilder().addComponents(thumbInput)
  );
  return modal;
}

module.exports = {
  renderEmbedSection,
  buildEmbedStyleModal,
  buildEmbedMetaModal,
};
