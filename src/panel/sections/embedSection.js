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
const { getQcFinderConfig } = require('../../database/repositories/agentRepo');
const { normalizeHexColor } = require('../../utils/validators');

function renderEmbedSection(guildId, sessionId) {
  const cfg = getGuildConfig(guildId);
  const qcFinderCfg = getQcFinderConfig(guildId);
  const isEn = cfg.language === 'en';

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(cfg.converter_color || cfg.embed_color))
    .setTitle(isEn ? 'Section E — Embeds & QC Finder Logo' : 'Sekcja E — Wyglad Embedow i Logo QC Finder')
    .setDescription(
      isEn
        ? 'Customize Link Converter & QC embeds, and click "Add QC Finder Logo" to pick a photo from your gallery, URL, or emoji.'
        : 'Dostosuj wyglad embedu Link Convertera i QC oraz kliknij **Dodaj logo QC Finder**, aby wybrac zdjecie ze swojej galerii, URL lub emoji.'
    )
    .addFields(
      {
        name: '🔄 Link Converter Header',
        value: `\`${cfg.converter_brand_name || 'Repscore.eu · Link Converter'}\``,
        inline: true,
      },
      {
        name: '🔄 Link Converter Color',
        value: `\`${cfg.converter_color || '#09090B'}\``,
        inline: true,
      },
      {
        name: '🔍 Przycisk Sprawdź QC',
        value: `${qcFinderCfg.logo_emoji || '🔍'} **${qcFinderCfg.button_label || 'Sprawdź QC'}** -> \`${qcFinderCfg.target_base_url}\``,
        inline: false,
      },
      {
        name: '📸 QC Embed Color / Title',
        value: `\`${cfg.embed_color}\` • \`${cfg.embed_title}\``,
        inline: false,
      },
      {
        name: isEn ? 'QC Embed Fields' : 'Pola w embedzie QC',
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
      .setCustomId(`pnl_emb_conv_modal:${sessionId}`)
      .setLabel('🔄 Edytuj Link Converter')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`pnl_emb_qc_logo:${sessionId}`)
      .setLabel('🖼️ Dodaj logo QC Finder')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`pnl_emb_style_modal:${sessionId}`)
      .setLabel(isEn ? 'QC Color / Title' : 'Kolor i tytul QC')
      .setStyle(ButtonStyle.Secondary)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`pnl_emb_meta_modal:${sessionId}`)
      .setLabel(isEn ? 'Author / Footer / URLs' : 'Autor / Stopka / URL')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_emb_preview:${sessionId}`)
      .setLabel(isEn ? 'Preview Embed' : 'Podglad Embed')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_home:${sessionId}`)
      .setLabel(isEn ? 'Back' : 'Powrot')
      .setStyle(ButtonStyle.Secondary)
  );

  const fieldMenu = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`pnl_emb_toggle_field:${sessionId}`)
      .setPlaceholder(isEn ? 'Toggle QC embed field visibility...' : 'Przelacz widocznosc pola w embedzie QC...')
      .addOptions([
        { label: `Provider (${cfg.show_provider ? 'ON' : 'OFF'})`, value: 'show_provider' },
        { label: `Photos Count (${cfg.show_photos_count ? 'ON' : 'OFF'})`, value: 'show_photos_count' },
        { label: `Batches (${cfg.show_batches ? 'ON' : 'OFF'})`, value: 'show_batches' },
        { label: `SKU Variants (${cfg.show_sku ? 'ON' : 'OFF'})`, value: 'show_sku' },
        { label: `Preview Image (${cfg.show_preview ? 'ON' : 'OFF'})`, value: 'show_preview' },
      ])
  );

  return { embeds: [embed], components: [row1, row2, fieldMenu] };
}

function buildConverterEmbedModal(sessionId, cfg, qcFinderCfg) {
  const modal = new ModalBuilder()
    .setCustomId(`pnl_modal_conv_emb:${sessionId}`)
    .setTitle('Wyglad Link Convertera i Sprawdź QC');

  const brandInput = new TextInputBuilder()
    .setCustomId('conv_brand')
    .setLabel('Naglowek embedu (np. Repscore.eu · Link Converter)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue(cfg.converter_brand_name || 'Repscore.eu · Link Converter');

  const descInput = new TextInputBuilder()
    .setCustomId('conv_desc')
    .setLabel('Opis embedu')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue(cfg.converter_description || 'Otwórz produkt u wybranego agenta lub sprawdź jego zdjęcia QC.');

  const footerInput = new TextInputBuilder()
    .setCustomId('conv_footer')
    .setLabel('Stopka embedu')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue(cfg.converter_footer || 'Repscore.eu · Linki zakupowe');

  const colorInput = new TextInputBuilder()
    .setCustomId('conv_color')
    .setLabel('Kolor paska HEX (np. #16A34A)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue(cfg.converter_color || '#09090B');

  const qcLabelInput = new TextInputBuilder()
    .setCustomId('qc_btn_label')
    .setLabel('Tekst przycisku QC (np. Sprawdź QC)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue((qcFinderCfg && qcFinderCfg.button_label) || 'Sprawdź QC');

  modal.addComponents(
    new ActionRowBuilder().addComponents(brandInput),
    new ActionRowBuilder().addComponents(descInput),
    new ActionRowBuilder().addComponents(footerInput),
    new ActionRowBuilder().addComponents(colorInput),
    new ActionRowBuilder().addComponents(qcLabelInput)
  );

  return modal;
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
    .setValue(cfg.embed_title || 'Product {{product_id}}');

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
  buildConverterEmbedModal,
  buildEmbedStyleModal,
  buildEmbedMetaModal,
};
