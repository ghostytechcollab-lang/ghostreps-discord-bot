'use strict';

const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const { getDb } = require('../database/db');

const BADGE_PATH = path.resolve(__dirname, '../../assets_repscore_badge.png');
const MAX_INPUT_BYTES = 20 * 1024 * 1024;
const MAX_PIXELS = 40_000_000;

function getConfig(guildId) {
  const db = getDb();
  let row = db.prepare('SELECT * FROM qc_branding_configs WHERE guild_id = ?').get(guildId);
  if (!row) {
    db.prepare(`INSERT INTO qc_branding_configs (guild_id, updated_at) VALUES (?, ?)`).run(guildId, Date.now());
    row = db.prepare('SELECT * FROM qc_branding_configs WHERE guild_id = ?').get(guildId);
  }
  return row;
}

function updateConfig(guildId, patch = {}) {
  const current = getConfig(guildId);
  const enabled = patch.enabled === undefined ? current.enabled : (patch.enabled ? 1 : 0);
  const position = ['top-right', 'top-left', 'bottom-right', 'bottom-left'].includes(patch.position) ? patch.position : current.position;
  const widthRatio = Number.isFinite(patch.widthRatio) ? Math.min(0.4, Math.max(0.1, patch.widthRatio)) : current.width_ratio;
  const marginRatio = Number.isFinite(patch.marginRatio) ? Math.min(0.08, Math.max(0, patch.marginRatio)) : current.margin_ratio;
  getDb().prepare(`UPDATE qc_branding_configs SET enabled=?, position=?, width_ratio=?, margin_ratio=?, updated_at=? WHERE guild_id=?`)
    .run(enabled, position, widthRatio, marginRatio, Date.now(), guildId);
  return getConfig(guildId);
}

async function validateImageBuffer(buffer, mimeType) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 16 || buffer.length > MAX_INPUT_BYTES) {
    throw new Error('Plik musi mieć od 16 bajtów do 20 MB.');
  }
  const meta = await sharp(buffer, { limitInputPixels: MAX_PIXELS }).metadata();
  const allowed = ['jpeg', 'png', 'webp'];
  if (!allowed.includes(meta.format)) throw new Error('Obsługiwane formaty: JPG, PNG i WEBP.');
  const mimeAllowed = ['image/jpeg', 'image/png', 'image/webp'];
  if (!mimeAllowed.includes(String(mimeType || '').toLowerCase())) throw new Error('Nieprawidłowy typ MIME załącznika.');
  if (!meta.width || !meta.height || meta.width * meta.height > MAX_PIXELS) throw new Error('Nieprawidłowa lub zbyt duża rozdzielczość.');
  return meta;
}

async function downloadAttachment(attachment) {
  if (!attachment || !/^https:\/\//i.test(attachment.url || '')) throw new Error('Nieprawidłowy załącznik.');
  if (attachment.size > MAX_INPUT_BYTES) throw new Error('Zdjęcie przekracza limit 20 MB.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(attachment.url, { signal: controller.signal });
    if (!response.ok) throw new Error(`Nie udało się pobrać zdjęcia (HTTP ${response.status}).`);
    const declaredLength = Number(response.headers.get('content-length') || 0);
    if (declaredLength > MAX_INPUT_BYTES) throw new Error('Zdjęcie przekracza limit 20 MB.');
    const arrayBuffer = await response.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_INPUT_BYTES) throw new Error('Zdjęcie przekracza limit 20 MB.');
    const buffer = Buffer.from(arrayBuffer);
    await validateImageBuffer(buffer, attachment.contentType);
    return buffer;
  } finally {
    clearTimeout(timeout);
  }
}

async function applyQcBranding(inputBuffer, guildId) {
  const cfg = getConfig(guildId);
  const metadata = await sharp(inputBuffer, { limitInputPixels: MAX_PIXELS }).metadata();
  if (!['jpeg', 'png', 'webp'].includes(metadata.format)) throw new Error('Nieobsługiwany format obrazu.');
  if (!cfg.enabled) return { buffer: inputBuffer, width: metadata.width, height: metadata.height, branded: false };
  if (!fs.existsSync(BADGE_PATH)) throw new Error('Brak pliku referencyjnego logo Repscore.eu.');

  const targetWidth = Math.max(80, Math.round(metadata.width * cfg.width_ratio));
  const badge = await sharp(BADGE_PATH).resize({ width: targetWidth, fit: 'inside', withoutEnlargement: false }).png().toBuffer();
  const badgeMeta = await sharp(badge).metadata();
  const margin = Math.round(metadata.width * cfg.margin_ratio);
  const x = cfg.position.endsWith('right') ? Math.max(0, metadata.width - badgeMeta.width - margin) : margin;
  const y = cfg.position.startsWith('bottom') ? Math.max(0, metadata.height - badgeMeta.height - margin) : margin;
  const output = await sharp(inputBuffer, { limitInputPixels: MAX_PIXELS })
    .composite([{ input: badge, left: x, top: y }])
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
  return { buffer: output, width: metadata.width, height: metadata.height, branded: true };
}

module.exports = { getConfig, updateConfig, validateImageBuffer, downloadAttachment, applyQcBranding };
