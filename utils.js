const { PermissionFlagsBits: P } = require('discord.js');
const { getSettings } = require('./db');

/** Błąd, którego treść pokazujemy użytkownikowi. */
class UserError extends Error {}

const isAdmin = (member) =>
  member.permissions.has(P.Administrator)
  || getSettings(member.guild.id).admin_roles.some((id) => member.roles.cache.has(id));

const isMod = (member) =>
  isAdmin(member) || getSettings(member.guild.id).mod_roles.some((id) => member.roles.cache.has(id));

function requireAdmin(i) {
  if (!isAdmin(i.member)) throw new UserError('Ta funkcja jest tylko dla administratorów.');
}

function requireMod(i) {
  if (!isMod(i.member)) throw new UserError('Ta funkcja jest tylko dla moderatorów.');
}

function parseColor(input, fallback) {
  if (!input?.trim()) return fallback;
  const match = /^#?([0-9a-f]{6})$/i.exec(input.trim());
  if (!match) throw new UserError('Kolor musi być w formacie HEX, np. `#3498DB`.');
  return parseInt(match[1], 16);
}

function parseImage(input) {
  const value = input?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href;
  } catch { /* obsłużone niżej */ }
  throw new UserError('Obrazek musi być poprawnym linkiem zaczynającym się od `https://`.');
}

const UNITS = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
const MAX_TIMEOUT = 28 * UNITS.d;

function parseDuration(input) {
  const text = input.toLowerCase().replace(/\s+/g, '');
  if (!/^(\d+[smhd])+$/.test(text)) throw new UserError('Niepoprawny czas. Przykłady: `10m`, `2h`, `7d`, `1d12h`.');
  let ms = 0;
  for (const [, amount, unit] of text.matchAll(/(\d+)([smhd])/g)) ms += Number(amount) * UNITS[unit];
  if (ms < 10_000 || ms > MAX_TIMEOUT) throw new UserError('Czas musi wynosić od 10 sekund do 28 dni.');
  // Mały margines, żeby różnica zegarów nie przekroczyła limitu Discorda.
  return { ms: Math.min(ms, MAX_TIMEOUT - 60_000), label: text };
}

function checkChannel(channel, member) {
  const needed = [P.ViewChannel, P.SendMessages, P.EmbedLinks, P.AttachFiles];
  if (!channel.permissionsFor(channel.guild.members.me)?.has(needed)) {
    throw new UserError(`Nie mam uprawnień do pisania na ${channel} (Wyświetlanie, Wysyłanie, Osadzanie linków, Załączniki).`);
  }
  if (member && !channel.permissionsFor(member)?.has([P.ViewChannel, P.SendMessages])) {
    throw new UserError(`Nie masz dostępu do pisania na ${channel}.`);
  }
}

/** Wysyła wpis na kanał logów. Zwraca false, jeśli się nie udało. */
async function sendLog(guild, payload) {
  const id = getSettings(guild.id).log_channel;
  if (!id) return false;
  try {
    const channel = await guild.channels.fetch(id);
    await channel.send({ ...payload, allowedMentions: { parse: [] } });
    return true;
  } catch (error) {
    console.error(`Nie udało się zapisać logu na serwerze ${guild.id}:`, error.message);
    return false;
  }
}

module.exports = {
  UserError, isAdmin, isMod, requireAdmin, requireMod,
  parseColor, parseImage, parseDuration, checkChannel, sendLog,
};
