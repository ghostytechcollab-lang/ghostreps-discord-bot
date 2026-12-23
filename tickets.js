const {
  AttachmentBuilder, ButtonStyle, ChannelType, InteractionContextType, MessageFlags,
  PermissionFlagsBits: P, SlashCommandBuilder, StringSelectMenuBuilder,
} = require('discord.js');
const { db, getSettings } = require('../db');
const ui = require('../ui');
const { UserError, isMod, requireAdmin, checkChannel, sendLog } = require('../utils');
const { bannerFrom } = require('./verification');

// Tu możesz dodać lub zmienić kategorie (max 25).
const TYPES = {
  pomoc: { label: 'Pomoc', emoji: '❓', desc: 'pytania i problemy' },
  zakup: { label: 'Zakup', emoji: '🛒', desc: 'kwestie związane z zakupami' },
  skarga: { label: 'Skarga', emoji: '📢', desc: 'zgłoszenia i zażalenia' },
};

const commands = [
  new SlashCommandBuilder().setName('ticket-panel').setDescription('Wyślij panel ticketów')
    .addChannelOption((o) => o.setName('kanał').setDescription('Kanał panelu').setRequired(true)
      .addChannelTypes(ChannelType.GuildText))
    .addChannelOption((o) => o.setName('kategoria').setDescription('Kategoria dla ticketów').setRequired(true)
      .addChannelTypes(ChannelType.GuildCategory))
    .addRoleOption((o) => o.setName('rola_obsługi').setDescription('Rola obsługi').setRequired(true))
    .addAttachmentOption((o) => o.setName('obrazek').setDescription('Baner panelu'))
    .setContexts(InteractionContextType.Guild),
];

async function onCommand(i) {
  requireAdmin(i);
  const channel = i.options.getChannel('kanał', true);
  const category = i.options.getChannel('kategoria', true);
  const role = i.options.getRole('rola_obsługi', true);
  checkChannel(channel, i.member);
  if (role.id === i.guildId) throw new UserError('Rolą obsługi nie może być @everyone.');
  if (!i.guild.members.me.permissions.has(P.ManageChannels)) throw new UserError('Potrzebuję uprawnienia „Zarządzanie kanałami”.');
  if (!getSettings(i.guildId).log_channel) throw new UserError('Najpierw ustaw kanał logów w `/ustawienia` (tam trafią transkrypty).');
  const banner = bannerFrom(i.options.getAttachment('obrazek'));
  await i.deferReply({ flags: MessageFlags.Ephemeral });

  const list = Object.values(TYPES).map((t) => `${t.emoji} **${t.label}** - ${t.desc}`).join('\n');
  const panel = ui.embed(i.guild, {
    color: ui.COLORS.white,
    heading: '🎫 System Ticketów',
    text: `${ui.quote('Potrzebujesz pomocy, chcesz coś zakupić lub masz pytania?\nWybierz odpowiednią kategorię z menu poniżej, aby utworzyć ticket!')}\n\n📋 **Dostępne kategorie:**\n${list}`,
    footer: 'System Ticketów',
  });
  if (banner) panel.setImage(banner.url);

  const menu = new StringSelectMenuBuilder().setCustomId('tic:open').setPlaceholder('Wybierz kategorię ticketu...')
    .addOptions(Object.entries(TYPES).map(([value, t]) => ({ value, label: t.label, description: t.desc, emoji: t.emoji })));

  const message = await channel.send({ embeds: [panel], files: banner ? [banner.file] : [], components: [ui.row(menu)] });
  db.prepare('INSERT INTO ticket_panels VALUES (?, ?, ?, ?)').run(message.id, i.guildId, category.id, role.id);
  await ui.ok(i, `Panel ticketów wysłany na ${channel}.`);
}

