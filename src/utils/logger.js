'use strict';

const fs = require('fs');
const path = require('path');

const LEVELS = {
  DEBUG: 10,
  INFO: 20,
  WARN: 30,
  ERROR: 40,
};

let currentLevelName = (process.env.LOG_LEVEL || 'INFO').toUpperCase();
if (!LEVELS[currentLevelName]) {
  currentLevelName = 'INFO';
}

const logsDir = path.resolve(process.cwd(), 'logs');
const logFilePath = path.join(logsDir, 'repscore-bot.log');

function ensureLogDir() {
  try {
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }
  } catch (_) {
    // Ignoruj blad katalogu logow jesli system plikow jest tylko do odczytu
  }
}

function sanitizeMeta(meta) {
  if (!meta || typeof meta !== 'object') {
    return meta;
  }
  const secretKeys = ['token', 'discordToken', 'repsApiKey', 'apiKey', 'authorization', 'password', 'secret'];
  const clone = Array.isArray(meta) ? [] : {};
  for (const [k, v] of Object.entries(meta)) {
    if (secretKeys.some((s) => k.toLowerCase().includes(s.toLowerCase()))) {
      clone[k] = '[REDACTED]';
    } else if (v instanceof Error) {
      clone[k] = { name: v.name, message: v.message };
    } else if (v && typeof v === 'object') {
      clone[k] = sanitizeMeta(v);
    } else {
      clone[k] = v;
    }
  }
  return clone;
}

function formatMessage(level, category, message, meta) {
  const ts = new Date().toISOString();
  const safeMeta = meta !== undefined ? sanitizeMeta(meta) : undefined;
  const metaStr = safeMeta !== undefined ? ` ${JSON.stringify(safeMeta)}` : '';
  return `[${ts}] [${level}] [${category}] ${message}${metaStr}`;
}

function writeLog(level, category, message, meta) {
  if ((LEVELS[level] || 20) < (LEVELS[currentLevelName] || 20)) {
    return;
  }
  const line = formatMessage(level, category, message, meta);
  if (level === 'ERROR') {
    console.error(line);
  } else if (level === 'WARN') {
    console.warn(line);
  } else {
    console.log(line);
  }

  ensureLogDir();
  try {
    fs.appendFileSync(logFilePath, `${line}\n`, 'utf8');
  } catch (_) {
    // Bezpieczne obejscie problemow z zapisem pliku logu
  }
}

function setLogLevel(levelName) {
  const upper = String(levelName || '').toUpperCase();
  if (LEVELS[upper]) {
    currentLevelName = upper;
  }
}

const logger = {
  debug: (category, message, meta) => writeLog('DEBUG', category, message, meta),
  info: (category, message, meta) => writeLog('INFO', category, message, meta),
  warn: (category, message, meta) => writeLog('WARN', category, message, meta),
  error: (category, message, meta) => writeLog('ERROR', category, message, meta),
  setLogLevel,
};

module.exports = { logger };
