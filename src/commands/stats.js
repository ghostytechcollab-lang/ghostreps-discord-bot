'use strict';

const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { renderStatsSection } = require('../panel/sections/statsSection');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('stats')
    .setDescription('Pokazuje statystyki QC i wykrytych linkow dla tego serwera')
    .addStringOption((opt) =>
      opt
        .setName('zakres')
        .setDescription('Zakres czasowy statystyk')
        .setRequired(false)
        .addChoices(
          { name: 'Ostatnie 24h', value: '24h' },
          { name: 'Ostatnie 7 dni', value: '7d' },
          { name: 'Ostatnie 30 dni', value: '30d' },
          { name: 'Calosc', value: 'all' }
        )
    )
    .setDMPermission(false),

  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guildId) {
      return interaction.reply({
        content: 'Komenda `/stats` dziala tylko na serwerze.',
        flags: MessageFlags.Ephemeral,
      });
    }
    const tf = interaction.options.getString('zakres') || '7d';
    const payload = renderStatsSection(interaction.guildId, 'standalone', tf, false);
    return interaction.reply({
      ...payload,
      flags: MessageFlags.Ephemeral,
    });
  },
};
