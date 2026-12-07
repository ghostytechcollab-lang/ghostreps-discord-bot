'use strict';

const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const { repsApiClient, normalizeTrackingNumber } = require('./repsApi');
const { cacheService } = require('./cacheService');
const { getTrackingConfig } = require('../database/repositories/trackingRepo');
const { getGuildConfig } = require('../database/repositories/guildRepo');
const { trackLinkDetected, trackApiError } = require('./statisticsService');
const { normalizeHexColor, isValidHttpUrl } = require('../utils/validators');
const { logger } = require('../utils/logger');


const { getDb } = require('../database/db');

const activeTrackingRequests = new Map();

function recordTrackingHistory(guildId, userId, trackingData) {
  try {
    if (!guildId || !trackingData) return;
    const db = getDb();
    const num = String(trackingData.trackingNumber || '').trim();
    if (!num) return;
    const found = trackingData.found ? 1 : 0;
    const stage = (trackingData.summary && trackingData.summary.stage) || null;
    const statusText =
      (trackingData.summary && (trackingData.summary.statusEn || trackingData.summary.status)) || null;
    db.prepare(`
      INSERT INTO tracking_history (guild_id, user_id, tracking_number, found, stage, status_text, checked_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(guildId, String(userId || 'unknown'), num, found, stage, statusText, Date.now());
  } catch (err) {
    logger.warn('TRACKING', 'Failed to persist tracking_history record', { error: err.message });
  }
}

function acquireTrackingLock(userId, rawNum) {
  const clean = normalizeTrackingNumber(rawNum) || 'UNKNOWN';
  const key = `${userId || 'anon'}:${clean}`;
  const now = Date.now();
  const existing = activeTrackingRequests.get(key);
  if (existing && now - existing < 4000) {
    return false;
  }
  activeTrackingRequests.set(key, now);
  setTimeout(() => {
    const ts = activeTrackingRequests.get(key);
    if (ts && Date.now() - ts >= 3900) {
      activeTrackingRequests.delete(key);
    }
  }, 4100).unref?.();
  return true;
}

const STAGE_LABELS = {
  pl: {
    info_received: 'Utworzono etykietę / dane przesyłki',
    received: 'Przyjęto w magazynie spedytora',
    export_customs: 'Odprawa celna eksportowa',
    flight_departed: 'Wylot samolotu z przesyłką',
    flight_arrived: 'Przylot do kraju docelowego',
    import_customs: 'Odprawa celna importowa',
    in_transit: 'W transporcie lokalnym',
    out_for_delivery: 'W doręczeniu',
    waiting_pickup: 'Oczekuje na odbiór',
    delivered: 'Doręczono',
    returned: 'Zwrócono do nadawcy',
    exception: 'Wyjątek / opóźnienie w transporcie',
  },
  en: {
    info_received: 'Shipping label / info received',
    received: 'Arrived at forwarder warehouse',
    export_customs: 'Export customs clearance',
    flight_departed: 'Flight departed',
    flight_arrived: 'Arrived at destination airport',
    import_customs: 'Import customs clearance',
    in_transit: 'In transit',
    out_for_delivery: 'Out for delivery',
    waiting_pickup: 'Waiting for pickup',
    delivered: 'Delivered',
    returned: 'Returned to sender',
    exception: 'Transit exception / delay',
  },
};

function formatStageLabel(stage, lang = 'pl') {
  const dict = STAGE_LABELS[lang === 'en' ? 'en' : 'pl'] || STAGE_LABELS.pl;
  if (!stage) return lang === 'en' ? 'Unknown' : 'Nieznany';
  return dict[stage] || String(stage).replace(/_/g, ' ');
}

function getStageEmoji(stage, delivered = false) {
  if (delivered || stage === 'delivered') return '✅';
  if (stage === 'returned' || stage === 'exception') return '⚠️';
  if (stage === 'flight_departed' || stage === 'flight_arrived') return '✈️';
  if (stage === 'export_customs' || stage === 'import_customs') return '🛃';
  if (stage === 'out_for_delivery' || stage === 'waiting_pickup') return '🚚';
  return '📦';
}

async function lookupTracking(rawNumber, forceRefresh = false) {
  const cleanNum = normalizeTrackingNumber(rawNumber);
  if (!cleanNum) {
    throw new Error('Podaj numer przesyłki.');
  }
  if (!forceRefresh) {
    const cached = cacheService.getTracking(cleanNum);
    if (cached) return cached;
  }
  const result = await repsApiClient.fetchTrackingByNumber(cleanNum);
  cacheService.setTracking(cleanNum, result, 5 * 60 * 1000);
  return result;
}

/**
 * Buduje publiczny embed panelu Parcel Tracking na kanale (wzorowany na zdjeciu 1).
 */
function buildPublicTrackingPanelMessage(guildId) {
  const trkCfg = getTrackingConfig(guildId);
  const guildCfg = getGuildConfig(guildId);
  const isEn = trkCfg.language === 'en';

  const title = (trkCfg.panel_title || '🗺️ × TRACKING!').trim();
  const defaultDesc = isEn
    ? '> ➡️ Use the `/tracking` command or click the button below to check your parcel status!'
    : '> ➡️ Użyj komendy `/tracking` lub kliknij przycisk obok, aby sprawdzić status swojej paczki!';
  const description = trkCfg.panel_description && trkCfg.panel_description.trim()
    ? trkCfg.panel_description.trim()
    : defaultDesc;

  const btnLabel =
    trkCfg.button_label && trkCfg.button_label.trim()
      ? trkCfg.button_label.trim()
      : isEn
        ? '📍 Track Parcel'
        : '📍 Sprawdź paczkę';

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(trkCfg.embed_color || '#09090B', '#09090B'))
    .setTitle(title)
    .setDescription(description);

  const iconUrl = trkCfg.icon_url || guildCfg.embed_icon_url || '';
  if (iconUrl && isValidHttpUrl(iconUrl)) {
    embed.setThumbnail(iconUrl);
  }

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`trk_open_modal:${guildId}`)
      .setLabel(btnLabel.slice(0, 80))
      .setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [row] };
}

/**
 * Modal do wpisania numeru przesylki po kliknieciu przycisku "Sprawdz paczke".
 */
function buildTrackingInputModal(guildId) {
  const trkCfg = getTrackingConfig(guildId);
  const isEn = trkCfg.language === 'en';

  const modal = new ModalBuilder()
    .setCustomId(`trk_modal_submit:${guildId}`)
    .setTitle(isEn ? 'Parcel Tracking' : 'Śledzenie paczki');

  const input = new TextInputBuilder()
    .setCustomId('tracking_number_input')
    .setLabel(isEn ? 'Enter your tracking number' : 'Wpisz numer przesyłki')
    .setPlaceholder('np. YT2530998211074512')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMinLength(4)
    .setMaxLength(64);

  modal.addComponents(new ActionRowBuilder().addComponents(input));
  return modal;
}

/**
 * Buduje embed z wynikiem sledzenia lub komunikatem "Nie znalazlem przesylki"
 * wzorowany na zdjeciu 2 (z naglowkiem REPSCORE.EU x TRACKING i stopka © Repscore.eu).
 */
function buildTrackingResultPayload(guildId, trackingData) {
  const trkCfg = getTrackingConfig(guildId);
  const guildCfg = getGuildConfig(guildId);
  const isEn = trkCfg.language === 'en';
  const brandUpper = (trkCfg.brand_name || 'REPSCORE.EU').toUpperCase();
  const footerText = (trkCfg.footer_text || '© Repscore.eu').trim();
  const iconUrl = trkCfg.icon_url || guildCfg.embed_icon_url || '';

  const authorObj = { name: `${brandUpper} × TRACKING` };
  if (iconUrl && isValidHttpUrl(iconUrl)) {
    authorObj.iconURL = iconUrl;
  }

  // Przypadek 1: Nie znaleziono przesylki (uklad jak na 2. zdjeciu, ale z Repscore.eu)
  if (!trackingData || !trackingData.found) {
    const numDisplay = (trackingData && trackingData.trackingNumber) || 'UNKNOWN';
    const title = isEn ? '❗ Parcel not found' : '❗ Nie znalazłem przesyłki';
    const desc = isEn
      ? [
          `Tracking number \`${numDisplay}\` does not appear in the system yet.`,
          '',
          '> 🔴 Check if the tracking number is correct.',
          '> 🔴 A newly shipped parcel may appear several hours after dispatch.',
        ].join('\n')
      : [
          `Numer \`${numDisplay}\` nie występuje jeszcze w systemie.`,
          '',
          '> 🔴 Sprawdź, czy numer jest poprawny.',
          '> 🔴 Nowa paczka pojawia się nawet po kilkunastu godzinach od nadania.',
        ].join('\n');

    const notFoundEmbed = new EmbedBuilder()
      .setColor('#EF4444')
      .setAuthor(authorObj)
      .setTitle(title)
      .setDescription(desc)
      .setFooter({ text: footerText });

    return { embeds: [notFoundEmbed], components: [] };
  }

  // Przypadek 2: Znaleziono przesylke — szczegolowe statusy trasy
  const summary = trackingData.summary || {};
  const headlineStatus = isEn
    ? summary.statusEn || summary.status || formatStageLabel(summary.stage, 'en')
    : summary.status || summary.statusEn || formatStageLabel(summary.stage, 'pl');

  const stageEmoji = getStageEmoji(summary.stage, summary.delivered);
  const embedColor = summary.delivered
    ? '#16A34A'
    : normalizeHexColor(trkCfg.embed_color || '#09090B', '#09090B');

  const routeParts = [];
  if (summary.originCountry || summary.destinationCountry) {
    routeParts.push(
      `**${isEn ? 'Route' : 'Trasa'}:** \`${summary.originCountry || '?'}\` ➔ \`${summary.destinationCountry || '?'}\``
    );
  }
  if (summary.carrier) {
    const carrierExtra = summary.carrierTrackingNumber ? ` (\`${summary.carrierTrackingNumber}\`)` : '';
    routeParts.push(`**${isEn ? 'Carrier' : 'Przewoźnik'}:** ${summary.carrier}${carrierExtra}`);
  }
  if (summary.lastUpdate) {
    routeParts.push(`**${isEn ? 'Last update' : 'Ostatnia aktualizacja'}:** \`${summary.lastUpdate}\``);
  }

  const updatesList = Array.isArray(trackingData.updates) ? trackingData.updates : [];
  const timelineLines = updatesList.slice(0, 10).map((ev, idx) => {
    const statusText = isEn ? ev.statusEn || ev.status : ev.status || ev.statusEn;
    const timestamp = [ev.date, ev.hour].filter(Boolean).join(' ');
    const locParts = [ev.location, ev.country].filter(Boolean).join(', ');
    const locSuffix = locParts ? ` *(📍 ${locParts})*` : '';
    const bullet = idx === 0 ? '🟢' : '⚪';
    return `${bullet} **${timestamp}** — ${statusText}${locSuffix}`;
  });

  if (updatesList.length > 10) {
    timelineLines.push(
      isEn
        ? `*...and ${updatesList.length - 10} earlier events*`
        : `*...oraz ${updatesList.length - 10} wcześniejszych zdarzeń*`
    );
  }

  const descriptionLines = [
    `${isEn ? 'Tracking number' : 'Numer przesyłki'}: \`${trackingData.trackingNumber}\``,
    ...(routeParts.length > 0 ? ['', ...routeParts] : []),
    '',
    `**${isEn ? 'Shipment History' : 'Historia przesyłki'} (${trackingData.count}):**`,
    ...(timelineLines.length > 0
      ? timelineLines
      : [isEn ? 'No detailed scan events yet.' : 'Brak szczegółowych skanów trasy.']),
  ];

  const embed = new EmbedBuilder()
    .setColor(embedColor)
    .setAuthor(authorObj)
    .setTitle(`${stageEmoji} ${headlineStatus}`.slice(0, 256))
    .setDescription(descriptionLines.join('\n').slice(0, 4096))
    .setFooter({ text: footerText });

  // Przycisk "Oszacuj czas dostawy" / "Estimate Shipping" (zaleznie od wybranego jezyka)
  // Szacowany czas dostawy pojawia sie DOPIERO po kliknieciu tego przycisku!
  const estimateLabel = isEn ? 'Estimate Shipping' : 'Oszacuj czas dostawy';
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`trk_estimate:${guildId}:${trackingData.trackingNumber}`)
      .setLabel(estimateLabel)
      .setEmoji('⏱️')
      .setStyle(ButtonStyle.Primary)
  );

  return { embeds: [embed], components: [row] };
}

