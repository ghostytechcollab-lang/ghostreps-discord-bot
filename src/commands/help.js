'use strict';

const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { config } = require('../config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('help')
    .setDescription('Wyswietla informacje o komendach i dzialaniu bota Repscore.eu'),

  async execute(interaction) {
    const embed = new EmbedBuilder()
      .setColor(config.defaultEmbedColor)
      .setTitle('Repscore.eu Discord Bot — Pomoc')
      .setDescription(
        'Wieloserwerowy bot do sprawdzania zdjec QC (Weidian, Taobao, 1688 oraz agenci). Pelna konfiguracja odbywa sie na Discordzie.'
      )
      .addFields(
        {
          name: 'Komendy',
          value: [
            '`/panel` — Panel konfiguracyjny (Manage Server / Administrator)',
            '`/stats [zakres]` — Statystyki serwera (24h, 7d, 30d, all)',
            '`/help` — Ta pomoc',
            '`/ping` — Latencja bota i API Discord',
          ].join('\n'),
          inline: false,
        },
        {
          name: 'Jak dziala wykrywanie?',
          value:
            'Bot analizuje wiadomosci w skonfigurowanych kanalach nasluchujacych, wyodrebnia platforme oraz ID produktu (z linkow bezposrednich lub agentow) i pobiera dane QC z RepsAPI.',
          inline: false,
        }
      )
      .setFooter({ text: `Repscore.eu • Dokumentacja API: ${config.docsUrl}` });

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};
