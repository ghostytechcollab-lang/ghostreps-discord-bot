'use strict';

const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  MessageFlags,
} = require('discord.js');
const { getDb } = require('../database/db');
const { hasAdminOrManageGuild } = require('../utils/permissions');
const { normalizeHexColor } = require('../utils/validators');

const pendingChallenges = new Map();

function createMathChallenge(guildId, userId) {
  const ops = ['+', '-', '*'];
  const op = ops[Math.floor(Math.random() * ops.length)];
  let a = Math.floor(Math.random() * 12) + 2;
  let b = Math.floor(Math.random() * 12) + 2;
  if (op === '-' && b > a) {
    const tmp = a;
    a = b;
    b = tmp;
  }
  const answer = op === '+' ? a + b : op === '-' ? a - b : a * b;
  const nonce = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const key = `${guildId}:${userId}`;
  pendingChallenges.set(key, { nonce, question: `${a} ${op} ${b}`, answer, expiresAt: Date.now() + 5 * 60 * 1000 });
  return { nonce, question: `${a} ${op} ${b}` };
}

function getVerifyConfig(guildId) {
  const db = getDb();
  let row = db.prepare('SELECT * FROM verify_configs WHERE guild_id = ?').get(guildId);
  if (!row) {
    const now = Date.now();
    db.prepare(`
      INSERT INTO verify_configs (
        guild_id, enabled, channel_id, message_id, role_id,
        embed_title, embed_description, button_label, embed_color, updated_at
      ) VALUES (?, 0, '', '', '', 'Verification Required', 'Click the button below and solve a simple math challenge to get verified.', 'Verify', '#09090B', ?)
    `).run(guildId, now);
    row = db.prepare('SELECT * FROM verify_configs WHERE guild_id = ?').get(guildId);
  }
  return row;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('verify_panel')
    .setDescription('Configure and publish the verification panel (Admin / ManageGuild)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false)
    .addChannelOption((opt) =>
      opt
        .setName('channel')
        .setDescription('Target channel for the verification panel')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(true)
    )
    .addRoleOption((opt) =>
      opt
        .setName('role')
        .setDescription('Role granted upon successful verification')
        .setRequired(true)
    )
    .addStringOption((opt) =>
      opt
        .setName('title')
        .setDescription('Verification embed title')
        .setRequired(false)
        .setMaxLength(256)
    )
    .addStringOption((opt) =>
      opt
        .setName('description')
        .setDescription('Verification embed description')
        .setRequired(false)
        .setMaxLength(2000)
    )
    .addStringOption((opt) =>
      opt
        .setName('button_text')
        .setDescription('Verify button label')
        .setRequired(false)
        .setMaxLength(80)
    ),

  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guildId) {
      return interaction.reply({ content: 'This command can only be used in a server.', flags: MessageFlags.Ephemeral });
    }
    if (!hasAdminOrManageGuild(interaction.member)) {
      return interaction.reply({
        content: 'You need **Administrator** or **Manage Server** permission to configure verification.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const channel = interaction.options.getChannel('channel', true);
    const role = interaction.options.getRole('role', true);
    const title = (interaction.options.getString('title') || 'Repscore.eu · Verification').trim();
    const description = (
      interaction.options.getString('description') ||
      'Click the button below and solve a simple math question to unlock server access.'
    ).trim();
    const buttonText = (interaction.options.getString('button_text') || 'Verify').trim();

    const db = getDb();
    const now = Date.now();
    db.prepare(`
      INSERT INTO verify_configs (
        guild_id, enabled, channel_id, message_id, role_id,
        embed_title, embed_description, button_label, embed_color, updated_at
      ) VALUES (?, 1, ?, '', ?, ?, ?, ?, '#09090B', ?)
      ON CONFLICT(guild_id) DO UPDATE SET
        enabled = 1,
        channel_id = excluded.channel_id,
        role_id = excluded.role_id,
        embed_title = excluded.embed_title,
        embed_description = excluded.embed_description,
        button_label = excluded.button_label,
        embed_color = '#09090B',
        updated_at = excluded.updated_at
    `).run(interaction.guildId, channel.id, role.id, title, description, buttonText, now);

    const embed = new EmbedBuilder()
      .setColor('#09090B')
      .setTitle(title.slice(0, 256))
      .setDescription(`${description}

**Verified Role:** <@&${role.id}>`.slice(0, 4096))
      .setFooter({ text: 'Repscore.eu · Verification System' });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`vrf_open:${interaction.guildId}`)
        .setLabel(buttonText.slice(0, 80))
        .setStyle(ButtonStyle.Success)
    );

    const sent = await channel.send({ embeds: [embed], components: [row] });
    db.prepare('UPDATE verify_configs SET message_id = ?, updated_at = ? WHERE guild_id = ?').run(
      sent.id,
      Date.now(),
      interaction.guildId
    );

    return interaction.reply({
      content: `✅ Verification panel published in <#${channel.id}> (role: <@&${role.id}>).`,
      flags: MessageFlags.Ephemeral,
    });
  },

  async handleButton(interaction) {
    if (!interaction.inGuild() || !interaction.guildId) {
      return interaction.reply({ content: 'Server-only action.', flags: MessageFlags.Ephemeral });
    }
    const cfg = getVerifyConfig(interaction.guildId);
    if (!cfg.enabled) {
      return interaction.reply({
        content: 'Verification is currently disabled on this server.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const member = interaction.member;
    if (cfg.role_id && member?.roles?.cache?.has(cfg.role_id)) {
      return interaction.reply({
        content: 'You are already verified on this server.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const challenge = createMathChallenge(interaction.guildId, interaction.user.id);
    const modal = new ModalBuilder()
      .setCustomId(`vrf_modal:${interaction.guildId}:${challenge.nonce}`)
      .setTitle('Human Verification');

    const input = new TextInputBuilder()
      .setCustomId('vrf_answer')
      .setLabel(`Solve: ${challenge.question} = ?`)
      .setPlaceholder('Enter numeric answer')
      .setStyle(TextInputStyle.Short)
      .setRequired(true)
      .setMinLength(1)
      .setMaxLength(10);

    modal.addComponents(new ActionRowBuilder().addComponents(input));
    return interaction.showModal(modal);
  },

  async handleModal(interaction) {
    if (!interaction.inGuild() || !interaction.guildId) {
      return interaction.reply({ content: 'Server-only action.', flags: MessageFlags.Ephemeral });
    }
    const parts = interaction.customId.split(':');
    const nonce = parts[2];
    const key = `${interaction.guildId}:${interaction.user.id}`;
    const stored = pendingChallenges.get(key);

    if (!stored || stored.nonce !== nonce || Date.now() > stored.expiresAt) {
      pendingChallenges.delete(key);
      return interaction.reply({
        content: 'This verification challenge expired or was already used. Please click the verify button again.',
        flags: MessageFlags.Ephemeral,
      });
    }

    // Consume challenge immediately so old answers cannot be reused
    pendingChallenges.delete(key);

    const rawAns = Number.parseInt(String(interaction.fields.getTextInputValue('vrf_answer') || '').trim(), 10);
    if (!Number.isFinite(rawAns) || rawAns !== stored.answer) {
      const nextCh = createMathChallenge(interaction.guildId, interaction.user.id);
      return interaction.reply({
        content: `❌ Incorrect answer. Please click the verify button again to try a new math question (next challenge prepared: \`${nextCh.question} = ?\`).`,
        flags: MessageFlags.Ephemeral,
      });
    }

    const cfg = getVerifyConfig(interaction.guildId);
    const db = getDb();
    db.prepare(`
      INSERT INTO verification_records (guild_id, user_id, role_id, verified_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(guild_id, user_id) DO UPDATE SET
        role_id = excluded.role_id,
        verified_at = excluded.verified_at
    `).run(interaction.guildId, interaction.user.id, cfg.role_id || null, Date.now());

    if (cfg.role_id) {
      const role = await interaction.guild.roles.fetch(cfg.role_id).catch(() => null);
      const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
      if (role && member && !member.roles.cache.has(role.id)) {
        await member.roles.add(role, 'Repscore.eu math verification passed');
      }
    }

    return interaction.reply({
      content: '✅ Verification successful! Your role has been assigned.',
      flags: MessageFlags.Ephemeral,
    });
  },
};
