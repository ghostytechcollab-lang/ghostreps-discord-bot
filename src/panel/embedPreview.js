'use strict';

const { EmbedBuilder } = require('discord.js');
const { getGuildConfig } = require('../database/repositories/guildRepo');
const { normalizeHexColor, isValidHttpUrl } = require('../utils/validators');
const { applyTemplate } = require('../services/embedService');

function buildPreviewEmbed(guildId) {
  const cfg = getGuildConfig(guildId);
  const isEn = cfg.language === 'en';

  const sampleData = {
    platform: 'weidian',
    productId: '7779617259',
    provider: 'warehouse-archive',
    totalPhotos: 42,
    batchCount: 8,
    batches: [{ date: '2026-10-13', photos: [], skus: ['Size 43 / Black', 'Size 44 / White'] }],
    listingPhotos: [],
    allPhotos: [],
    weight: null,
    source: 'repsapi.pl',
  };

  const title = applyTemplate(cfg.embed_title, {
    platform: 'WEIDIAN',
    product_id: '7779617259',
    provider: 'warehouse-archive',
  });

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(cfg.embed_color))
    .setTitle((title || 'Repscore QC Preview').slice(0, 256))
    .setDescription(
      isEn
        ? 'This is a live preview of your server QC embed configuration.'
        : 'To jest podglad na zywo konfiguracji embedow QC dla tego serwera.'
    );

  if (cfg.embed_author) {
    const author = { name: cfg.embed_author.slice(0, 256) };
    if (cfg.embed_icon_url && isValidHttpUrl(cfg.embed_icon_url)) {
      author.iconURL = cfg.embed_icon_url;
    }
    embed.setAuthor(author);
  }

  const fields = [];
  if (cfg.show_provider) {
    fields.push({ name: isEn ? 'Provider' : 'Dostawca', value: '`warehouse-archive`', inline: true });
  }
  if (cfg.show_photos_count) {
    fields.push({ name: isEn ? 'QC Photos' : 'Liczba zdjec QC', value: '**42**', inline: true });
  }
  if (cfg.show_batches) {
    fields.push({ name: isEn ? 'Batches (8)' : 'Partie (8)', value: '`2026-10-13` (+7)', inline: false });
  }
  if (cfg.show_sku) {
    fields.push({ name: isEn ? 'SKU Variants' : 'Warianty SKU', value: '• Size 43 / Black\n• Size 44 / White', inline: false });
  }
  if (fields.length > 0) {
    embed.addFields(fields);
  }

  if (cfg.embed_thumbnail_url && isValidHttpUrl(cfg.embed_thumbnail_url)) {
    embed.setThumbnail(cfg.embed_thumbnail_url);
  }

  if (cfg.embed_footer) {
    const footer = { text: `${cfg.embed_footer} • Source: ${sampleData.source}`.slice(0, 2048) };
    if (cfg.embed_icon_url && isValidHttpUrl(cfg.embed_icon_url)) {
      footer.iconURL = cfg.embed_icon_url;
    }
    embed.setFooter(footer);
  }

  return embed;
}

module.exports = {
  buildPreviewEmbed,
};
