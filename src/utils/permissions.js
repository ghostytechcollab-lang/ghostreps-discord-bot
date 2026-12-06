'use strict';

const { PermissionFlagsBits } = require('discord.js');

function hasAdminOrManageGuild(memberOrPermissions) {
  if (!memberOrPermissions) return false;
  const perms = memberOrPermissions.permissions || memberOrPermissions;
  if (!perms || typeof perms.has !== 'function') return false;
  return perms.has(PermissionFlagsBits.Administrator) || perms.has(PermissionFlagsBits.ManageGuild);
}

function getMissingChannelPermissions(channel, botUserId, requiredFlags) {
  if (!channel || !botUserId) return requiredFlags || [];
  const perms = channel.permissionsFor(botUserId);
  if (!perms) return requiredFlags || [];
  return (requiredFlags || []).filter((flag) => !perms.has(flag));
}

const REQUIRED_OUTPUT_CHANNEL_PERMS = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.EmbedLinks,
];

const REQUIRED_MONITOR_CHANNEL_PERMS = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.ReadMessageHistory,
];

module.exports = {
  hasAdminOrManageGuild,
  getMissingChannelPermissions,
  REQUIRED_OUTPUT_CHANNEL_PERMS,
  REQUIRED_MONITOR_CHANNEL_PERMS,
};
