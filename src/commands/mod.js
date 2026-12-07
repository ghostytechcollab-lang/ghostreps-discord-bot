'use strict';

const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  MessageFlags,
} = require('discord.js');
const { getDb } = require('../database/db');

const TIMEOUT_MAP = {
  '10m': { label: '10 minutes', ms: 10 * 60 * 1000 },
  '1h': { label: '1 hour', ms: 60 * 60 * 1000 },
  '24h': { label: '24 hours', ms: 24 * 60 * 60 * 1000 },
  '7d': { label: '7 days', ms: 7 * 24 * 60 * 60 * 1000 },
};

function canModerateTarget(executorMember, targetMember, botMember) {
  if (!executorMember || !targetMember || !botMember) return false;
  if (targetMember.id === executorMember.guild.ownerId) return false;
  if (targetMember.id === executorMember.id) return false;
  if (executorMember.id !== executorMember.guild.ownerId) {
    if (executorMember.roles.highest.position <= targetMember.roles.highest.position) {
      return { ok: false, reason: 'Target user has an equal or higher role than you.' };
    }
  }
  if (botMember.roles.highest.position <= targetMember.roles.highest.position) {
    return { ok: false, reason: 'Target user has an equal or higher role than the bot.' };
  }
  return { ok: true };
}

function logModerationAction(guildId, userId, moderatorId, action, reason, durationMs = null) {
  const db = getDb();
  const now = Date.now();
  if (action === 'warn') {
    db.prepare(`
      INSERT INTO moderation_warnings (guild_id, user_id, moderator_id, reason, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(guildId, userId, moderatorId, reason, now);
  }
  db.prepare(`
    INSERT INTO moderation_history (guild_id, user_id, moderator_id, action, reason, duration_ms, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(guildId, userId, moderatorId, action, reason, durationMs, now);

  const countRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM moderation_warnings WHERE guild_id = ? AND user_id = ?')
    .get(guildId, userId);
  return countRow ? Number(countRow.cnt) : 0;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('mod')
    .setDescription('Moderation actions: ban, kick, mute (timeout), warn, history')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .setDMPermission(false)
    .addSubcommand((sub) =>
      sub
        .setName('ban')
        .setDescription('Ban a member from the server')
        .addUserOption((o) => o.setName('user').setDescription('Target user').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('kick')
        .setDescription('Kick a member from the server')
        .addUserOption((o) => o.setName('user').setDescription('Target user').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('mute')
        .setDescription('Timeout (mute) a member')
        .addUserOption((o) => o.setName('user').setDescription('Target user').setRequired(true))
        .addStringOption((o) =>
          o
            .setName('duration')
            .setDescription('Timeout duration')
            .setRequired(true)
            .addChoices(
              { name: '10 minutes', value: '10m' },
              { name: '1 hour', value: '1h' },
              { name: '24 hours', value: '24h' },
              { name: '7 days', value: '7d' }
            )
        )
        .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('warn')
        .setDescription('Issue a warning to a member')
        .addUserOption((o) => o.setName('user').setDescription('Target user').setRequired(true))
        .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('history')
        .setDescription('View warnings and moderation history for a user')
        .addUserOption((o) => o.setName('user').setDescription('Target user').setRequired(true))
    ),

  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guildId) {
      return interaction.reply({ content: 'Server-only command.', flags: MessageFlags.Ephemeral });
    }

    const sub = interaction.options.getSubcommand();
    const targetUser = interaction.options.getUser('user', true);
    const reason = (interaction.options.getString('reason') || 'No reason provided').trim().slice(0, 500);
    const botMember = interaction.guild.members.me || (await interaction.guild.members.fetchMe());
    const targetMember = await interaction.guild.members.fetch(targetUser.id).catch(() => null);

    if (sub === 'history') {
      const db = getDb();
      const warnings = db
        .prepare('SELECT reason, moderator_id, created_at FROM moderation_warnings WHERE guild_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 10')
        .all(interaction.guildId, targetUser.id);
      const history = db
        .prepare('SELECT action, reason, moderator_id, duration_ms, created_at FROM moderation_history WHERE guild_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 10')
        .all(interaction.guildId, targetUser.id);

      const embed = new EmbedBuilder()
        .setColor('#09090B')
        .setTitle(`Moderation History — ${targetUser.tag}`)
        .setThumbnail(targetUser.displayAvatarURL({ size: 256 }))
        .addFields(
          {
            name: `Warnings (${warnings.length})`,
            value:
              warnings.length > 0
                ? warnings.map((w, i) => `${i + 1}. ${w.reason} *(by <@${w.moderator_id}>)*`).join('\n').slice(0, 1024)
                : 'No warnings recorded.',
          },
          {
            name: `Recent Actions (${history.length})`,
            value:
              history.length > 0
                ? history.map((h) => `• **${h.action.toUpperCase()}** — ${h.reason}`).join('\n').slice(0, 1024)
                : 'No moderation actions recorded.',
          }
        )
        .setTimestamp();

      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    const permCheckMap = {
      ban: PermissionFlagsBits.BanMembers,
      kick: PermissionFlagsBits.KickMembers,
      mute: PermissionFlagsBits.ModerateMembers,
      warn: PermissionFlagsBits.ModerateMembers,
    };

    if (!interaction.member.permissions.has(permCheckMap[sub])) {
      return interaction.reply({ content: 'You do not have permission to execute this action.', flags: MessageFlags.Ephemeral });
    }
    if (!botMember.permissions.has(permCheckMap[sub])) {
      return interaction.reply({ content: 'Bot lacks required Discord permission for this action.', flags: MessageFlags.Ephemeral });
    }

    if (targetMember) {
      const hier = canModerateTarget(interaction.member, targetMember, botMember);
      if (hier !== true && !hier?.ok) {
        return interaction.reply({ content: hier.reason || 'Role hierarchy check failed.', flags: MessageFlags.Ephemeral });
      }
    }

    let durationLabel = null;
    let durationMs = null;

    if (sub === 'ban') {
      await interaction.guild.members.ban(targetUser.id, { reason: `${reason} | Mod: ${interaction.user.tag}` });
    } else if (sub === 'kick') {
      if (!targetMember || !targetMember.kickable) {
        return interaction.reply({ content: 'User cannot be kicked.', flags: MessageFlags.Ephemeral });
      }
      await targetMember.kick(`${reason} | Mod: ${interaction.user.tag}`);
    } else if (sub === 'mute') {
      if (!targetMember || !targetMember.moderatable) {
        return interaction.reply({ content: 'User cannot be timed out.', flags: MessageFlags.Ephemeral });
      }
      const durKey = interaction.options.getString('duration', true);
      const spec = TIMEOUT_MAP[durKey] || TIMEOUT_MAP['10m'];
      durationLabel = spec.label;
      durationMs = spec.ms;
      await targetMember.timeout(spec.ms, `${reason} | Mod: ${interaction.user.tag}`);
    }

    const warnCount = logModerationAction(
      interaction.guildId,
      targetUser.id,
      interaction.user.id,
      sub,
      reason,
      durationMs
    );

    const embed = new EmbedBuilder()
      .setColor('#09090B')
      .setTitle(`Repscore.eu · Moderation (${sub.toUpperCase()})`)
      .setThumbnail(targetUser.displayAvatarURL({ size: 256 }))
      .addFields(
        { name: 'User', value: `${targetUser.tag} (\`${targetUser.id}\`)`, inline: true },
        { name: 'Moderator', value: `${interaction.user.tag}`, inline: true },
        { name: 'Action', value: `**${sub.toUpperCase()}**`, inline: true },
        { name: 'Reason', value: reason, inline: false },
        { name: 'Total Warnings', value: `**${warnCount}**`, inline: true }
      )
      .setTimestamp()
      .setFooter({ text: 'Repscore.eu · Moderation Logs' });

    if (durationLabel) {
      embed.addFields({ name: 'Duration', value: `\`${durationLabel}\``, inline: true });
    }

    return interaction.reply({ embeds: [embed] });
  },
};