async function open(i) {
  const panel = db.prepare('SELECT * FROM ticket_panels WHERE message_id = ? AND guild_id = ?').get(i.message.id, i.guildId);
  if (!panel) throw new UserError('Ten panel jest nieaktywny.');
  const type = i.values[0];
  if (!TYPES[type]) throw new UserError('Nieznana kategoria.');

  await i.deferReply({ flags: MessageFlags.Ephemeral });
  // Zresetowanie zaznaczenia w menu
  i.message.edit({ components: i.message.components }).catch(() => {});

  const existing = db.prepare("SELECT * FROM tickets WHERE guild_id = ? AND author_id = ? AND status = 'open'").get(i.guildId, i.user.id);
  if (existing) {
    if (!existing.channel_id) throw new UserError('Twój ticket właśnie się tworzy.');
    if (i.guild.channels.cache.has(existing.channel_id)) throw new UserError(`Masz już otwarty ticket: <#${existing.channel_id}>`);
    db.prepare("UPDATE tickets SET status = 'closed' WHERE id = ?").run(existing.id);
  }

  // Rezerwacja w bazie przed utworzeniem kanału; unikalny indeks pilnuje limitu 1 na osobę.
  const { lastInsertRowid: id } = db.prepare(
    'INSERT INTO tickets (guild_id, author_id, type, staff_role_id, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(i.guildId, i.user.id, type, panel.staff_role_id, Date.now());

  let channel;
  try {
    const access = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks];
    channel = await i.guild.channels.create({
      name: `${type}-${i.user.username}`.slice(0, 90),
      type: ChannelType.GuildText,
      parent: panel.category_id,
      topic: `Ticket #${id} | autor: ${i.user.id}`,
      permissionOverwrites: [
        { id: i.guildId, deny: [P.ViewChannel] },
        { id: i.user.id, allow: access },
        { id: panel.staff_role_id, allow: access },
        { id: i.client.user.id, allow: access },
      ],
    });
    await channel.send({
      content: `${i.user} <@&${panel.staff_role_id}>`,
      allowedMentions: { users: [i.user.id], roles: [panel.staff_role_id] },
      embeds: [ui.embed(i.guild, {
        color: ui.COLORS.white,
        heading: `${TYPES[type].emoji} Ticket #${id} × ${TYPES[type].label}`,
        text: ui.quote(`• 👤 × Autor: ${i.user}\n• 📝 × Opisz dokładnie swoją sprawę\n• ⏳ × Obsługa odpowie najszybciej jak to możliwe`),
        footer: 'System Ticketów',
        timestamp: true,
      })],
      components: [ui.row(
        ui.button('tic:claim', 'Przejmij', '🙋', ButtonStyle.Success),
        ui.button('tic:close', 'Zamknij', '🔒', ButtonStyle.Danger),
      )],
    });
    db.prepare('UPDATE tickets SET channel_id = ? WHERE id = ?').run(channel.id, id);
  } catch (error) {
    db.prepare('DELETE FROM tickets WHERE id = ?').run(id);
    await channel?.delete().catch(() => {});
    throw error;
  }
  await ui.ok(i, `Utworzono ticket: ${channel}`);
}

async function transcript(channel, ticket) {
  const messages = [];
  let before;
  for (;;) {
    const batch = await channel.messages.fetch({ limit: 100, before, cache: false });
    messages.push(...batch.values());
    if (batch.size < 100) break;
    before = batch.last().id;
  }
  const time = (ms) => new Date(ms).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' });
  const lines = messages.reverse().map((m) => {
    const parts = [`[${time(m.createdTimestamp)}] ${m.author.tag} (${m.author.id}): ${m.cleanContent}`];
    for (const e of m.embeds) parts.push(`  [embed] ${e.title ?? ''} ${e.description ?? ''}`.trimEnd());
    for (const a of m.attachments.values()) parts.push(`  [załącznik] ${a.name}: ${a.url}`);
    return parts.join('\n');
  });
  const header = `Ticket #${ticket.id} | #${channel.name} | wiadomości: ${messages.length}\n${'-'.repeat(60)}\n`;
  return new AttachmentBuilder(Buffer.from(header + lines.join('\n'), 'utf8'), { name: `ticket-${ticket.id}.txt` });
}

