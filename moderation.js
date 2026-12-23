const {
  ButtonStyle, InteractionContextType, MessageFlags, PermissionFlagsBits: P, SlashCommandBuilder,
} = require('discord.js');
const database = require('../db');
const ui = require('../ui');
const { UserError, isMod, requireMod, parseDuration, sendLog } = require('../utils');

const { db } = database;

const TYPES = {
  ban: { emoji: '🔨', name: 'Ban', done: 'zbanowany', color: ui.COLORS.error, perm: P.BanMembers },
  unban: { emoji: '🔓', name: 'Unban', done: 'odbanowany', color: ui.COLORS.success, perm: P.BanMembers },
  kick: { emoji: '👢', name: 'Kick', done: 'wyrzucony', color: ui.COLORS.error, perm: P.KickMembers },
  mute: { emoji: '🔇', name: 'Mute', done: 'wyciszony', color: ui.COLORS.warn, perm: P.ModerateMembers },
  unmute: { emoji: '🔊', name: 'Unmute', done: 'odciszony', color: ui.COLORS.success, perm: P.ModerateMembers },
  warn: { emoji: '⚠️', name: 'Warn', done: 'ostrzeżony', color: ui.COLORS.warn },
};

const userOption = (o) => o.setName('użytkownik').setDescription('Użytkownik').setRequired(true);
const reasonOption = (o) => o.setName('powód').setDescription('Powód').setRequired(true).setMaxLength(400);
const command = (name, description) =>
  new SlashCommandBuilder().setName(name).setDescription(description).setContexts(InteractionContextType.Guild);

const commands = [
  command('ban', 'Zbanuj użytkownika').addUserOption(userOption).addStringOption(reasonOption)
    .addIntegerOption((o) => o.setName('usuń_wiadomości').setDescription('Usuń wiadomości z okresu').addChoices(
      { name: 'Nie usuwaj', value: 0 }, { name: 'Ostatnia godzina', value: 3600 },
      { name: 'Ostatnie 24 godziny', value: 86400 }, { name: 'Ostatnie 3 dni', value: 259200 },
      { name: 'Ostatnie 7 dni', value: 604800 })),
  command('unban', 'Odbanuj użytkownika')
    .addStringOption((o) => o.setName('użytkownik').setDescription('Wybierz z listy lub wklej ID').setRequired(true).setAutocomplete(true))
    .addStringOption(reasonOption),
  command('mute', 'Wycisz użytkownika (timeout)').addUserOption(userOption)
    .addStringOption((o) => o.setName('czas').setDescription('np. 10m, 2h, 7d (max 28d)').setRequired(true))
    .addStringOption(reasonOption),
  command('unmute', 'Zdejmij wyciszenie').addUserOption(userOption).addStringOption(reasonOption),
  command('moderator-panel', 'Panel moderacyjny użytkownika').addUserOption(userOption),
];

/** Sprawdza hierarchię i uprawnienia. Zwraca członka serwera (lub null). */
async function checkTarget(guild, actor, user, type) {
  if (!isMod(actor)) throw new UserError('Ta funkcja jest tylko dla moderatorów.');
  const me = guild.members.me;
  const { perm, name } = TYPES[type];
  if (perm && !me.permissions.has(perm)) throw new UserError(`Brakuje mi uprawnienia potrzebnego do akcji ${name}.`);
  if (user.id === actor.id) throw new UserError('Nie możesz ukarać samego siebie.');
  if (user.id === me.id) throw new UserError('Nie mogę wykonać tej akcji na sobie.');
  if (user.id === guild.ownerId) throw new UserError('Nie można ukarać właściciela serwera.');

  const member = await guild.members.fetch(user.id).catch((error) => {
    if (error.code === 10007 || error.code === 10013) return null;
    throw error;
  });
  if (!member) {
    if (type === 'ban' || type === 'unban') return null;
    throw new UserError('Tego użytkownika nie ma na serwerze.');
  }
  if (actor.id !== guild.ownerId && member.roles.highest.comparePositionTo(actor.roles.highest) >= 0) {
    throw new UserError('Nie możesz ukarać osoby z wyższą lub równą rolą.');
  }
  if (type !== 'warn' && member.roles.highest.comparePositionTo(me.roles.highest) >= 0) {
    throw new UserError('Rola tej osoby jest wyższa lub równa mojej. Przesuń moją rolę wyżej.');
  }
  if ((type === 'mute' || type === 'unmute') && member.permissions.has(P.Administrator)) {
    throw new UserError('Discord nie pozwala wyciszać administratorów.');
  }
  return member;
}

