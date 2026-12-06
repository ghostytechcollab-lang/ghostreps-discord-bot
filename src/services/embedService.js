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

  const titleText = applyTemplate(cfg.embed_title, {
    platform: platformUpper,
    product_id: productId,
    provider: qcData.provider || (isEn ? 'Unknown' : 'Nieznany'),
  });

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(cfg.embed_color))
    .setTitle(`📦 ${titleText.slice(0, 250) || `Product ${productId}`}`);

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

  const descLines = [];

  if (cfg.show_weight && qcData.weight) {
    descLines.push(`⚖️ **${isEn ? 'Weight' : 'Waga'}**\n${qcData.weight}`);
  }

  if (cfg.show_photos_count) {
    const count = qcData.totalPhotos ?? 0;
    descLines.push(
      `📸 **${isEn ? 'QC Photos' : 'Zdjecia QC'}**\n**${count}** ${
        isEn ? 'photos available' : 'dostepnych zdjec'
      }`
    );
  }

  if (cfg.show_batches && (qcData.batchCount ?? 0) > 0) {
    const batchDates = (qcData.batches || [])
      .map((b) => b.date)
      .filter(Boolean)
      .slice(0, 4);
    const datesSuffix = batchDates.length > 0 ? ` (${batchDates.join(', ')})` : '';
    descLines.push(`🗂️ **${isEn ? 'Batches' : 'Partie'}**\n**${qcData.batchCount}**${datesSuffix}`);
  }

  if (cfg.show_provider && qcData.provider) {
    descLines.push(`🏷️ **${isEn ? 'Provider' : 'Dostawca'}** • \`${qcData.provider}\``);
  }

  if (options.agentName) {
    descLines.push(`🔗 **${isEn ? 'Detected via' : 'Wykryto przez'}** • \`${options.agentName}\``);
  }

  if (cfg.show_sku) {
    const skus = [];
    for (const b of qcData.batches || []) {
      for (const s of b.skus || []) {
        if (!skus.includes(s)) skus.push(s);
      }
    }
    if (skus.length > 0) {
      descLines.push(`🎨 **SKU** • ${skus.slice(0, 6).join(', ')}`);
    }
  }

  if ((qcData.totalPhotos ?? 0) === 0) {
    descLines.push(
      isEn
        ? '\n⚠️ *No QC photos found in RepsAPI for this product yet.*'
        : '\n⚠️ *Brak zapisanych zdjec QC dla tego produktu w bazie RepsAPI.*'
    );
  }

  embed.setDescription(descLines.join('\n\n').slice(0, 4096));

  if (cfg.embed_thumbnail_url && isValidHttpUrl(cfg.embed_thumbnail_url)) {
    embed.setThumbnail(cfg.embed_thumbnail_url);
  } else if (
    Array.isArray(qcData.listingPhotos) &&
    qcData.listingPhotos.length > 0 &&
    isValidHttpUrl(qcData.listingPhotos[0])
  ) {
    embed.setThumbnail(qcData.listingPhotos[0]);
  }

  if (cfg.show_preview) {
    const firstPhoto =
      Array.isArray(qcData.allPhotos) && qcData.allPhotos.length > 0 ? qcData.allPhotos[0].url : null;
    if (firstPhoto && isValidHttpUrl(firstPhoto)) {
      const previewUrl = appendPhotoWidth(firstPhoto, 640);
      if (previewUrl && isValidHttpUrl(previewUrl)) {
        embed.setImage(previewUrl);
      }
    }
  }

  const footerParts = [];
  if (cfg.embed_footer) footerParts.push(cfg.embed_footer);
  footerParts.push(`${platformUpper} • ${productId}`);
  const footerOpts = { text: footerParts.join(' | ').slice(0, 2048) };
  if (cfg.embed_icon_url && isValidHttpUrl(cfg.embed_icon_url)) {
    footerOpts.iconURL = cfg.embed_icon_url;
  }
  embed.setFooter(footerOpts);
  embed.setTimestamp();

  return embed;
}

module.exports = {
  buildQcEmbed,
  applyTemplate,
};