const closing = new Set();

async function onComponent(i, [, action]) {
  if (action === 'open') return open(i);
  if (action === 'cancel') return i.update({ embeds: [ui.notice('❌ Anulowano.')], components: [] });

  const ticket = db.prepare("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'").get(i.channelId);
  if (!ticket) throw new UserError('To nie jest otwarty ticket.');
  const staff = i.member.roles.cache.has(ticket.staff_role_id) || isMod(i.member);

  if (action === 'claim') {
    if (!staff) throw new UserError('Tylko obsługa może przejąć ticket.');
    const { changes } = db.prepare('UPDATE tickets SET claimed_by = ? WHERE id = ? AND claimed_by IS NULL').run(i.user.id, ticket.id);
    if (!changes) throw new UserError(`Ticket przejął już <@${ticket.claimed_by}>.`);
    await i.update({ components: [ui.row(
      ui.button('tic:claim', 'Przejęty', '🙋', ButtonStyle.Success).setDisabled(true),
      ui.button('tic:close', 'Zamknij', '🔒', ButtonStyle.Danger),
    )] });
    return i.followUp({ embeds: [ui.notice(`🙋 Ticket przejął ${i.user}.`, ui.COLORS.success)] });
  }

  if (!staff && i.user.id !== ticket.author_id) throw new UserError('Nie możesz zamknąć tego ticketu.');

  if (action === 'close') {
    return i.reply({
      flags: MessageFlags.Ephemeral,
      embeds: [ui.notice('🔒 Na pewno zamknąć ticket? Kanał zostanie usunięty.', ui.COLORS.warn)],
      components: [ui.row(
        ui.button('tic:confirm', 'Zamknij', '🔒', ButtonStyle.Danger),
        ui.button('tic:cancel', 'Anuluj', '✖️'),
      )],
    });
  }

  if (action === 'confirm') {
    if (closing.has(ticket.id)) throw new UserError('Ten ticket jest już zamykany.');
    closing.add(ticket.id);
    try {
      await i.deferUpdate();
      const file = await transcript(i.channel, ticket);
      const saved = await sendLog(i.guild, {
        embeds: [ui.embed(i.guild, {
          color: ui.COLORS.white,
          heading: ui.title(i.guild, '🔒', `Ticket #${ticket.id} zamknięty`),
          text: ui.quote(`• 👤 × Autor: <@${ticket.author_id}>\n• 🙋 × Przejął: ${ticket.claimed_by ? `<@${ticket.claimed_by}>` : '*nikt*'}\n• 🔒 × Zamknął: ${i.user}\n• 📁 × Kategoria: ${TYPES[ticket.type]?.label ?? ticket.type}`),
          footer: 'Transkrypt',
          timestamp: true,
        })],
        files: [file],
      });
      // Bez transkryptu nie usuwamy kanału.
      if (!saved) throw new UserError('Nie udało się zapisać transkryptu. Sprawdź kanał logów w `/ustawienia`.');
      await i.channel.delete(`Ticket zamknięty przez ${i.user.tag}`);
      db.prepare("UPDATE tickets SET status = 'closed' WHERE id = ?").run(ticket.id);
    } finally {
      closing.delete(ticket.id);
    }
  }
}

function onChannelDelete(channel) {
  db.prepare("UPDATE tickets SET status = 'closed' WHERE channel_id = ?").run(channel.id);
}

/** Po restarcie usuwa rezerwacje, którym nie zdążył powstać kanał. */
function cleanup() {
  db.prepare("DELETE FROM tickets WHERE status = 'open' AND channel_id IS NULL").run();
}

module.exports = { commands, onCommand, onChannelDelete, cleanup, components: { tic: onComponent } };
