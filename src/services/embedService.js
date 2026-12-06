'use strict';

const { EmbedBuilder } = require('discord.js');
const { getGuildConfig } = require('../database/repositories/guildRepo');
const { normalizeHexColor, isValidHttpUrl } = require('../utils/validators');
const { appendPhotoWidth } = require('./repsApi');

function applyTemplate(template, vars) {
  let out = String(template || '');
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{{${k}}}`, v ?? '');
  }
  return out.trim();
}

function buildQcEmbed(guildId, qcData, options = {}) {
  const cfg = getGuildConfig(guildId);
  const isEn = cfg.language === 'en';
  const platformUpper = String(qcData.platform || 'UNKNOWN').toUpperCase();
  const productId = String(qcData.productId || 'N/A');
  const agentName = options.agentName || null;

  const titleText = applyTemplate(cfg.embed_title, {
    platform: platformUpper,
    product_id: productId,
    provider: qcData.provider || (isEn ? 'Unknown' : 'Nieznany'),
  });

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(cfg.embed_color))
    .setTitle(titleText.slice(0, 256) || `Repscore QC — ${platformUpper} (${productId})`);

  if (qcData.canonical && isValidHttpUrl(qcData.canonical)) {
    embed.setURL(qcData.canonical);
  }

  if (cfg.embed_author) {
    const authorOpts = { name: cfg.embed_author.slice(0, 256) };
    if (cfg.embed_icon_url && isValidHttpUrl(cfg.embed_icon_url)) {
      authorOpts.iconURL = cfg.embed_icon_url;
    }
    embed.setAuthor(authorOpts);
  }

  const fields = [
    {
      name: isEn ? 'Platform' : 'Platforma',
      value: `\`${platformUpper}\``,
      inline: true,
    },
    {
      name: isEn ? 'Product ID' : 'ID produktu',
      value: `\`${productId}\``,
      inline: true,
    },
  ];

  if (agentName) {
    fields.push({
      name: isEn ? 'Agent' : 'Agent',
      value: `\`${agentName}\``,
      inline: true,
    });
  }

  if (cfg.show_provider) {
    fields.push({
      name: isEn ? 'Provider' : 'Dostawca',
      value: qcData.provider ? `\`${qcData.provider}\`` : isEn ? 'Not provided' : 'Brak danych',
      inline: true,
    });
  }

  if (cfg.show_photos_count) {
    fields.push({
      name: isEn ? 'QC Photos' : 'Liczba zdjec QC',
      value: `**${qcData.totalPhotos ?? 0}**`,
      inline: true,
    });
  }

  if (cfg.show_batches) {
    const batchDates = (qcData.batches || [])
      .map((b) => b.date)
      .filter(Boolean)
      .slice(0, 5);
    const datesText =
      batchDates.length > 0
        ? batchDates.map((d) => `\`${d}\``).join(', ') +
          ((qcData.batches || []).length > 5 ? ` (+${(qcData.batches || []).length - 5})` : '')
        : isEn
          ? 'No dates'
          : 'Brak dat';

    fields.push({
      name: isEn ? `Batches (${qcData.batchCount ?? 0})` : `Partie (${qcData.batchCount ?? 0})`,
      value: datesText.slice(0, 1024),
      inline: false,
    });
  }

  if (cfg.show_sku) {
    const skus = [];
    for (const b of qcData.batches || []) {
      for (const s of b.skus || []) {
        if (!skus.includes(s)) skus.push(s);
      }
    }
    if (skus.length > 0) {
      fields.push({
        name: isEn ? 'SKU Variants' : 'Warianty SKU',
        value: skus.slice(0, 8).map((s) => `• ${s}`).join('\n').slice(0, 1024),
        inline: false,
      });
    }
  }

  // Wagę pokazujemy WYŁĄCZNIE gdy API zwróciło ją w odpowiedzi
  if (cfg.show_weight && qcData.weight) {
    fields.push({
      name: isEn ? 'Weight' : 'Waga',
      value: `\`${qcData.weight}\``,
      inline: true,
    });
  }

  embed.addFields(fields);

  // Miniatura (preferuj skonfigurowana miniature serwera, lub listing_photo gdy dostepne)
  if (cfg.embed_thumbnail_url && isValidHttpUrl(cfg.embed_thumbnail_url)) {
    embed.setThumbnail(cfg.embed_thumbnail_url);
  } else if (Array.isArray(qcData.listingPhotos) && qcData.listingPhotos.length > 0 && isValidHttpUrl(qcData.listingPhotos[0])) {
    embed.setThumbnail(qcData.listingPhotos[0]);
  }

  // Zdjecie podgladowe QC (?w=640 dla podgladu / miniatury zgodnie z dokumentacja RepsAPI)
  if (cfg.show_preview) {
    const firstPhoto = Array.isArray(qcData.allPhotos) && qcData.allPhotos.length > 0 ? qcData.allPhotos[0].url : null;
    if (firstPhoto && isValidHttpUrl(firstPhoto)) {
      const previewUrl = appendPhotoWidth(firstPhoto, 640);
      if (previewUrl && isValidHttpUrl(previewUrl)) {
        embed.setImage(previewUrl);
      }
    } else {
      embed.setDescription(
        isEn
          ? 'No QC photos found for this item in Repscore/RepsAPI database yet.'
          : 'Brak zapisanych zdjec QC dla tego produktu w bazie Repscore/RepsAPI.'
      );
    }
  }

  const footerParts = [];
  if (cfg.embed_footer) footerParts.push(cfg.embed_footer);
  if (qcData.source) footerParts.push(`Source: ${qcData.source}`);
  if (footerParts.length > 0) {
    const footerOpts = { text: footerParts.join(' • ').slice(0, 2048) };
    if (cfg.embed_icon_url && isValidHttpUrl(cfg.embed_icon_url)) {
      footerOpts.iconURL = cfg.embed_icon_url;
    }
    embed.setFooter(footerOpts);
  }

  embed.setTimestamp();
  return embed;
}

module.exports = {
  buildQcEmbed,
  applyTemplate,
};
