'use strict';

const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const { openPanelCommand } = require('../panel/panelManager');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('panel')
    .setDescription('Otwiera wielosekcyjny panel konfiguracji bota Repscore.eu (tylko dla administracji)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false),

  async execute(interaction) {
    await openPanelCommand(interaction);
  },
};
