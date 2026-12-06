'use strict';

const path = require('path');
require('dotenv').config();

function parseIntEnv(name, fallback, min = 0) {
  const raw = process.env[name];
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return fallback;
  }
  const parsed = Number.parseInt(String(raw).trim(), 10);
  if (!Number.isFinite(parsed) || parsed < min) {
    return fallback;
  }
  return parsed;
}

const config = {
  discordToken: (process.env.DISCORD_TOKEN || '').trim(),
  discordClientId: (process.env.DISCORD_CLIENT_ID || '').trim(),
  repsApiKey: (process.env.REPSAPI_KEY || '').trim(),
  repsApiBaseUrl: (process.env.REPSAPI_BASE_URL || 'https://repsapi.pl').trim().replace(/\/+$/, ''),
  repsApiTimeoutMs: parseIntEnv('REPSAPI_TIMEOUT_MS', 12000, 1000),
  repsApiMaxRetries: parseIntEnv('REPSAPI_MAX_RETRIES', 3, 0),
  repsApiRetryBaseMs: parseIntEnv('REPSAPI_RETRY_BASE_MS', 800, 100),
  repsApiRateLimitMax: parseIntEnv('REPSAPI_RATE_LIMIT_MAX', 10, 1),
  repsApiRateLimitWindowMs: parseIntEnv('REPSAPI_RATE_LIMIT_WINDOW_MS', 10000, 1000),
  queueConcurrency: parseIntEnv('QUEUE_CONCURRENCY', 3, 1),
  userCooldownMs: parseIntEnv('USER_COOLDOWN_MS', 5000, 0),
  cacheTtlMs: parseIntEnv('CACHE_TTL_MS', 3600000, 1000),
  defaultDuplicateTtlHours: parseIntEnv('DEFAULT_DUPLICATE_TTL_HOURS', 24, 0),
  maxCustomAgentsPerGuild: parseIntEnv('MAX_CUSTOM_AGENTS_PER_GUILD', 25, 1),
  dbPath: path.resolve(process.cwd(), (process.env.DB_PATH || './data/repscore.db').trim()),
  logLevel: (process.env.LOG_LEVEL || 'INFO').trim().toUpperCase(),
  defaultEmbedColor: '#2563EB',
  brandName: 'Repscore.eu',
  docsUrl: 'https://repsapi.pl/docs',
};

function validateConfig(options = { requireDiscord: true, requireApi: true }) {
  const missing = [];
  if (options.requireDiscord) {
    if (!config.discordToken) missing.push('DISCORD_TOKEN');
    if (!config.discordClientId) missing.push('DISCORD_CLIENT_ID');
  }
  if (options.requireApi) {
    if (!config.repsApiKey) missing.push('REPSAPI_KEY');
  }
  if (missing.length > 0) {
    throw new Error(`Brak wymaganych zmiennych srodowiskowych w .env: ${missing.join(', ')}`);
  }
}

module.exports = {
  config,
  validateConfig,
};
