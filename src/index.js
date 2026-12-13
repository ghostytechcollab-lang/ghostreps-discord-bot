'use strict';

const fs = require('fs');
const path = require('path');
const { Client, Collection, GatewayIntentBits, Partials } = require('discord.js');
const { config, validateConfig } = require('./config');
const { getDb, closeDb } = require('./database/db');
const { runMigrations } = require('./database/migrations');
const { logger } = require('./utils/logger');

function loadCommands(client) {
  client.commands = new Collection();
  const commandsDir = path.join(__dirname, 'commands');
  const files = fs.readdirSync(commandsDir).filter((f) => f.endsWith('.js'));

  for (const file of files) {
    const cmd = require(path.join(commandsDir, file));
    if (cmd && cmd.data && cmd.data.name) {
      client.commands.set(cmd.data.name, cmd);
    }
  }
  logger.info('BOOT', `Zaladowano komendy: ${[...client.commands.keys()].join(', ')}`);
}

function loadEvents(client) {
  const eventsDir = path.join(__dirname, 'events');
  const files = fs.readdirSync(eventsDir).filter((f) => f.endsWith('.js'));

  for (const file of files) {
    const evt = require(path.join(eventsDir, file));
    if (!evt || !evt.name || typeof evt.execute !== 'function') continue;

    if (evt.once) {
      client.once(evt.name, (...args) => evt.execute(...args, client));
    } else {
      client.on(evt.name, (...args) => evt.execute(...args, client));
    }
  }
  logger.info('BOOT', `Zaladowano zdarzenia z katalogu events (${files.length} plikow)`);
}

function registerGlobalErrorHandlers(client) {
  process.on('unhandledRejection', (reason) => {
    logger.error('PROCESS', 'Nieobsluzony blad Promise (unhandledRejection)', {
      reason: reason instanceof Error ? reason.message : String(reason),
    });
  });

  process.on('uncaughtException', (err) => {
    logger.error('PROCESS', 'Krytyczny wyjatek (uncaughtException)', {
      error: err.message,
    });
  });

  if (client) {
    client.on('error', (err) => {
      logger.error('DISCORD_CLIENT', 'Blad klienta discord.js', { error: err.message });
    });
    client.on('warn', (msg) => {
      logger.warn('DISCORD_CLIENT', msg);
    });
  }

  const shutdown = (signal) => {
    logger.info('SHUTDOWN', `Otrzymano sygnal ${signal}, zamykanie bota...`);
    try {
      if (client) client.destroy();
    } catch (_) {}
    closeDb();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

async function main() {
  logger.info('BOOT', 'Uruchamianie Repscore Discord Bot...', {
    nodeVersion: process.version,
    logLevel: config.logLevel,
  });

  validateConfig({ requireDiscord: true, requireApi: true });

  const db = getDb();
  runMigrations(db);

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.MessageContent,
    ],
    partials: [Partials.Channel, Partials.Message],
  });

  registerGlobalErrorHandlers(client);
  loadCommands(client);
  loadEvents(client);

  await client.login(config.discordToken);
}

main().catch((err) => {
  logger.error('BOOT', 'Blad krytyczny podczas startu bota', {
    error: err.message,
    stack: err.stack,
    name: err.name,
  });

  console.error('BOOT STACK TRACE:', err);
  process.exit(1);
});