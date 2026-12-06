'use strict';

const fs = require('fs');
const path = require('path');
const { REST, Routes } = require('discord.js');
const { config, validateConfig } = require('./config');
const { logger } = require('./utils/logger');

async function deployCommands() {
  validateConfig({ requireDiscord: true, requireApi: false });

  const commandsPath = path.join(__dirname, 'commands');
  const commandFiles = fs
    .readdirSync(commandsPath)
    .filter((file) => file.endsWith('.js'));

  const commandsPayload = [];
  for (const file of commandFiles) {
    const cmd = require(path.join(commandsPath, file));
    if (cmd && cmd.data && typeof cmd.data.toJSON === 'function') {
      commandsPayload.push(cmd.data.toJSON());
    }
  }

  const rest = new REST({ version: '10' }).setToken(config.discordToken);

  logger.info('DEPLOY', `Rejestrowanie ${commandsPayload.length} komend slash dla aplikacji ${config.discordClientId}`);
  const data = await rest.put(
    Routes.applicationCommands(config.discordClientId),
    { body: commandsPayload }
  );

  logger.info('DEPLOY', `Pomyslnie zarejestrowano ${Array.isArray(data) ? data.length : commandsPayload.length} komend slash.`);
}

deployCommands().catch((err) => {
  logger.error('DEPLOY', 'Blad podczas rejestracji komend slash', { error: err.message });
  process.exitCode = 1;
});
