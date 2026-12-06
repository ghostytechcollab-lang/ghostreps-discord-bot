'use strict';

const { EmbedBuilder } = require('discord.js');
const { getGuildConfig } = require('../database/repositories/guildRepo');
const { normalizeHexColor, isValidHttpUrl } = require('../utils/validators');
const { applyTemplate } = require('../services/embedService');

function buildPreviewEmbed(guildId) {
  const cfg = getGuildConfig(guildId);
  const isEn = cfg.language === 'en';

  const title = applyTemplate(cfg.embed_title, {
    platform: 'WEIDIAN',
    product_id: '7779617259',
    provider: 'warehouse-archive',
  });

  const descLines = [
    isEn ? '📸 **QC Photos**\n**42** photos available' : '📸 **Zdjecia QC**\n**42** dostepnych zdjec',
  ];
  if (cfg.show_batches) {
    descLines.push(isEn ? '🗂️ **Batches**\n**8** (2026-10-13)' : '🗂️ **Partie**\n**8** (2026-10-13)');
  }
  if (cfg.show_provider) {
    descLines.push(isEn ? '🏷️ **Provider** • `warehouse-archive`' : '🏷️ **Dostawca** • `warehouse-archive`');
  }
  if (cfg.show_sku) {
    descLines.push('🎨 **SKU** • Size 43 / Black, Size 44 / White');
  }

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(cfg.embed_color))
    .setTitle(`📦 ${(title || 'Product 7779617259').slice(0, 250)}`)
    .setDescription(descLines.join('\n\n'));

  if (cfg.embed_author) {
    const author = { name: cfg.embed_author.slice(0, 256) };
    if (cfg.embed_icon_url && isValidHttpUrl(cfg.embed_icon_url)) {
      author.iconURL = cfg.embed_icon_url;
    }
    embed.setAuthor(author);
  }

  if (cfg.embed_thumbnail_url && isValidHttpUrl(cfg.embed_thumbnail_url)) {
    embed.setThumbnail(cfg.embed_thumbnail_url);
  }

  const footer = {
    text: `${cfg.embed_footer || 'Repscore.eu — QC Search Engine'} | WEIDIAN • 7779617259`.slice(0, 2048),
  };
  if (cfg.embed_icon_url && isValidHttpUrl(cfg.embed_icon_url)) {
    footer.iconURL = cfg.embed_icon_url;
  }
  embed.setFooter(footer);
  embed.setTimestamp();

  return embed;
}

module.exports = {
  buildPreviewEmbed,
};
