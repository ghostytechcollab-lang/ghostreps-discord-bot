'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const badgePath = path.resolve(__dirname, '../assets_repscore_badge.png');

async function render(buffer, position = 'top-right') {
  const meta = await sharp(buffer).metadata();
  const width = Math.max(80, Math.round(meta.width * 0.242));
  const badge = await sharp(badgePath).resize({ width }).png().toBuffer();
  const bm = await sharp(badge).metadata();
  const margin = Math.round(meta.width * 0.015);
  const left = position.endsWith('right') ? Math.max(0, meta.width - bm.width - margin) : margin;
  const top = position.startsWith('bottom') ? Math.max(0, meta.height - bm.height - margin) : margin;
  const output = await sharp(buffer).composite([{ input: badge, left, top }]).png().toBuffer();
  return { output, meta };
}

test('referencyjny panel Repscore.eu istnieje i jest obrazem PNG', async () => {
  assert.ok(fs.existsSync(badgePath));
  const meta = await sharp(badgePath).metadata();
  assert.equal(meta.format, 'png');
  assert.ok(meta.width > 100 && meta.height > 20);
});

test('QC branding zachowuje wymiary dla poziomego JPG', async () => {
  const input = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#7cbd55' } }).jpeg().toBuffer();
  const result = await render(input);
  const out = await sharp(result.output).metadata();
  assert.deepEqual([out.width, out.height], [1200, 800]);
  assert.equal(out.format, 'png');
});

test('QC branding zachowuje wymiary dla pionowego WEBP i dolnego położenia', async () => {
  const input = await sharp({ create: { width: 600, height: 1200, channels: 3, background: '#8abf62' } }).webp().toBuffer();
  const result = await render(input, 'bottom-left');
  const out = await sharp(result.output).metadata();
  assert.deepEqual([out.width, out.height], [600, 1200]);
});

test('QC branding zachowuje wymiary dla PNG', async () => {
  const input = await sharp({ create: { width: 900, height: 900, channels: 4, background: '#6aa84f' } }).png().toBuffer();
  const result = await render(input, 'top-left');
  const out = await sharp(result.output).metadata();
  assert.deepEqual([out.width, out.height], [900, 900]);
});

test('regresja trackingCache: mapa jest inicjalizowana przed .get()', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../src/services/cacheService.js'), 'utf8');
  assert.match(source, /this\.trackingCache\s*=\s*new Map\(\)/);
});
