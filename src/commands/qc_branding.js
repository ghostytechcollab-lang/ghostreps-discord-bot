'use strict';

const crypto = require('crypto');
const {
  SlashCommandBuilder, PermissionFlagsBits, ActionRowBuilder, ButtonBuilder,
  ButtonStyle, AttachmentBuilder, MessageFlags,
} = require('discord.js');
const { hasQcAdminRole } = require('../utils/permissions');
const { getConfig, updateConfig, downloadAttachment, applyQcBranding } = require('../services/qcBrandingService');
const { logger } = require('../utils/logger');

const pending = new Map();

module.exports = {
  data: new SlashCommandBuilder()
    .setName('qc_branding')
    .setDescription('Podgląd i zatwierdzanie brandingu zdjęcia QC Repscore.eu')
    .setDMPermission(false)
    .addAttachmentOption(o => o.setName('zdjecie').setDescription('Zdjęcie QC do oznaczenia').setRequired(true))
    .addStringOption(o => o.setName('pozycja').setDescription('Pozycja panelu').addChoices(
      { name: 'Góra – prawa', value: 'top-right' }, { name: 'Góra – lewa', value: 'top-left' },
      { name: 'Dół – prawa', value: 'bottom-right' }, { name: 'Dół – lewa', value: 'bottom-left' }
    ))
    .addNumberOption(o => o.setName('szerokosc').setDescription('Szerokość panelu jako procent szerokości zdjęcia (10–40)').setMinValue(10).setMaxValue(40))
    .addBooleanOption(o => o.setName('wlaczony').setDescription('Włącz lub wyłącz branding')),

  async execute(interaction) {
    if (!interaction.inGuild() || !hasQcAdminRole(interaction.member)) {
      return interaction.reply({ content: 'Brak uprawnień do konfiguracji QC Photo Branding.', flags: MessageFlags.Ephemeral });
    }
    const position = interaction.options.getString('pozycja');
    const width = interaction.options.getNumber('szerokosc');
    const enabled = interaction.options.getBoolean('wlaczony');
    const patch = {};
    if (position) patch.position = position;
    if (width !== null) patch.widthRatio = width / 100;
    if (enabled !== null) patch.enabled = enabled;
    const cfg = updateConfig(interaction.guildId, patch);
    if (!cfg.enabled) return interaction.reply({ content: 'QC Photo Branding jest wyłączony. Włącz go parametrem `wlaczony: true`.', flags: MessageFlags.Ephemeral });

    await interaction.deferReply();
    try {
      const attachment = interaction.options.getAttachment('zdjecie', true);
      const input = await downloadAttachment(attachment);
      const result = await applyQcBranding(input, interaction.guildId);
      const token = crypto.randomBytes(8).toString('hex');
      pending.set(token, { userId: interaction.user.id, buffer: result.buffer, createdAt: Date.now() });
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`qcbrand_approve:${token}`).setLabel('Zatwierdź wynik').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`qcbrand_cancel:${token}`).setLabel('Anuluj').setStyle(ButtonStyle.Secondary)
      );
      return interaction.editReply({
        content: `**Podgląd QC Photo Branding** · ${result.width}×${result.height}px · oryginalne wymiary zachowane. Oryginalne oznaczenia pochodzenia pozostają bez zmian. Zatwierdź, aby opublikować wynik.`,
        files: [new AttachmentBuilder(result.buffer, { name: 'repscore-qc-preview.png' })], components: [row],
      });
    } catch (error) {
      logger.warn('QC_BRANDING', 'Nie udało się przetworzyć zdjęcia QC', { error: error.message });
      return interaction.editReply({ content: `Nie udało się przygotować podglądu: ${error.message}`, files: [], components: [] });
    }
  },

  async handleComponent(interaction) {
    const [action, token] = interaction.customId.split(':');
    const item = pending.get(token);
    if (!item || Date.now() - item.createdAt > 15 * 60 * 1000) {
      pending.delete(token);
      return interaction.reply({ content: 'Podgląd wygasł. Uruchom ponownie /qc_branding.', flags: MessageFlags.Ephemeral });
    }
    if (item.userId !== interaction.user.id || !hasQcAdminRole(interaction.member)) {
      return interaction.reply({ content: 'Tylko autor podglądu z uprawnieniami może zatwierdzić ten wynik.', flags: MessageFlags.Ephemeral });
    }
    pending.delete(token);
    if (action === 'qcbrand_cancel') return interaction.update({ content: 'Podgląd anulowany. Oryginalne zdjęcie nie zostało zmienione.', components: [] });
    if (action === 'qcbrand_approve') return interaction.update({ content: 'Wynik QC Photo Branding został zatwierdzony. Oryginalne zdjęcie źródłowe pozostaje nienaruszone.', components: [] });
    return interaction.reply({ content: 'Nieznana akcja.', flags: MessageFlags.Ephemeral });
  },
};
