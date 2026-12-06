'use strict';

const crypto = require('crypto');
const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
} = require('discord.js');
const { normalizeHexColor, isValidHttpUrl } = require('../utils/validators');
const { appendPhotoWidth, swapPhotoFormatToJpg } = require('./repsApi');
const { getGuildConfig } = require('../database/repositories/guildRepo');

const GALLERY_TTL_MS = 15 * 60 * 1000; // 15 minut na interaktywna galerie
const gallerySessions = new Map();

const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [id, session] of gallerySessions.entries()) {
    if (now > session.expiresAt) {
      gallerySessions.delete(id);
    }
  }
}, 60000);
if (typeof cleanupInterval.unref === 'function') {
  cleanupInterval.unref();
}

function createGallerySession({ guildId, userId, qcData }) {
  const galleryId = crypto.randomBytes(8).toString('hex');
  const photos = Array.isArray(qcData.allPhotos) ? qcData.allPhotos : [];
  const batches = Array.isArray(qcData.batches) ? qcData.batches : [];

  const session = {
    galleryId,
    guildId,
    userId,
    platform: qcData.platform,
    productId: qcData.productId,
    provider: qcData.provider || null,
    photos,
    batches,
    currentIndex: 0,
    useJpgFallback: false,
    expiresAt: Date.now() + GALLERY_TTL_MS,
  };

  gallerySessions.set(galleryId, session);
  return session;
}

function getGallerySession(galleryId) {
  const session = gallerySessions.get(galleryId);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    gallerySessions.delete(galleryId);
    return null;
  }
  session.expiresAt = Date.now() + GALLERY_TTL_MS;
  return session;
}

function deleteGallerySession(galleryId) {
  gallerySessions.delete(galleryId);
}

function buildOpenGalleryRow(galleryId, isEn = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`qc_gallery_open:${galleryId}`)
      .setLabel(isEn ? 'Full Gallery' : 'Pelna Galeria')
      .setStyle(ButtonStyle.Primary)
  );
}

function renderGalleryMessagePayload(session) {
  const cfg = getGuildConfig(session.guildId);
  const isEn = cfg.language === 'en';
  const color = normalizeHexColor(cfg.embed_color);
  const total = session.photos.length;

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(
      isEn
        ? `QC Gallery — ${String(session.platform).toUpperCase()} (${session.productId})`
        : `Galeria QC — ${String(session.platform).toUpperCase()} (${session.productId})`
    );

  const components = [];

  if (total === 0) {
    embed.setDescription(
      isEn
        ? 'This product currently has no QC photos available in the gallery.'
        : 'Ten produkt nie posiada obecnie zdjec QC w galerii.'
    );
    components.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`qc_gallery_close:${session.galleryId}`)
          .setLabel(isEn ? 'Close Gallery' : 'Zamknij galerie')
          .setStyle(ButtonStyle.Secondary)
      )
    );
    return { embeds: [embed], components };
  }

  const idx = Math.max(0, Math.min(session.currentIndex, total - 1));
  session.currentIndex = idx;
  const currentPhoto = session.photos[idx];

  let photoUrl = appendPhotoWidth(currentPhoto.url, 1080);
  if (session.useJpgFallback && photoUrl) {
    photoUrl = swapPhotoFormatToJpg(photoUrl);
  }

  const batchNum = typeof currentPhoto.batchIndex === 'number' ? currentPhoto.batchIndex + 1 : 1;
  const totalBatches = Math.max(1, session.batches.length);
  const batchDate = currentPhoto.date || (isEn ? 'Unknown date' : 'Brak daty');

  embed.addFields(
    {
      name: isEn ? 'Photo' : 'Zdjecie',
      value: `**${idx + 1} / ${total}**`,
      inline: true,
    },
    {
      name: isEn ? 'Batch' : 'Partia',
      value: `**${batchNum} / ${totalBatches}** (\`${batchDate}\`)`,
      inline: true,
    }
  );

  if (Array.isArray(currentPhoto.skus) && currentPhoto.skus.length > 0) {
    embed.addFields({
      name: 'SKU',
      value: currentPhoto.skus.slice(0, 5).join(', ').slice(0, 1024),
      inline: false,
    });
  }

  if (photoUrl && isValidHttpUrl(photoUrl)) {
    embed.setImage(photoUrl);
  } else {
    embed.setDescription(
      isEn
        ? 'Photo URL is unavailable or invalid. Try switching to another photo or batch.'
        : 'URL zdjecia jest niedostepny lub niepoprawny. Sproboj innego zdjecia lub partii.'
    );
  }

  embed.setFooter({
    text: isEn
      ? `Repscore.eu Gallery • ${session.useJpgFallback ? 'JPG mode' : 'WebP mode'}`
      : `Galeria Repscore.eu • ${session.useJpgFallback ? 'Tryb JPG' : 'Tryb WebP'}`,
  });

  // Przyciski nawigacji: Previous, Next, Format JPG/WebP, Close Gallery
  components.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`qc_gallery_prev:${session.galleryId}`)
        .setLabel(isEn ? 'Previous' : 'Poprzednie')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(idx <= 0),
      new ButtonBuilder()
        .setCustomId(`qc_gallery_next:${session.galleryId}`)
        .setLabel(isEn ? 'Next' : 'Nastepne')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(idx >= total - 1),
      new ButtonBuilder()
        .setCustomId(`qc_gallery_fmt:${session.galleryId}`)
        .setLabel(session.useJpgFallback ? 'WebP' : 'JPG')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`qc_gallery_close:${session.galleryId}`)
        .setLabel(isEn ? 'Close Gallery' : 'Zamknij galerie')
        .setStyle(ButtonStyle.Danger)
    )
  );

  // Przelacznik partii (SelectMenu) gdy jest wiecej niz 1 partia
  if (session.batches.length > 1) {
    const batchOptions = session.batches.slice(0, 25).map((b, bIdx) => {
      const firstPhotoInBatch = Array.isArray(b.photos) && b.photos.length > 0 ? b.photos[0] : null;
      const globalPhotoIdx = firstPhotoInBatch
        ? Math.max(0, session.photos.findIndex((p) => p.url === firstPhotoInBatch))
        : 0;
      return {
        label: `${isEn ? 'Batch' : 'Partia'} #${bIdx + 1} (${b.date || (isEn ? 'No date' : 'Brak daty')})`,
        description: `${(b.photos || []).length} ${isEn ? 'photos' : 'zdjec'}`,
        value: String(globalPhotoIdx),
        default: batchNum - 1 === bIdx,
      };
    });

    components.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`qc_gallery_batch:${session.galleryId}`)
          .setPlaceholder(isEn ? 'Jump to batch...' : 'Przejdz do partii...')
          .addOptions(batchOptions)
      )
    );
  }

  return { embeds: [embed], components };
}

module.exports = {
  createGallerySession,
  getGallerySession,
  deleteGallerySession,
  buildOpenGalleryRow,
  renderGalleryMessagePayload,
};