/**
 * Buduje odpowiedz po kliknieciu przycisku "Oszacuj czas dostawy" / "Estimate Shipping"
 * na podstawie pola summary.estimated_delivery z REPSAPI.pl.
 */
function buildEstimatedDeliveryEmbed(guildId, trackingData) {
  const trkCfg = getTrackingConfig(guildId);
  const guildCfg = getGuildConfig(guildId);
  const isEn = trkCfg.language === 'en';
  const brandUpper = (trkCfg.brand_name || 'REPSCORE.EU').toUpperCase();
  const footerText = (trkCfg.footer_text || '© Repscore.eu').trim();
  const iconUrl = trkCfg.icon_url || guildCfg.embed_icon_url || '';

  const authorObj = { name: `${brandUpper} × ESTIMATED DELIVERY` };
  if (iconUrl && isValidHttpUrl(iconUrl)) {
    authorObj.iconURL = iconUrl;
  }

  const summary = trackingData && trackingData.summary ? trackingData.summary : null;
  const est = summary ? summary.estimatedDelivery : null;

  if (!est || !est.from || !est.to) {
    let reasonText;
    if (summary && summary.delivered) {
      reasonText = isEn
        ? 'This parcel has already been **delivered**, so an estimated delivery window is no longer needed.'
        : 'Ta przesyłka została już **doręczona**, dlatego szacowany czas dostawy nie jest już wyświetlany.';
    } else if (summary && (summary.stage === 'returned' || summary.stage === 'waiting_pickup')) {
      reasonText = isEn
        ? 'Delivery estimate is unavailable for parcels that are returned or waiting for pickup.'
        : 'Szacowanie czasu dostawy jest niedostępne dla paczek zwróconych lub oczekujących na odbiór.';
    } else {
      reasonText = isEn
        ? 'Not enough historical data for this forwarder and destination route yet (minimum 5 delivered parcels required).'
        : 'Brak jeszcze wystarczającej historii doręczeń dla tego przewoźnika i trasy (wymagane minimum 5 doręczonych paczek).';
    }

    return new EmbedBuilder()
      .setColor('#F59E0B')
      .setAuthor(authorObj)
      .setTitle(isEn ? '⏱️ Estimated Delivery Unavailable' : '⏱️ Brak szacowanego czasu dostawy')
      .setDescription(
        `${isEn ? 'Tracking number' : 'Numer przesyłki'}: \`${trackingData ? trackingData.trackingNumber : 'N/A'}\`\n\n${reasonText}`
      )
      .setFooter({ text: footerText });
  }

  const stageFriendly = formatStageLabel(est.fromStage || summary.stage, isEn ? 'en' : 'pl');
  const paceLine = est.slowerThanUsual
    ? isEn
      ? '⚠️ **Pace:** Slower than usual (parcel is already past the typical delivery window)'
      : '⚠️ **Tempo dostawy:** Wolniej niż zwykle (przesyłka przekroczyła już typowe okno dostawy)'
    : isEn
      ? '✅ **Pace:** Within normal delivery window'
      : '✅ **Tempo dostawy:** W normie (w typowym oknie czasowym)';

  const desc = isEn
    ? [
        `Tracking number: \`${trackingData.trackingNumber}\``,
        '',
        `📅 **Most likely arrival window:** \`${est.from}\` — \`${est.to}\``,
        `📊 **Based on:** **${est.basedOn}** delivered parcels on this route`,
        `📍 **Calculated from stage:** ${stageFriendly} (\`${est.fromStage || summary.stage}\`)`,
        paceLine,
      ].join('\n')
    : [
        `Numer przesyłki: \`${trackingData.trackingNumber}\``,
        '',
        `📅 **Najbardziej prawdopodobny termin dostawy:** \`${est.from}\` — \`${est.to}\``,
        `📊 **Na podstawie:** **${est.basedOn}** doręczonych paczek na tej trasie`,
        `📍 **Liczone od etapu:** ${stageFriendly} (\`${est.fromStage || summary.stage}\`)`,
        paceLine,
      ].join('\n');

  return new EmbedBuilder()
    .setColor(est.slowerThanUsual ? '#F59E0B' : '#16A34A')
    .setAuthor(authorObj)
    .setTitle(isEn ? '⏱️ Estimated Shipping Window' : '⏱️ Szacowany czas dostawy')
    .setDescription(desc)
    .setFooter({ text: footerText });
}

