'use strict';

const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { deliverTrackingResultToUser } = require('../services/trackingService');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('tracking')
    .setDescription('Sprawdź status swojej paczki / Check your parcel tracking status')
    .setDMPermission(false)
    .addStringOption((opt) =>
      opt
        .setName('numer')
        .setDescription('Numer przesyłki (np. YT2530998211074512)')
        .setRequired(true)
        .setMinLength(4)
        .setMaxLength(64)
    ),
  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guildId) {
      return interaction.reply({
        content: 'Komenda `/tracking` działa wyłącznie na serwerach Discord.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const num = interaction.options.getString('numer', true);
    return deliverTrackingResultToUser(interaction, num);
  },
};
