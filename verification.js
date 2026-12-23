const {
  AttachmentBuilder, ButtonStyle, ChannelType, InteractionContextType, MessageFlags,
  PermissionFlagsBits: P, SlashCommandBuilder,
} = require('discord.js');
const database = require('../db');
const ui = require('../ui');
const { UserError, requireAdmin, checkChannel } = require('../utils');

const { db } = database;

const DANGEROUS = [P.Administrator, P.ManageGuild, P.ManageRoles, P.ManageChannels, P.ManageMessages,
  P.ManageWebhooks, P.BanMembers, P.KickMembers, P.ModerateMembers, P.MentionEveryone];

const commands = [
  new SlashCommandBuilder().setName('weryfikacja-panel').setDescription('Wyślij panel weryfikacji')
    .addChannelOption((o) => o.setName('kanał').setDescription('Kanał panelu').setRequired(true)
      .addChannelTypes(ChannelType.GuildText))
    .addRoleOption((o) => o.setName('rola').setDescription('Rola po weryfikacji').setRequired(true))
    .addAttachmentOption((o) => o.setName('obrazek').setDescription('Baner panelu'))
    .setContexts(InteractionContextType.Guild),
];

function checkRole(guild, role) {
  const me = guild.members.me;
  if (role.id === guild.id || role.managed) throw new UserError('Tej roli nie można nadawać.');
  if (DANGEROUS.some((perm) => role.permissions.has(perm, false))) {
    throw new UserError('Ta rola ma uprawnienia moderacyjne. Wybierz zwykłą rolę.');
  }
  if (!me.permissions.has(P.ManageRoles) || role.comparePositionTo(me.roles.highest) >= 0) {
    throw new UserError('Nie mogę nadać tej roli. Daj mi uprawnienie „Zarządzanie rolami” i przesuń moją rolę wyżej.');
  }
}

/** Obrazek z komendy wysyłamy ponownie jako plik, żeby link nie wygasł. */
function bannerFrom(attachment) {
  if (!attachment) return null;
  const match = /^image\/(png|jpe?g|gif|webp)/.exec(attachment.contentType ?? '');
  if (!match) throw new UserError('Załącznik musi być obrazkiem (PNG, JPG, GIF lub WEBP).');
  const name = `baner.${match[1]}`;
  return { file: new AttachmentBuilder(attachment.url, { name }), url: `attachment://${name}` };
}

async function onCommand(i) {
  requireAdmin(i);
  const channel = i.options.getChannel('kanał', true);
  const role = i.options.getRole('rola', true);
  checkChannel(channel, i.member);
  checkRole(i.guild, role);
  if (i.user.id !== i.guild.ownerId && role.comparePositionTo(i.member.roles.highest) >= 0) {
    throw new UserError('Nie możesz ustawić roli wyższej lub równej Twojej.');
  }
  const banner = bannerFrom(i.options.getAttachment('obrazek'));
  await i.deferReply({ flags: MessageFlags.Ephemeral });

  const panel = ui.embed(i.guild, {
    color: ui.COLORS.dark,
    heading: ui.title(i.guild, '🛡️', 'Weryfikacja'),
    text: 'Kliknij przycisk poniżej, aby **dokonać weryfikacji** i uzyskać pełny dostęp do serwera.',
    footer: 'Bezpieczna weryfikacja',
  });
  if (banner) panel.setImage(banner.url);

  const message = await channel.send({
    embeds: [panel],
    files: banner ? [banner.file] : [],
    components: [ui.row(ui.button('ver:start', 'Zweryfikuj się', '✅'))],
  });
  db.prepare('INSERT INTO verify_panels VALUES (?, ?, ?)').run(message.id, i.guildId, role.id);
  await ui.ok(i, `Panel weryfikacji wysłany na ${channel}.`);
}

const attempts = new Map(); // limit prób: 5 na 10 minut

function limit(key) {
  const now = Date.now();
  const recent = (attempts.get(key) ?? []).filter((t) => now - t < 600_000);
  if (recent.length >= 5) throw new UserError('Za dużo prób. Spróbuj ponownie za kilka minut.');
  attempts.set(key, [...recent, now]);
}

async function onComponent(i, [, action, id]) {
  if (action === 'start') {
    const panel = db.prepare('SELECT * FROM verify_panels WHERE message_id = ? AND guild_id = ?').get(i.message.id, i.guildId);
    if (!panel) throw new UserError('Ten panel jest nieaktywny. Zgłoś to administracji.');
    if (i.member.roles.cache.has(panel.role_id)) return ui.ok(i, 'Jesteś już zweryfikowany.');
    limit(`${i.guildId}:${i.user.id}`);

    const a = 2 + Math.floor(Math.random() * 18);
    const b = 2 + Math.floor(Math.random() * 8);
    const pendingId = database.createPending(i, 'captcha', { answer: a + b, roleId: panel.role_id }, 5);
    return i.showModal(ui.modal(`ver:answer:${pendingId}`, 'Weryfikacja', [
      { id: 'answer', label: `Ile to jest ${a} + ${b}?`, required: true, max: 3 },
    ]));
  }

  const data = database.getPending(i, id, 'captcha');
  if (!data) throw new UserError('Captcha wygasła. Kliknij przycisk jeszcze raz.');
  database.deletePending(id);
  if (i.fields.getTextInputValue('answer').trim() !== String(data.answer)) {
    throw new UserError('Błędna odpowiedź. Kliknij przycisk i spróbuj ponownie.');
  }
  await i.deferReply({ flags: MessageFlags.Ephemeral });
  const role = await i.guild.roles.fetch(data.roleId);
  if (!role) throw new UserError('Rola weryfikacji nie istnieje. Zgłoś to administracji.');
  checkRole(i.guild, role);
  await i.member.roles.add(role, 'Weryfikacja captcha');
  return ui.ok(i, `Weryfikacja udana! Otrzymujesz rolę ${role}.`);
}

module.exports = { commands, onCommand, components: { ver: onComponent }, bannerFrom };
