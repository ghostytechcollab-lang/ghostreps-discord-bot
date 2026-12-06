'use strict';

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { config } = require('../config');
const { logger } = require('../utils/logger');

let dbInstance = null;

function getDb() {
  if (dbInstance) {
    return dbInstance;
  }

  const dir = path.dirname(config.dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new Database(config.dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  dbInstance = db;
  logger.info('DATABASE', 'Polaczono z baza SQLite', { dbPath: config.dbPath });
  return dbInstance;
}

function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
    logger.info('DATABASE', 'Polaczenie z baza SQLite zostalo zamkniete');
  }
}

module.exports = {
  getDb,
  closeDb,
};
