const {
  ChannelSelectMenuBuilder, ChannelType, InteractionContextType, MessageFlags,
  RoleSelectMenuBuilder, SlashCommandBuilder,
} = require('discord.js');
const { getSettings, setSettings } = require('../db');
const ui = require('../ui');
const { requireAdmin } = require('../utils');

const commands = [
  new SlashCommandBuilder().setName('ustawienia').setDescription('Kanał logów oraz role moderatorów i administratorów')
    .addStringOption((o) => o.setName('nazwa').setDescription('Nazwa marki w tytułach i stopkach').setMaxLength(50))
    .setContexts(InteractionContextType.Guild),
];

function view(guild) {
  const s = getSettings(guild.id);
  const roles = (ids) => ids.map((id) => `<@&${id}>`).join(', ') || '*brak*';

  const channelSelect = new ChannelSelectMenuBuilder().setCustomId('set:log')
    .setPlaceholder('Wybierz kanał logów...').setChannelTypes(ChannelType.GuildText)
    .setMinValues(0).setMaxValues(1);
  if (s.log_channel && guild.channels.cache.has(s.log_channel)) channelSelect.setDefaultChannels(s.log_channel);

  const roleSelect = (id, placeholder, selected) => {
    const menu = new RoleSelectMenuBuilder().setCustomId(id).setPlaceholder(placeholder).setMinValues(0).setMaxValues(10);
    const existing = selected.filter((r) => guild.roles.cache.has(r));
    if (existing.length) menu.setDefaultRoles(existing);
    return menu;
  };

  return {
    embeds: [ui.embed(guild, {
      heading: ui.title(guild, '⚙️', 'Ustawienia'),
      text: ui.quote([
        `• 📜 × Kanał logów: ${s.log_channel ? `<#${s.log_channel}>` : '*brak*'}`,
        `• 🛡️ × Moderatorzy: ${roles(s.mod_roles)}`,
        `• 👑 × Administratorzy: ${roles(s.admin_roles)}`,
      ].join('\n')),
      footer: 'Konfiguracja serwera',
    })],
    components: [
      ui.row(channelSelect),
      ui.row(roleSelect('set:mod', 'Role moderatorów...', s.mod_roles)),
      ui.row(roleSelect('set:admin', 'Role administratorów...', s.admin_roles)),
    ],
  };
}

async function onCommand(i) {
  requireAdmin(i);
  const name = i.options.getString('nazwa')?.trim();
  if (name) setSettings(i.guildId, { brand: name });
  await i.reply({ ...view(i.guild), flags: MessageFlags.Ephemeral });
}

async function onSet(i, [, action]) {
  requireAdmin(i);
  if (action === 'log') setSettings(i.guildId, { log_channel: i.values[0] ?? null });
  if (action === 'mod') setSettings(i.guildId, { mod_roles: i.values.filter((id) => id !== i.guildId) });
  if (action === 'admin') setSettings(i.guildId, { admin_roles: i.values.filter((id) => id !== i.guildId) });
  await i.update(view(i.guild));
}

module.exports = { commands, onCommand, components: { set: onSet } };
