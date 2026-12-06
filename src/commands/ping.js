'use strict';

const { SlashCommandBuilder, MessageFlags } = require('discord.js');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ping')
    .setDescription('Sprawdza opoznienie bota i polaczenia z Discord Gateway'),

  async execute(interaction) {
    const sent = await interaction.reply({
      content: 'Sprawdzam latencje...',
      flags: MessageFlags.Ephemeral,
      fetchReply: true,
    });
    const roundtripMs = sent.createdTimestamp - interaction.createdTimestamp;
    const wsPing = Math.round(interaction.client.ws.ping);

    return interaction.editReply({
      content: `🏓 Pong! Czas odpowiedzi: **${roundtripMs} ms** | WebSocket ping: **${wsPing >= 0 ? `${wsPing} ms` : 'N/A'}**.`,
    });
  },
};
