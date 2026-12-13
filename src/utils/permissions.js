'use strict';

const { PermissionFlagsBits } = require('discord.js');

// IDs wskazane przez administratora projektu jako jedyne role administracyjne.
const QC_ADMIN_ROLE_IDS = Object.freeze([
  '1578927990161678571',
  '1565040966874828830',
  '1563932739344928974',
  '1563932739344928975',
  '1563932739344928973',
  '1399458226298294344',
]);

function hasQcAdminRole(member) {
  const roles = member && member.roles && member.roles.cache;
  if (!roles || typeof roles.has !== 'function') return false;
  return QC_ADMIN_ROLE_IDS.some((id) => roles.has(id));
}

// Panel administracyjny i moduły uprzywilejowane są ograniczone do jawnej listy ról.
function hasAdminOrManageGuild(memberOrPermissions) {
  return hasQcAdminRole(memberOrPermissions);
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
  QC_ADMIN_ROLE_IDS,
  hasQcAdminRole,
  hasAdminOrManageGuild,
  getMissingChannelPermissions,
  REQUIRED_OUTPUT_CHANNEL_PERMS,
  REQUIRED_MONITOR_CHANNEL_PERMS,
};