async function execute(guild, actor, user, type, { reason, duration, deleteSeconds = 0 }) {
  reason = reason.trim();
  if (!reason) throw new UserError('Powód jest wymagany.');
  const time = type === 'mute' ? parseDuration(duration) : null;
  const member = await checkTarget(guild, actor, user, type);
  const info = TYPES[type];
  const audit = `${actor.user.tag}: ${reason}`.slice(0, 512);

  if (type === 'unmute' && !member.isCommunicationDisabled()) throw new UserError('Ta osoba nie jest wyciszona.');
  if (type === 'unban') {
    await guild.bans.fetch({ user: user.id, force: true }).catch((error) => {
      if (error.code === 10026) throw new UserError('Ten użytkownik nie ma bana.');
      throw error;
    });
  }

  const dm = () => user.send({ embeds: [ui.embed(guild, {
    color: info.color,
    heading: ui.title(guild, info.emoji, info.name),
    text: ui.quote(`• 📌 × Zostałeś **${info.done}** na serwerze **${guild.name}**\n• 📝 × Powód: ${reason}`
      + (time ? `\n• ⏱️ × Czas: ${time.label}` : '')),
    timestamp: true,
  })] }).then(() => true, () => false);

  // Przed banem i kickiem wysyłamy DM najpierw, bo później bot może nie mieć jak.
  const before = type === 'ban' || type === 'kick';
  let delivered = before && member ? await dm() : false;

  if (type === 'ban') await guild.bans.create(user.id, { reason: audit, deleteMessageSeconds: deleteSeconds });
  if (type === 'unban') await guild.bans.remove(user.id, audit);
  if (type === 'kick') await member.kick(audit);
  if (type === 'mute') await member.timeout(time.ms, audit);
  if (type === 'unmute') await member.timeout(null, audit);
  if (!before && member) delivered = await dm();

  const { lastInsertRowid } = db.prepare(
    'INSERT INTO cases (guild_id, user_id, mod_id, type, reason, duration, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(guild.id, user.id, actor.id, type, reason, time?.label ?? null, Date.now());

  const logged = await sendLog(guild, { embeds: [ui.embed(guild, {
    color: info.color,
    heading: ui.title(guild, info.emoji, `${info.name} #${lastInsertRowid}`),
    text: ui.quote(`• 👤 × Użytkownik: <@${user.id}> (\`${user.id}\`)\n• 🛡️ × Moderator: <@${actor.id}>\n• 📝 × Powód: ${reason}`
      + (time ? `\n• ⏱️ × Czas: ${time.label}` : '')),
    footer: 'Logi moderacji',
    timestamp: true,
  })] });

  return `<@${user.id}> został **${info.done}** (#${lastInsertRowid}).`
    + (delivered ? '' : '\n📭 Nie wysłano wiadomości prywatnej.')
    + (logged ? '' : '\n⚠️ Brak wpisu w logach, sprawdź `/ustawienia`.');
}

async function panel(guild, user) {
  const member = await guild.members.fetch({ user: user.id, force: true }).catch(() => null);
  const history = db.prepare('SELECT * FROM cases WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT 8').all(guild.id, user.id);
  const total = db.prepare('SELECT COUNT(*) AS n FROM cases WHERE guild_id = ? AND user_id = ?').get(guild.id, user.id).n;
  const stamp = (ms) => `<t:${Math.floor(ms / 1000)}:d>`;
  const roles = member?.roles.cache.filter((r) => r.id !== guild.id).map(String).slice(0, 15).join(' ') || '*brak*';

  const info = [
    `• 👤 × ${user} (\`${user.id}\`)`,
    `• 📅 × Konto od: ${stamp(user.createdTimestamp)}`,
    member ? `• 📥 × Na serwerze od: ${stamp(member.joinedTimestamp)}` : '• 🚪 × Poza serwerem',
    `• 🎭 × Role: ${roles}`,
  ];
  if (member?.isCommunicationDisabled()) {
    info.push(`• 🔇 × Wyciszony do <t:${Math.floor(member.communicationDisabledUntilTimestamp / 1000)}:f>`);
  }

  const lines = history.map((c) => {
    const reason = c.reason.length > 100 ? `${c.reason.slice(0, 100)}…` : c.reason;
    return `${TYPES[c.type].emoji} **#${c.id} ${TYPES[c.type].name}** ${stamp(c.created_at)} <@${c.mod_id}>${c.duration ? ` (${c.duration})` : ''}\n└ ${reason}`;
  });

  const button = (type, style) => ui.button(`mod:act:${type}:${user.id}`, TYPES[type].name, TYPES[type].emoji, style);
  return {
    embeds: [ui.embed(guild, {
      heading: ui.title(guild, '🛡️', 'Panel moderatora'),
      text: `${ui.quote(info.join('\n'))}\n\n📋 **Historia kar (${total}):**\n${lines.join('\n') || '*Czysta kartoteka*'}`,
      footer: 'Panel moderatora',
      timestamp: true,
    }).setThumbnail(user.displayAvatarURL({ size: 256 }))],
    components: [
      ui.row(button('ban', ButtonStyle.Danger), button('kick', ButtonStyle.Danger), button('warn', ButtonStyle.Secondary)),
      ui.row(button('mute', ButtonStyle.Primary), button('unmute', ButtonStyle.Success)),
    ],
  };
}

async function onCommand(i) {
  requireMod(i);
  const name = i.commandName;

  if (name === 'moderator-panel') {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    return i.editReply(await panel(i.guild, i.options.getUser('użytkownik', true)));
  }

  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const reason = i.options.getString('powód', true);

  let user;
  if (name === 'unban') {
    const id = i.options.getString('użytkownik', true).trim();
    if (!/^\d{17,20}$/.test(id)) throw new UserError('Wybierz osobę z listy lub podaj poprawne ID.');
    user = await i.client.users.fetch(id);
  } else {
    user = i.options.getUser('użytkownik', true);
  }

  if (name === 'ban') {
    parseReason(reason);
    await checkTarget(i.guild, i.member, user, 'ban');
    const id = database.createPending(i, 'ban', {
      userId: user.id, reason, deleteSeconds: i.options.getInteger('usuń_wiadomości') ?? 0,
    }, 5);
    return i.editReply({
      embeds: [ui.embed(i.guild, {
        color: ui.COLORS.error,
        heading: ui.title(i.guild, '🔨', 'Potwierdź bana'),
        text: ui.quote(`• 👤 × ${user}\n• 📝 × ${reason}`),
      })],
      components: [ui.row(
        ui.button(`mod:ban:${id}`, 'Potwierdź', '🔨', ButtonStyle.Danger),
        ui.button(`mod:cancel:${id}`, 'Anuluj', '✖️'),
      )],
    });
  }

  const result = await execute(i.guild, i.member, user, name, { reason, duration: i.options.getString('czas') });
  return ui.ok(i, result);
}

function parseReason(reason) {
  if (!reason.trim()) throw new UserError('Powód jest wymagany.');
}

async function onComponent(i, [, action, a, b]) {
  requireMod(i);

  if (action === 'cancel') {
    database.deletePending(a);
    return i.update({ embeds: [ui.notice('❌ Anulowano.')], components: [] });
  }

  if (action === 'ban') {
    const data = database.getPending(i, a, 'ban');
    if (!data) throw new UserError('Potwierdzenie wygasło. Użyj ponownie `/ban`.');
    database.deletePending(a);
    await i.deferUpdate();
    const user = await i.client.users.fetch(data.userId);
    const result = await execute(i.guild, i.member, user, 'ban', data);
    return i.editReply({ embeds: [ui.notice(`✅ ${result}`, ui.COLORS.success)], components: [] });
  }

  // Przyciski panelu: a = typ akcji, b = ID użytkownika
  if (action === 'act') {
    const fields = [{ id: 'reason', label: 'Powód', long: true, required: true }];
    if (a === 'mute') fields.unshift({ id: 'duration', label: 'Czas (np. 10m, 2h, 7d)', required: true, max: 20 });
    return i.showModal(ui.modal(`mod:do:${a}:${b}`, `${TYPES[a].name} – podaj szczegóły`, fields));
  }

  if (action === 'do') {
    await i.deferUpdate();
    const user = await i.client.users.fetch(b);
    const result = await execute(i.guild, i.member, user, a, {
      reason: i.fields.getTextInputValue('reason'),
      duration: a === 'mute' ? i.fields.getTextInputValue('duration') : undefined,
    });
    await i.editReply(await panel(i.guild, user));
    return ui.ok(i, result);
  }
}

async function onAutocomplete(i) {
  if (!isMod(i.member)) return i.respond([]);
  const query = i.options.getFocused().toLowerCase();
  const bans = await i.guild.bans.fetch({ limit: 1000 });
  return i.respond(bans
    .filter((ban) => ban.user.tag.toLowerCase().includes(query) || ban.user.id.includes(query))
    .first(25)
    .map((ban) => ({ name: `${ban.user.tag} (${ban.user.id})`.slice(0, 100), value: ban.user.id })));
}

module.exports = { commands, onCommand, onAutocomplete, components: { mod: onComponent } };
