const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Database = require('better-sqlite3');

const file = path.resolve(process.env.DB_PATH || './data/bot.db');
fs.mkdirSync(path.dirname(file), { recursive: true });

const db = new Database(file);
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  guild_id TEXT PRIMARY KEY,
  brand TEXT,
  log_channel TEXT,
  mod_roles TEXT NOT NULL DEFAULT '[]',
  admin_roles TEXT NOT NULL DEFAULT '[]',
  welcome_channel TEXT,
  welcome_title TEXT,
  welcome_text TEXT,
  welcome_color TEXT,
  welcome_image TEXT
);
CREATE TABLE IF NOT EXISTS cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  mod_id TEXT NOT NULL,
  type TEXT NOT NULL,
  reason TEXT NOT NULL,
  duration TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS cases_user ON cases (guild_id, user_id);
CREATE TABLE IF NOT EXISTS verify_panels (
  message_id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  role_id TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ticket_panels (
  message_id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  staff_role_id TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  channel_id TEXT,
  author_id TEXT NOT NULL,
  type TEXT NOT NULL,
  staff_role_id TEXT NOT NULL,
  claimed_by TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_ticket ON tickets (guild_id, author_id) WHERE status = 'open';
CREATE TABLE IF NOT EXISTS pending (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  data TEXT NOT NULL,
  expires INTEGER NOT NULL
);
`);

const COLUMNS = new Set(['brand', 'log_channel', 'mod_roles', 'admin_roles', 'welcome_channel',
  'welcome_title', 'welcome_text', 'welcome_color', 'welcome_image']);

function getSettings(guildId) {
  const row = db.prepare('SELECT * FROM settings WHERE guild_id = ?').get(guildId) || { guild_id: guildId };
  return { ...row, mod_roles: JSON.parse(row.mod_roles || '[]'), admin_roles: JSON.parse(row.admin_roles || '[]') };
}

function setSettings(guildId, values) {
  db.prepare('INSERT OR IGNORE INTO settings (guild_id) VALUES (?)').run(guildId);
  for (const [key, value] of Object.entries(values)) {
    if (!COLUMNS.has(key)) throw new Error(`Nieznane ustawienie: ${key}`);
    const stored = Array.isArray(value) ? JSON.stringify(value) : value;
    db.prepare(`UPDATE settings SET ${key} = ? WHERE guild_id = ?`).run(stored, guildId);
  }
}

// Dane tymczasowe (potwierdzenia, szkice, captcha) trzymane w bazie, więc przetrwają restart.
function createPending(i, kind, data, minutes = 15) {
  db.prepare('DELETE FROM pending WHERE expires < ?').run(Date.now());
  const id = crypto.randomBytes(8).toString('hex');
  db.prepare('INSERT INTO pending VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, i.guildId, i.user.id, kind, JSON.stringify(data), Date.now() + minutes * 60_000);
  return id;
}

function getPending(i, id, kind) {
  const row = db.prepare('SELECT * FROM pending WHERE id = ? AND guild_id = ? AND user_id = ? AND kind = ? AND expires > ?')
    .get(id, i.guildId, i.user.id, kind, Date.now());
  return row ? JSON.parse(row.data) : null;
}

function updatePending(id, data) {
  db.prepare('UPDATE pending SET data = ? WHERE id = ?').run(JSON.stringify(data), id);
}

function deletePending(id) {
  db.prepare('DELETE FROM pending WHERE id = ?').run(id);
}

module.exports = { db, getSettings, setSettings, createPending, getPending, updatePending, deletePending };
