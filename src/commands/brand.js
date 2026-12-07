'use strict';

const { SlashCommandBuilder, AttachmentBuilder, MessageFlags } = require('discord.js');
const { isValidHttpUrl } = require('../utils/validators');

let sharpLib = null;
try {
  sharpLib = require('sharp');
} catch (_) {
  sharpLib = null;
}

async function applyRepscoreOverlay(inputBuffer, removeTopLeft = false) {
  if (!sharpLib) {
    throw new Error('Image processing dependency (sharp) is not installed. Run npm install.');
  }
  const image = sharpLib(inputBuffer, { failOn: 'none' });
  const meta = await image.metadata();
  const width = meta.width || 1200;
  const height = meta.height || 800;

  const badgeW = Math.max(150, Math.round(width * 0.22));
  const badgeH = Math.max(42, Math.round(height * 0.065));
  const pad = Math.max(12, Math.round(Math.min(width, height) * 0.02));
  const rx = Math.round(badgeH * 0.35);
  const fontSize = Math.max(14, Math.round(badgeH * 0.42));

  const rightX = Math.max(0, width - badgeW - pad);
  const rightSvg = Buffer.from(
    `<svg width="${badgeW}" height="${badgeH}" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="${badgeW}" height="${badgeH}" rx="${rx}" ry="${rx}" fill="#09090B" fill-opacity="0.92" stroke="#27272A" stroke-width="1.5"/>
      <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700" font-size="${fontSize}">Repscore.eu</text>
    </svg>`
  );

  const composites = [{ input: rightSvg, left: rightX, top: pad }];

  if (removeTopLeft) {
    const maskW = Math.max(180, Math.round(width * 0.28));
    const maskH = Math.max(70, Math.round(height * 0.14));
    const leftMaskSvg = Buffer.from(
      `<svg width="${maskW}" height="${maskH}" xmlns="http://www.w3.org/2000/svg">
        <rect x="0" y="0" width="${maskW}" height="${maskH}" rx="12" ry="12" fill="#09090B" fill-opacity="0.88"/>
      </svg>`
    );
    composites.push({ input: leftMaskSvg, left: pad, top: pad });
  }

  return image.composite(composites).png({ quality: 95 }).toBuffer();
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('brand')
    .setDescription('Apply Repscore.eu branding overlay to uploaded images (PNG, JPG, WEBP)')
    .setDMPermission(false)
    .addAttachmentOption((o) =>
      o.setName('image').setDescription('Primary image to brand').setRequired(true)
    )
    .addAttachmentOption((o) =>
      o.setName('image2').setDescription('Optional second image').setRequired(false)
    )
    .addAttachmentOption((o) =>
      o.setName('image3').setDescription('Optional third image').setRequired(false)
    )
    .addBooleanOption((o) =>
      o.setName('remove_topleft_overlays').setDescription('Mask top-left weight/time overlays').setRequired(false)
    ),

  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const removeTopLeft = Boolean(interaction.options.getBoolean('remove_topleft_overlays'));
    const attachments = ['image', 'image2', 'image3']
      .map((n) => interaction.options.getAttachment(n))
      .filter(Boolean);

    const files = [];
    for (let i = 0; i < attachments.length; i += 1) {
      const att = attachments[i];
      if (!isValidHttpUrl(att.url)) continue;
      const resp = await fetch(att.url);
      if (!resp.ok) continue;
      const arrBuf = await resp.arrayBuffer();
      const outBuf = await applyRepscoreOverlay(Buffer.from(arrBuf), removeTopLeft);
      files.push(new AttachmentBuilder(outBuf, { name: `repscore_${i + 1}.png` }));
    }

    if (files.length === 0) {
      return interaction.editReply({ content: '❌ Could not process any valid image attachment.' });
    }

    return interaction.editReply({
      content: `✅ Applied **Repscore.eu** branding to ${files.length} image(s).`,
      files,
    });
  },
};
