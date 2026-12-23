const {
  ButtonStyle, ChannelType, EmbedBuilder, InteractionContextType, MessageFlags, SlashCommandBuilder,
} = require('discord.js');
const db = require('../db');
const ui = require('../ui');
const { UserError, requireAdmin, parseColor, parseImage, checkChannel } = require('../utils');

const commands = [
  new SlashCommandBuilder().setName('embed').setDescription('Kreator wiadomości embed')
    .addChannelOption((o) => o.setName('kanał').setDescription('Gdzie wysłać embed').setRequired(true)
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .setContexts(InteractionContextType.Guild),
];

const form = (id, d = {}) => ui.modal(`emb:submit:${id}`, 'Kreator embeda', [
  { id: 'title', label: 'Tytuł', value: d.title, max: 256 },
  { id: 'desc', label: 'Opis', value: d.desc, long: true, max: 4000 },
  { id: 'color', label: 'Kolor HEX', value: d.color, max: 7, placeholder: '#3498DB' },
  { id: 'image', label: 'Obrazek (link)', value: d.image, max: 1000, placeholder: 'https://...' },
  { id: 'footer', label: 'Stopka', value: d.footer, max: 1000 },
]);

function build(d) {
  const e = new EmbedBuilder().setColor(parseColor(d.color, ui.COLORS.main));
  if (d.title) e.setTitle(d.title);
  if (d.desc) e.setDescription(d.desc);
  const image = parseImage(d.image);
  if (image) e.setImage(image);
  if (d.footer) e.setFooter({ text: d.footer });
  return e;
}

async function onCommand(i) {
  requireAdmin(i);
  const channel = i.options.getChannel('kanał', true);
  checkChannel(channel, i.member);
  const id = db.createPending(i, 'embed', { channelId: channel.id }, 60);
  await i.showModal(form(id));
}

async function onComponent(i, [, action, id]) {
  requireAdmin(i);
  const draft = db.getPending(i, id, 'embed');
  if (!draft) throw new UserError('Ten szkic wygasł. Użyj ponownie `/embed`.');

  if (action === 'edit') return i.showModal(form(id, draft));

  if (action === 'cancel') {
    db.deletePending(id);
    return i.update({ embeds: [ui.notice('❌ Anulowano.', ui.COLORS.error)], components: [] });
  }

  if (action === 'send') {
    const channel = await i.guild.channels.fetch(draft.channelId);
    checkChannel(channel, i.member);
    const message = build(draft);
    db.deletePending(id); // przed wysłaniem, żeby podwójne kliknięcie nie wysłało dwa razy
    await i.deferUpdate();
    await channel.send({ embeds: [message] });
    return i.editReply({ embeds: [ui.notice(`✅ Wysłano na ${channel}.`, ui.COLORS.success)], components: [] });
  }

  // action === 'submit'
  const data = { channelId: draft.channelId };
  for (const key of ['title', 'desc', 'color', 'image', 'footer']) data[key] = i.fields.getTextInputValue(key).trim();
  db.updatePending(id, data); // zapis przed walidacją, żeby nie stracić treści

  const controls = [ui.row(
    ui.button(`emb:send:${id}`, 'Wyślij', '📨', ButtonStyle.Success),
    ui.button(`emb:edit:${id}`, 'Edytuj', '✏️', ButtonStyle.Primary),
    ui.button(`emb:cancel:${id}`, 'Anuluj', '✖️', ButtonStyle.Danger),
  )];

  let payload;
  try {
    if (!data.title && !data.desc && !data.image) throw new UserError('Podaj tytuł, opis lub obrazek.');
    payload = { content: `👁️ **Podgląd** (kanał: <#${data.channelId}>)`, embeds: [build(data)], components: controls };
  } catch (error) {
    if (!(error instanceof UserError)) throw error;
    payload = { content: '', embeds: [ui.notice(`⚠️ ${error.message}`, ui.COLORS.warn)], components: controls };
  }
  if (i.isFromMessage()) return i.update(payload);
  return i.reply({ ...payload, flags: MessageFlags.Ephemeral });
}

module.exports = { commands, onCommand, components: { emb: onComponent } };
