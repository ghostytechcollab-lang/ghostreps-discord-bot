const {
  ChannelType, InteractionContextType, MessageFlags, SlashCommandBuilder,
} = require('discord.js');
const { getSettings, setSettings } = require('../db');
const ui = require('../ui');
const { UserError, requireAdmin, parseColor, parseImage, checkChannel } = require('../utils');

const DEFAULT_TITLE = '👋 {marka} × WITAMY';
const DEFAULT_TEXT = [
  '> • 🙋 × Witaj {user} na **{server}**',
  '> • 👥 × Jesteś **{liczba} osobą** na naszym serwerze!',
  '> • ✨ × Liczymy, że zostaniesz z nami na dłużej!',
  '',
  '*{marka}*',
].join('\n');

const command = (name, description) =>
  new SlashCommandBuilder().setName(name).setDescription(description).setContexts(InteractionContextType.Guild);

const commands = [
  command('welcome-ustaw', 'Skonfiguruj powitania')
    .addChannelOption((o) => o.setName('kanał').setDescription('Kanał powitań').setRequired(true)
      .addChannelTypes(ChannelType.GuildText)),
  command('welcome-test', 'Wyślij testowe powitanie (z Tobą w roli nowej osoby)'),
];

function build(member) {
  const { guild } = member;
  const s = getSettings(guild.id);
  const fill = (text) => text
    .replaceAll('{user}', `<@${member.id}>`)
    .replaceAll('{server}', guild.name)
    .replaceAll('{liczba}', String(guild.memberCount))
    .replaceAll('{marka}', ui.brandOf(guild));

  const e = ui.embed(guild, {
    color: parseColor(s.welcome_color, ui.COLORS.main),
    heading: fill(s.welcome_title || DEFAULT_TITLE).slice(0, 256),
    text: fill(s.welcome_text || DEFAULT_TEXT).slice(0, 4096),
    timestamp: true,
  }).setThumbnail(member.displayAvatarURL({ size: 256 }));
  if (s.welcome_image) e.setImage(s.welcome_image);
  return { embeds: [e], allowedMentions: { users: [member.id] } };
}

async function send(member) {
  const id = getSettings(member.guild.id).welcome_channel;
  if (!id) throw new UserError('Najpierw użyj `/welcome-ustaw`.');
  const channel = await member.guild.channels.fetch(id);
  checkChannel(channel);
  await channel.send(build(member));
  return channel;
}

async function onCommand(i) {
  requireAdmin(i);
  if (i.commandName === 'welcome-test') {
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const channel = await send(i.member);
    return ui.ok(i, `Testowe powitanie wysłane na ${channel}.`);
  }

  const channel = i.options.getChannel('kanał', true);
  checkChannel(channel, i.member);
  const s = getSettings(i.guildId);
  return i.showModal(ui.modal(`wel:save:${channel.id}`, 'Powitania', [
    { id: 'title', label: 'Tytuł', value: s.welcome_title || DEFAULT_TITLE, max: 200 },
    { id: 'text', label: 'Treść: {user} {server} {liczba} {marka}', value: s.welcome_text || DEFAULT_TEXT, long: true, max: 2000 },
    { id: 'color', label: 'Kolor HEX', value: s.welcome_color ?? '#3498DB', max: 7 },
    { id: 'image', label: 'Obrazek (stały link, opcjonalnie)', value: s.welcome_image ?? undefined, max: 1000 },
  ]));
}

async function onComponent(i, [, , channelId]) {
  requireAdmin(i);
  const color = i.fields.getTextInputValue('color').trim();
  parseColor(color, 0);
  setSettings(i.guildId, {
    welcome_channel: channelId,
    welcome_title: i.fields.getTextInputValue('title').trim() || null,
    welcome_text: i.fields.getTextInputValue('text').trim() || null,
    welcome_color: color || null,
    welcome_image: parseImage(i.fields.getTextInputValue('image')),
  });
  await ui.ok(i, `Zapisano. Powitania będą na <#${channelId}>. Sprawdź je przez \`/welcome-test\`.`);
}

async function onMemberJoin(member) {
  if (member.user.bot || !getSettings(member.guild.id).welcome_channel) return;
  await send(member);
}

module.exports = { commands, onCommand, onMemberJoin, components: { wel: onComponent } };
