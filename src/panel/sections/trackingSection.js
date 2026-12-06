'use strict';

const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { getTrackingConfig } = require('../../database/repositories/trackingRepo');
const { normalizeHexColor } = require('../../utils/validators');

function renderTrackingSection(guildId, sessionId) {
  const trk = getTrackingConfig(guildId);
  const isEn = trk.language === 'en';

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(trk.embed_color || '#09090B', '#09090B'))
    .setTitle(isEn ? 'Section G — Parcel Tracking Panel' : 'Sekcja G — Panel Parcel Tracking')
    .setDescription(
      isEn
        ? 'Configure the public Parcel Tracking embed, choose the channel where it should be posted, select result delivery mode (DM vs This Chat), and choose Polish or English language.'
        : 'Skonfiguruj publiczny panel **Parcel Tracking**, wybierz kanał do jego wysłania, ustaw gdzie mają trafiać wyniki (**DM** czy **Na tym czacie**) oraz wybierz język (**Polski** / **Angielski**).'
    )
    .addFields(
      {
        name: isEn ? 'Tracking Status' : 'Status Tracking',
        value: trk.enabled ? '✅ Włączony (ON)' : '⛔ Wyłączony (OFF)',
        inline: true,
      },
      {
        name: isEn ? 'Result Delivery' : 'Wysyłka wyników',
        value: trk.delivery_mode === 'dm' ? '📬 Wiadomość prywatna (DM)' : '💬 Na tym czacie (Chat)',
        inline: true,
      },
      {
        name: isEn ? 'Tracking Language' : 'Język statusów i przycisków',
        value: trk.language === 'en' ? '🇬🇧 English (EN)' : '🇵🇱 Polski (PL)',
        inline: true,
      },
      {
        name: isEn ? 'Target Channel' : 'Kanał panelu publicznego',
        value: trk.panel_channel_id ? `<#${trk.panel_channel_id}>` : isEn ? 'Not selected' : 'Nie wybrano kanału',
        inline: true,
      },
      {
        name: isEn ? 'Brand & Footer' : 'Nagłówek i stopka',
        value: `\`${trk.brand_name} × TRACKING\` • \`${trk.footer_text}\``,
        inline: true,
      },
      {
        name: isEn ? 'Panel Title & Button' : 'Tytuł panelu i przycisk',
        value: `**${trk.panel_title}** • \`${trk.button_label}\``,
        inline: false,
      }
    );

  const channelRow = new ActionRowBuilder().addComponents(
    new ChannelSelectMenuBuilder()
      .setCustomId(`pnl_trk_channel:${sessionId}`)
      .setPlaceholder(
        isEn
          ? 'Select channel where to send the Tracking Panel embed...'
          : 'Wybierz kanał, na który wysłać embed Parcel Tracking...'
      )
      .setChannelTypes([ChannelType.GuildText, ChannelType.GuildAnnouncement])
      .setMinValues(1)
      .setMaxValues(1)
  );

  const toggleRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`pnl_trk_toggle:${sessionId}`)
      .setLabel(trk.enabled ? 'Status: ✅ ON' : 'Status: ⛔ OFF')
      .setStyle(trk.enabled ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_trk_mode:${sessionId}`)
      .setLabel(trk.delivery_mode === 'dm' ? 'Wynik: 📬 Na DM' : 'Wynik: 💬 Na czacie')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`pnl_trk_lang:${sessionId}`)
      .setLabel(trk.language === 'en' ? 'Język: 🇬🇧 English' : 'Język: 🇵🇱 Polski')
      .setStyle(ButtonStyle.Primary)
  );

  const actionRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`pnl_trk_publish:${sessionId}`)
      .setLabel(isEn ? '📤 Send Panel Embed' : '📤 Wyślij panel na kanał')
      .setStyle(ButtonStyle.Success)
      .setDisabled(!trk.panel_channel_id),
    new ButtonBuilder()
      .setCustomId(`pnl_trk_edit_modal:${sessionId}`)
      .setLabel(isEn ? '✏️ Edit Texts & Color' : '✏️ Edytuj teksty i kolor')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_trk_test_modal:${sessionId}`)
      .setLabel(isEn ? '🔍 Test Tracking' : '🔍 Testuj numer')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_home:${sessionId}`)
      .setLabel(isEn ? 'Back' : 'Powrót')
      .setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [channelRow, toggleRow, actionRow] };
}

function buildTrackingCustomizeModal(sessionId, trk) {
  const modal = new ModalBuilder()
    .setCustomId(`pnl_modal_trk_edit:${sessionId}`)
    .setTitle('Wygląd Parcel Tracking');

  const titleInput = new TextInputBuilder()
    .setCustomId('trk_panel_title')
    .setLabel('Tytuł publicznego panelu (np. 🗺️ × TRACKING!)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue(trk.panel_title || '🗺️ × TRACKING!');

  const btnInput = new TextInputBuilder()
    .setCustomId('trk_btn_label')
    .setLabel('Tekst przycisku (np. 📍 Sprawdź paczkę)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue(trk.button_label || '📍 Sprawdź paczkę');

  const brandInput = new TextInputBuilder()
    .setCustomId('trk_brand')
    .setLabel('Nazwa w nagłówku wyniku (np. Repscore.eu)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue(trk.brand_name || 'Repscore.eu');

  const footerInput = new TextInputBuilder()
    .setCustomId('trk_footer')
    .setLabel('Stopka wyniku (np. © Repscore.eu)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue(trk.footer_text || '© Repscore.eu');

  const colorInput = new TextInputBuilder()
    .setCustomId('trk_color')
    .setLabel('Kolor paska HEX (np. #09090B)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setValue(trk.embed_color || '#09090B');

  modal.addComponents(
    new ActionRowBuilder().addComponents(titleInput),
    new ActionRowBuilder().addComponents(btnInput),
    new ActionRowBuilder().addComponents(brandInput),
    new ActionRowBuilder().addComponents(footerInput),
    new ActionRowBuilder().addComponents(colorInput)
  );

  return modal;
}

function buildTrackingTestModal(sessionId) {
  const modal = new ModalBuilder()
    .setCustomId(`pnl_modal_trk_test:${sessionId}`)
    .setTitle('Test REPSAPI Parcel Tracking');

  const numInput = new TextInputBuilder()
    .setCustomId('trk_test_num')
    .setLabel('Wpisz numer przesyłki do przetestowania')
    .setPlaceholder('YT2530998211074512')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMinLength(4)
    .setMaxLength(64);

  modal.addComponents(new ActionRowBuilder().addComponents(numInput));
  return modal;
}

module.exports = {
  renderTrackingSection,
  buildTrackingCustomizeModal,
  buildTrackingTestModal,
};
