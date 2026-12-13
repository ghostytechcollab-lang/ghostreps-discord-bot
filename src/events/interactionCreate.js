'use strict';

const { MessageFlags } = require('discord.js');
const { handlePanelComponent, handlePanelModal } = require('../panel/panelManager');
const {
  getGallerySession,
  deleteGallerySession,
  renderGalleryMessagePayload,
} = require('../services/galleryService');
const {
  buildTrackingInputModal,
  deliverTrackingResultToUser,
  handleEstimateShippingButton,
} = require('../services/trackingService');
const { logger } = require('../utils/logger');
const qcBrandingCommand = require('../commands/qc_branding');
const communityFeatures = require('../services/communityFeatures');

async function handleGalleryInteraction(interaction) {
  const parts = interaction.customId.split(':');
  const action = parts[0];
  const galleryId = parts[1];

  const session = getGallerySession(galleryId);
  if (!session) {
    return interaction.reply({
      content: 'Ta sesja galerii wygasla lub nie istnieje.',
      flags: MessageFlags.Ephemeral,
    });
  }

  if (session.userId !== interaction.user.id) {
    return interaction.reply({
      content: 'Tylko autor zapytania moze sterowac ta galeria.',
      flags: MessageFlags.Ephemeral,
    });
  }

  if (action === 'qc_gallery_open') {
    const payload = renderGalleryMessagePayload(session);
    return interaction.reply({
      ...payload,
      flags: MessageFlags.Ephemeral,
    });
  }

  if (action === 'qc_gallery_prev') {
    session.currentIndex = Math.max(0, session.currentIndex - 1);
    return interaction.update(renderGalleryMessagePayload(session));
  }

  if (action === 'qc_gallery_next') {
    session.currentIndex = Math.min(Math.max(0, session.photos.length - 1), session.currentIndex + 1);
    return interaction.update(renderGalleryMessagePayload(session));
  }

  if (action === 'qc_gallery_fmt') {
    session.useJpgFallback = !session.useJpgFallback;
    return interaction.update(renderGalleryMessagePayload(session));
  }

  if (action === 'qc_gallery_close') {
    deleteGallerySession(galleryId);
    return interaction.update({
      content: 'Galeria zostala zamknieta.',
      embeds: [],
      components: [],
    });
  }

  if (action === 'qc_gallery_batch') {
    const targetIdx = Number.parseInt((interaction.values && interaction.values[0]) || '0', 10);
    if (Number.isFinite(targetIdx) && targetIdx >= 0 && targetIdx < session.photos.length) {
      session.currentIndex = targetIdx;
    }
    return interaction.update(renderGalleryMessagePayload(session));
  }

  return interaction.reply({
    content: 'Nieznana akcja galerii.',
    flags: MessageFlags.Ephemeral,
  });
}

module.exports = {
  name: 'interactionCreate',
  once: false,
  async execute(interaction, client) {
    try {
      if (interaction.isChatInputCommand()) {
        const command = client.commands.get(interaction.commandName);
        if (['moderation_panel','verify_panel','welcome_panel'].includes(interaction.commandName) && !require('../utils/permissions').hasAdminOrManageGuild(interaction.member)) {
          return interaction.reply({ content: 'Brak uprawnień do panelu administracyjnego.', ephemeral: true });
        }
        if (!command) {
          return interaction.reply({
            content: 'Nieznana komenda.',
            flags: MessageFlags.Ephemeral,
          });
        }
        await command.execute(interaction, client);
        return;
      }

      if (interaction.isModalSubmit()) {
        if (interaction.customId.startsWith('mod:') || interaction.customId.startsWith('verify:') || interaction.customId.startsWith('welcome:')) return communityFeatures.modalSubmit(interaction);
        if (interaction.customId.startsWith('trk_modal_submit:')) {
          if (!interaction.inGuild() || !interaction.guildId) {
            return interaction.reply({
              content: 'Dostępne tylko na serwerze.',
              flags: MessageFlags.Ephemeral,
            });
          }
          const num = interaction.fields.getTextInputValue('tracking_number_input');
          return deliverTrackingResultToUser(interaction, num);
        }
        if (interaction.customId.startsWith('pnl_modal_')) {
          await handlePanelModal(interaction);
        }
        return;
      }

      if (interaction.isMessageComponent()) {
        if (interaction.customId.startsWith('mod:') || interaction.customId.startsWith('verify:') || interaction.customId.startsWith('welcome:') || interaction.customId.startsWith('embed:')) return communityFeatures.component(interaction);
        if (interaction.customId.startsWith('qcbrand_')) {
          return qcBrandingCommand.handleComponent(interaction);
        }
        if (interaction.customId.startsWith('trk_open_modal:')) {
          if (!interaction.inGuild() || !interaction.guildId) {
            return interaction.reply({
              content: 'Dostępne tylko na serwerze.',
              flags: MessageFlags.Ephemeral,
            });
          }
          return interaction.showModal(buildTrackingInputModal(interaction.guildId));
        }

        if (interaction.customId.startsWith('trk_estimate:')) {
          return handleEstimateShippingButton(interaction);
        }

        if (interaction.customId.startsWith('pnl_')) {
          await handlePanelComponent(interaction);
          return;
        }
        if (interaction.customId.startsWith('qc_gallery_')) {
          await handleGalleryInteraction(interaction);
          return;
        }
      }
    } catch (err) {
      logger.error('INTERACTION', 'Blad podczas obslugi interakcji', {
        customId: interaction.customId || null,
        commandName: interaction.commandName || null,
        error: err.message,
      });

      if (!interaction.replied && !interaction.deferred) {
        await interaction
          .reply({
            content: 'Wystapil blad podczas przetwarzania interakcji.',
            flags: MessageFlags.Ephemeral,
          })
          .catch(() => null);
      }
    }
  },
};