/**
 * Wysyla wynik sledzenia paczki zgodnie z ustawieniem delivery_mode ('dm' lub 'channel') dla danego serwera.
 */
async function deliverTrackingResultToUser(interaction, rawTrackingNum) {
  const guildId = interaction.guildId;
  const trkCfg = getTrackingConfig(guildId);
  const isEn = trkCfg.language === 'en';

  if (!trkCfg.enabled) {
    return interaction.reply({
      content: isEn
        ? 'Parcel tracking is currently disabled on this server.'
        : 'Śledzenie paczek jest obecnie wyłączone na tym serwerze.',
      flags: MessageFlags.Ephemeral,
    });
  }

  if (!acquireTrackingLock(interaction.user?.id, rawTrackingNum)) {
    return interaction.reply({
      content: isEn
        ? '⏳ Please wait a moment — your tracking request is already being processed.'
        : '⏳ Poczekaj chwilę — Twoje zapytanie o przesyłkę jest już przetwarzane.',
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  let trackingData;
  try {
    trackingData = await lookupTracking(rawTrackingNum, false);
    recordTrackingHistory(guildId, interaction.user?.id, trackingData);
    trackLinkDetected(guildId, 'tracking', 'ParcelTracking');
  } catch (err) {
    trackApiError(guildId, 'tracking', 'ParcelTracking');
    logger.warn('TRACKING', 'Blad zapytania /v1/tracking', {
      guildId,
      error: err.message,
    });
    return interaction.editReply({
      content: `❌ ${err.message}`,
    });
  }

  const payload = buildTrackingResultPayload(guildId, trackingData);

  // Tryb wysylki: DM lub na tym czacie
  if (trkCfg.delivery_mode === 'dm') {
    try {
      await interaction.user.send(payload);
      return interaction.editReply({
        content: isEn
          ? `📬 Tracking details for \`${trackingData.trackingNumber}\` have been sent to your **DM**!`
          : `📬 Wynik śledzenia przesyłki \`${trackingData.trackingNumber}\` został wysłany w **wiadomości prywatnej (DM)**!`,
      });
    } catch (dmErr) {
      logger.warn('TRACKING', 'Nie udalo sie wyslac DM do uzytkownika, fallback do odpowiedzi ephemeral', {
        guildId,
        userId: interaction.user.id,
        error: dmErr.message,
      });
      return interaction.editReply({
        content: isEn
          ? '⚠️ I could not send you a DM (your DMs might be closed), so here is your tracking result:'
          : '⚠️ Nie mogłem wysłać wiadomości prywatnej (masz zablokowane DM od członków serwera), dlatego wyświetlam wynik tutaj:',
        ...payload,
      });
    }
  }

  // Tryb 'channel' -> wysyla odpowiedz bezposrednio na tym czacie (ephemeral dla pytajacego)
  return interaction.editReply(payload);
}

/**
 * Obsluguje klikniecie przycisku "Oszacuj czas dostawy" / "Estimate Shipping" pod embedem wyniku.
 */
async function handleEstimateShippingButton(interaction) {
  const parts = interaction.customId.split(':');
  const guildId = parts[1] || interaction.guildId;
  const trackingNum = parts.slice(2).join(':');

  if (!guildId || !trackingNum) {
    return interaction.reply({
      content: 'Brak numeru przesyłki do oszacowania.',
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const trackingData = await lookupTracking(trackingNum, false);
    const estEmbed = buildEstimatedDeliveryEmbed(guildId, trackingData);
    return interaction.editReply({ embeds: [estEmbed] });
  } catch (err) {
    return interaction.editReply({
      content: `❌ ${err.message}`,
    });
  }
}

module.exports = {
  lookupTracking,
  buildPublicTrackingPanelMessage,
  buildTrackingInputModal,
  buildTrackingResultPayload,
  buildEstimatedDeliveryEmbed,
  deliverTrackingResultToUser,
  handleEstimateShippingButton,
};
