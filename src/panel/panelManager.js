'use strict';

const crypto = require('crypto');
const {
  MessageFlags,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
} = require('discord.js');
const {
  hasAdminOrManageGuild,
  getMissingChannelPermissions,
  REQUIRED_MONITOR_CHANNEL_PERMS,
  REQUIRED_OUTPUT_CHANNEL_PERMS,
} = require('../utils/permissions');
const { getGuildConfig, updateGuildConfig, resetGuildConfig } = require('../database/repositories/guildRepo');
const {
  getMonitoredChannels,
  setMonitoredChannels,
  getOutputChannels,
  setOutputChannels,
  getConverterMonitoredChannels,
  setConverterMonitoredChannels,
  getConverterOutputChannels,
  setConverterOutputChannels,
} = require('../database/repositories/channelRepo');
const { togglePlatform } = require('../database/repositories/platformRepo');
const {
  togglePresetAgent,
  createCustomAgent,
  getCustomAgentById,
  updateCustomAgent,
  setCustomAgentLogo,
  toggleCustomAgent,
  deleteCustomAgent,
  getCustomAgents,
  getGuildPresetAgents,
  getAllActiveAgentsForGuild,
  setAgentLogoForGuild,
  getQcFinderConfig,
  updateQcFinderConfig,
} = require('../database/repositories/agentRepo');
const { addAuditLog } = require('../database/repositories/auditRepo');
const {
  validateAgentInput,
  normalizeHexColor,
  isValidHttpUrl,
  parseButtonEmoji,
} = require('../utils/validators');
const { resolveConvertedUrl } = require('../services/converterService');
const { buildAgentTargetUrl, buildRepscoreQcUrl } = require('../linking/agentConverter');
const { renderGeneralSection, buildTtlModal } = require('./sections/generalSection');
const { renderChannelsSection } = require('./sections/channelsSection');
const { renderPlatformsSection } = require('./sections/platformsSection');
const {
  renderAgentsSection,
  buildAgentLogoModal,
  buildCustomAgentModal,
  buildTestLinkModal,
} = require('./sections/agentsSection');
const {
  renderEmbedSection,
  buildConverterEmbedModal,
  buildEmbedStyleModal,
  buildEmbedMetaModal,
} = require('./sections/embedSection');
const { renderStatsSection } = require('./sections/statsSection');
const {
  renderTrackingSection,
  buildTrackingCustomizeModal,
  buildTrackingTestModal,
} = require('./sections/trackingSection');
const { getTrackingConfig, updateTrackingConfig } = require('../database/repositories/trackingRepo');
const { buildPublicTrackingPanelMessage, deliverTrackingResultToUser } = require('../services/trackingService');
const { buildPreviewEmbed } = require('./embedPreview');
const { logger } = require('../utils/logger');

const PANEL_TTL_MS = 15 * 60 * 1000;
const LOGO_UPLOAD_TTL_MS = 5 * 60 * 1000;

const panelSessions = new Map();
// key: `${guildId}:${userId}` -> { targetType: 'preset'|'custom'|'qc_finder', targetIdOrSlug, targetName, channelId, expiresAt }
const pendingLogoUploads = new Map();

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [sid, s] of panelSessions.entries()) {
    if (now > s.expiresAt) {
      panelSessions.delete(sid);
    }
  }
  for (const [k, req] of pendingLogoUploads.entries()) {
    if (now > req.expiresAt) {
      pendingLogoUploads.delete(k);
    }
  }
}, 60000);
if (typeof cleanupTimer.unref === 'function') {
  cleanupTimer.unref();
}

function createPanelSession(guildId, userId) {
  const sessionId = crypto.randomBytes(8).toString('hex');
  const session = {
    sessionId,
    guildId,
    userId,
    timeframe: '7d',
    channelMode: 'converter',
    confirmReset: false,
    expiresAt: Date.now() + PANEL_TTL_MS,
  };
  panelSessions.set(sessionId, session);
  return session;
}

function getPanelSession(sessionId) {
  const s = panelSessions.get(sessionId);
  if (!s) return null;
  if (Date.now() > s.expiresAt) {
    panelSessions.delete(sessionId);
    return null;
  }
  s.expiresAt = Date.now() + PANEL_TTL_MS;
  return s;
}

/**
 * Tworzy emoji na serwerze Discord z przeslanego obrazka (z galerii lub bezpiecznego URL Discord CDN)
 * i zwraca jego sformatowany ciag `<:nazwa:id>`.
 */
async function createGuildEmojiFromImage(guild, rawName, imageUrl) {
  if (!guild) {
    throw new Error('Brak kontekstu serwera Discord.');
  }
  const me = guild.members.me || (await guild.members.fetchMe().catch(() => null));
  if (me && !me.permissions.has(PermissionFlagsBits.ManageGuildExpressions)) {
    throw new Error('Bot nie ma uprawnienia **Zarzadzanie wyrazeniami** (Manage Expressions / Create Expressions) na tym serwerze.');
  }

  const safeEmojiName =
    String(rawName || 'agent_logo')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 28) || 'agent_logo';

  const created = await guild.emojis.create({
    attachment: imageUrl,
    name: `qc_${safeEmojiName}`.slice(0, 32),
  });

  return {
    id: created.id,
    name: created.name,
    formatted: `<:${created.name}:${created.id}>`,
  };
}

/**
 * Obsluguje wiadomosc uzytkownika, ktory po kliknieciu "Dodaj logo" wybral zdjecie ze swojej galerii
 * (zalacznik w wiadomosci) lub wkleil emoji / URL obrazka.
 */
async function tryHandlePendingLogoAttachment(message) {
  if (!message || !message.inGuild() || !message.guildId || !message.author) return false;
  const key = `${message.guildId}:${message.author.id}`;
  const pending = pendingLogoUploads.get(key);
  if (!pending) return false;

  if (Date.now() > pending.expiresAt) {
    pendingLogoUploads.delete(key);
    return false;
  }

  if (pending.channelId && message.channel.id !== pending.channelId) {
    return false;
  }

  const text = (message.content || '').trim();
  if (text.toLowerCase() === 'anuluj' || text.toLowerCase() === 'cancel') {
    pendingLogoUploads.delete(key);
    await message.reply({ content: 'Anulowano dodawanie logo.', allowedMentions: { repliedUser: false } }).catch(() => null);
    return true;
  }

  const imageAttachment = message.attachments.find(
    (att) =>
      (att.contentType && att.contentType.startsWith('image/')) ||
      /\.(png|jpe?g|webp|gif)(\?|$)/i.test(att.name || att.url || '')
  );

  let appliedEmojiFormatted = null;
  let appliedEmojiId = null;
  let appliedLogoUrl = '';

  try {
    if (imageAttachment && imageAttachment.url) {
      const created = await createGuildEmojiFromImage(message.guild, pending.targetName, imageAttachment.url);
      appliedEmojiFormatted = created.formatted;
      appliedEmojiId = created.id;
      appliedLogoUrl = imageAttachment.url;
    } else if (text) {
      const parsedEmoji = parseButtonEmoji(text);
      if (parsedEmoji) {
        appliedEmojiFormatted = parsedEmoji.formatted;
        appliedEmojiId = parsedEmoji.id || null;
      } else if (isValidHttpUrl(text)) {
        const created = await createGuildEmojiFromImage(message.guild, pending.targetName, text);
        appliedEmojiFormatted = created.formatted;
        appliedEmojiId = created.id;
        appliedLogoUrl = text;
      } else {
        await message
          .reply({
            content:
              'Wyslij **zdjecie ze swojej galerii** (jako zalacznik), wpisz **emoji** (np. `<:logo:123456>`) lub wpisz `anuluj`.',
            allowedMentions: { repliedUser: false },
          })
          .catch(() => null);
        return true;
      }
    } else {
      return false;
    }

    if (pending.targetType === 'preset') {
      setAgentLogoForGuild(message.guildId, pending.targetIdOrSlug, {
        emojiValue: appliedEmojiFormatted,
        emojiId: appliedEmojiId,
        logoUrl: appliedLogoUrl,
      });
    } else if (pending.targetType === 'custom') {
      setCustomAgentLogo(message.guildId, Number.parseInt(pending.targetIdOrSlug, 10), appliedEmojiFormatted);
    } else if (pending.targetType === 'qc_finder') {
      updateQcFinderConfig(message.guildId, {
        logo_emoji: appliedEmojiFormatted,
        logo_emoji_id: appliedEmojiId,
        logo_url: appliedLogoUrl,
      });
    }

    pendingLogoUploads.delete(key);
    addAuditLog(
      message.guildId,
      message.author.id,
      'SET_LOGO_FROM_GALLERY',
      `target=${pending.targetName}, emoji=${appliedEmojiFormatted}`
    );

    await message
      .reply({
        content: `✅ Zapisano nowe logo dla **${pending.targetName}**: ${appliedEmojiFormatted}`,
        allowedMentions: { repliedUser: false },
      })
      .catch(() => null);
    return true;
  } catch (err) {
    pendingLogoUploads.delete(key);
    await message
      .reply({
        content: `❌ Nie udalo sie ustawic logo dla **${pending.targetName}**: ${err.message}`,
        allowedMentions: { repliedUser: false },
      })
      .catch(() => null);
    return true;
  }
}

function renderPanelHome(guildId, sessionId) {
  const cfg = getGuildConfig(guildId);
  const isEn = cfg.language === 'en';
  const qcMon = getMonitoredChannels(guildId);
  const convMon = getConverterMonitoredChannels(guildId);
  const activeAgents = getAllActiveAgentsForGuild(guildId);

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(cfg.embed_color))
    .setTitle(isEn ? 'Repscore.eu — Server Configuration Panel' : 'Repscore.eu — Panel Konfiguracji Serwera')
    .setDescription(
      isEn
        ? 'Select a configuration section below. Every server has completely isolated settings in SQLite.'
        : 'Wybierz sekcje konfiguracji ponizej. Kazdy serwer posiada w pelni osobny panel i niezalezne ustawienia w bazie.'
    )
    .addFields(
      { name: isEn ? 'Bot Status' : 'Status bota', value: cfg.bot_enabled ? '✅ Active' : '⛔ Paused', inline: true },
      { name: '🔄 Link Converter', value: cfg.converter_enabled ? `✅ ON (${convMon.length} ch.)` : '⛔ OFF', inline: true },
      { name: '📸 QC Finder', value: cfg.auto_detect ? `✅ ON (${qcMon.length} ch.)` : '⛔ OFF', inline: true },
      { name: isEn ? 'Active Agent Buttons' : 'Aktywne przyciski agentow', value: `**${activeAgents.length}**`, inline: true },
      { name: isEn ? 'Dup TTL' : 'Czas duplikatu', value: `\`${cfg.duplicate_ttl_hours}h\``, inline: true },
      { name: isEn ? 'Language' : 'Jezyk', value: `\`${cfg.language.toUpperCase()}\``, inline: true }
    );

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`pnl_sec:general:${sessionId}`)
      .setLabel(isEn ? 'A. General' : 'A. Ogolne')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`pnl_sec:channels:${sessionId}`)
      .setLabel(isEn ? 'B. Channels' : 'B. Kanaly')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`pnl_sec:platforms:${sessionId}`)
      .setLabel(isEn ? 'C. Platforms' : 'C. Platformy')
      .setStyle(ButtonStyle.Primary)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`pnl_sec:agents:${sessionId}:0`)
      .setLabel(isEn ? 'D. Agents & Logos' : 'D. Agenci i Logo')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`pnl_sec:embed:${sessionId}`)
      .setLabel(isEn ? 'E. Embeds & QC Logo' : 'E. Embedy i Logo QC')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_sec:stats:${sessionId}`)
      .setLabel(isEn ? 'F. Stats' : 'F. Statystyki')
      .setStyle(ButtonStyle.Secondary)
  );

  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`pnl_sec:tracking:${sessionId}`)
      .setLabel(isEn ? 'G. Parcel Tracking' : 'G. Parcel Tracking')
      .setEmoji('📦')
      .setStyle(ButtonStyle.Success)
  );

  return { embeds: [embed], components: [row1, row2, row3] };
}

async function openPanelCommand(interaction) {
  if (!interaction.inGuild() || !interaction.guildId) {
    return interaction.reply({
      content: 'Komenda `/panel` dziala wylacznie na serwerach Discord.',
      flags: MessageFlags.Ephemeral,
    });
  }

  if (!hasAdminOrManageGuild(interaction.member)) {
    return interaction.reply({
      content: 'Wymagane uprawnienie **Zarzadzanie serwerem** (Manage Server) lub **Administrator**.',
      flags: MessageFlags.Ephemeral,
    });
  }

  const session = createPanelSession(interaction.guildId, interaction.user.id);
  const payload = renderPanelHome(interaction.guildId, session.sessionId);

  return interaction.reply({
    ...payload,
    flags: MessageFlags.Ephemeral,
  });
}

function authorizePanelInteraction(interaction, sessionId) {
  if (!interaction.inGuild() || !interaction.guildId) {
    return { ok: false, message: 'Interakcja dostepna tylko na serwerze.' };
  }
  if (!hasAdminOrManageGuild(interaction.member)) {
    return { ok: false, message: 'Brak uprawnien do obslugi panelu konfiguracyjnego.' };
  }
  const session = getPanelSession(sessionId);
  if (!session) {
    return { ok: false, message: 'Sesja panelu wygasla. Wpisz ponownie `/panel`.' };
  }
  if (session.userId !== interaction.user.id) {
    return { ok: false, message: 'Ten panel zostal otwarty przez innego administratora.' };
  }
  if (session.guildId !== interaction.guildId) {
    return { ok: false, message: 'Niezgodnosc identyfikatora serwera (guildId).' };
  }
  return { ok: true, session };
}

function extractSessionIdFromCustomId(customId) {
  const parts = customId.split(':');
  if (
    customId.startsWith('pnl_agt_page:') ||
    customId.startsWith('pnl_agt_add_modal:') ||
    customId.startsWith('pnl_agt_test_modal:') ||
    customId.startsWith('pnl_agt_custom_manage:') ||
    customId.startsWith('pnl_agt_btn:') ||
    customId.startsWith('pnl_sec:agents:')
  ) {
    return parts[parts.length - 2];
  }
  return parts[parts.length - 1];
}

async function handlePanelComponent(interaction) {
  const parts = interaction.customId.split(':');
  const action = parts[0];
  const sessionId = extractSessionIdFromCustomId(interaction.customId);

  const auth = authorizePanelInteraction(interaction, sessionId);
  if (!auth.ok) {
    return interaction.reply({ content: auth.message, flags: MessageFlags.Ephemeral });
  }

  const { session } = auth;
  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const botUserId = interaction.client.user ? interaction.client.user.id : null;

  if (action === 'pnl_home') {
    session.confirmReset = false;
    return interaction.update(renderPanelHome(guildId, session.sessionId));
  }

  if (action === 'pnl_sec') {
    const secName = parts[1];
    session.confirmReset = false;
    if (secName === 'general') {
      return interaction.update(renderGeneralSection(guildId, session.sessionId, false));
    }
    if (secName === 'channels') {
      return interaction.update(
        renderChannelsSection(guildId, session.sessionId, interaction.guild, botUserId, session.channelMode)
      );
    }
    if (secName === 'platforms') {
      return interaction.update(renderPlatformsSection(guildId, session.sessionId));
    }
    if (secName === 'agents') {
      const page = Number.parseInt(parts[3] || '0', 10) || 0;
      return interaction.update(renderAgentsSection(guildId, session.sessionId, page));
    }
    if (secName === 'embed') {
      return interaction.update(renderEmbedSection(guildId, session.sessionId));
    }
    if (secName === 'stats') {
      return interaction.update(renderStatsSection(guildId, session.sessionId, session.timeframe, true));
    }
    if (secName === 'tracking') {
      return interaction.update(renderTrackingSection(guildId, session.sessionId));
    }
  }

  // Sekcja A: General
  if (action === 'pnl_gen_bot') {
    const cfg = getGuildConfig(guildId);
    const next = !cfg.bot_enabled;
    updateGuildConfig(guildId, { bot_enabled: next ? 1 : 0 });
    addAuditLog(guildId, userId, 'TOGGLE_BOT', `bot_enabled=${next}`);
    return interaction.update(renderGeneralSection(guildId, session.sessionId, false));
  }

  if (action === 'pnl_gen_detect') {
    const cfg = getGuildConfig(guildId);
    const next = !cfg.auto_detect;
    updateGuildConfig(guildId, { auto_detect: next ? 1 : 0 });
    addAuditLog(guildId, userId, 'TOGGLE_AUTO_DETECT', `auto_detect=${next}`);
    return interaction.update(renderGeneralSection(guildId, session.sessionId, false));
  }

  if (action === 'pnl_gen_photos') {
    const cfg = getGuildConfig(guildId);
    const next = !cfg.auto_send_photos;
    updateGuildConfig(guildId, { auto_send_photos: next ? 1 : 0 });
    addAuditLog(guildId, userId, 'TOGGLE_GALLERY_BTN', `auto_send_photos=${next}`);
    return interaction.update(renderGeneralSection(guildId, session.sessionId, false));
  }

  if (action === 'pnl_gen_ttl_modal') {
    const cfg = getGuildConfig(guildId);
    return interaction.showModal(buildTtlModal(session.sessionId, cfg.duplicate_ttl_hours));
  }

  if (action === 'pnl_gen_lang') {
    const chosen = interaction.values && interaction.values[0];
    if (chosen === 'pl' || chosen === 'en') {
      updateGuildConfig(guildId, { language: chosen });
      addAuditLog(guildId, userId, 'SET_LANGUAGE', `language=${chosen}`);
    }
    return interaction.update(renderGeneralSection(guildId, session.sessionId, false));
  }

  if (action === 'pnl_gen_reset_ask') {
    session.confirmReset = true;
    return interaction.update(renderGeneralSection(guildId, session.sessionId, true));
  }

  if (action === 'pnl_gen_reset_confirm') {
    resetGuildConfig(guildId);
    session.confirmReset = false;
    addAuditLog(guildId, userId, 'RESET_GUILD_CONFIG', 'Zresetowano ustawienia serwera');
    return interaction.update(renderGeneralSection(guildId, session.sessionId, false));
  }

  // Sekcja B: Channels (Link Converter & QC Finder)
  if (action === 'pnl_ch_mode') {
    session.channelMode = parts[1] === 'qc' ? 'qc' : 'converter';
    return interaction.update(
      renderChannelsSection(guildId, session.sessionId, interaction.guild, botUserId, session.channelMode)
    );
  }

  if (action === 'pnl_ch_conv_mon') {
    setConverterMonitoredChannels(guildId, interaction.values || []);
    addAuditLog(guildId, userId, 'SET_CONVERTER_MONITORED', `count=${(interaction.values || []).length}`);
    return interaction.update(
      renderChannelsSection(guildId, session.sessionId, interaction.guild, botUserId, 'converter')
    );
  }

  if (action === 'pnl_ch_conv_out') {
    setConverterOutputChannels(guildId, interaction.values || []);
    addAuditLog(guildId, userId, 'SET_CONVERTER_OUTPUT', `count=${(interaction.values || []).length}`);
    return interaction.update(
      renderChannelsSection(guildId, session.sessionId, interaction.guild, botUserId, 'converter')
    );
  }

  if (action === 'pnl_ch_clear_conv_mon') {
    setConverterMonitoredChannels(guildId, []);
    return interaction.update(
      renderChannelsSection(guildId, session.sessionId, interaction.guild, botUserId, 'converter')
    );
  }

  if (action === 'pnl_ch_clear_conv_out') {
    setConverterOutputChannels(guildId, []);
    return interaction.update(
      renderChannelsSection(guildId, session.sessionId, interaction.guild, botUserId, 'converter')
    );
  }

  if (action === 'pnl_ch_monitor') {
    setMonitoredChannels(guildId, interaction.values || []);
    addAuditLog(guildId, userId, 'SET_MONITORED_CHANNELS', `count=${(interaction.values || []).length}`);
    return interaction.update(
      renderChannelsSection(guildId, session.sessionId, interaction.guild, botUserId, 'qc')
    );
  }

  if (action === 'pnl_ch_output') {
    setOutputChannels(guildId, interaction.values || []);
    addAuditLog(guildId, userId, 'SET_OUTPUT_CHANNELS', `count=${(interaction.values || []).length}`);
    return interaction.update(
      renderChannelsSection(guildId, session.sessionId, interaction.guild, botUserId, 'qc')
    );
  }

  if (action === 'pnl_ch_clear_mon') {
    setMonitoredChannels(guildId, []);
    return interaction.update(
      renderChannelsSection(guildId, session.sessionId, interaction.guild, botUserId, 'qc')
    );
  }

  if (action === 'pnl_ch_clear_out') {
    setOutputChannels(guildId, []);
    return interaction.update(
      renderChannelsSection(guildId, session.sessionId, interaction.guild, botUserId, 'qc')
    );
  }

  if (action === 'pnl_ch_check') {
    const convMon = getConverterMonitoredChannels(guildId);
    const convOut = getConverterOutputChannels(guildId);
    const mon = getMonitoredChannels(guildId);
    const out = getOutputChannels(guildId);
    const lines = [];

    for (const m of convMon) {
      const ch = interaction.guild.channels.cache.get(m.channel_id);
      const missing = ch ? getMissingChannelPermissions(ch, botUserId, REQUIRED_MONITOR_CHANNEL_PERMS) : ['Brak kanalu'];
      lines.push(`Converter Nasluch <#${m.channel_id}>: ${missing.length === 0 ? '✅ OK' : `⚠️ Brak: ${missing.join(', ')}`}`);
    }
    for (const o of convOut) {
      const ch = interaction.guild.channels.cache.get(o.channel_id);
      const missing = ch ? getMissingChannelPermissions(ch, botUserId, REQUIRED_OUTPUT_CHANNEL_PERMS) : ['Brak kanalu'];
      lines.push(`Converter Wyniki <#${o.channel_id}>: ${missing.length === 0 ? '✅ OK' : `⚠️ Brak: ${missing.join(', ')}`}`);
    }
    for (const m of mon) {
      const ch = interaction.guild.channels.cache.get(m.channel_id);
      const missing = ch ? getMissingChannelPermissions(ch, botUserId, REQUIRED_MONITOR_CHANNEL_PERMS) : ['Brak kanalu'];
      lines.push(`QC Nasluch <#${m.channel_id}>: ${missing.length === 0 ? '✅ OK' : `⚠️ Brak: ${missing.join(', ')}`}`);
    }
    for (const o of out) {
      const ch = interaction.guild.channels.cache.get(o.channel_id);
      const missing = ch ? getMissingChannelPermissions(ch, botUserId, REQUIRED_OUTPUT_CHANNEL_PERMS) : ['Brak kanalu'];
      lines.push(`QC Wyniki <#${o.channel_id}>: ${missing.length === 0 ? '✅ OK' : `⚠️ Brak: ${missing.join(', ')}`}`);
    }

    return interaction.reply({
      content: lines.length > 0 ? lines.join('\n').slice(0, 1900) : 'Nie skonfigurowano jeszcze zadnych kanalow.',
      flags: MessageFlags.Ephemeral,
    });
  }

  // Sekcja C: Platforms
  if (action === 'pnl_plt_toggle') {
    const platformKey = parts[1];
    togglePlatform(guildId, platformKey);
    addAuditLog(guildId, userId, 'TOGGLE_PLATFORM', `platform=${platformKey}`);
    return interaction.update(renderPlatformsSection(guildId, session.sessionId));
  }

  // Sekcja D: Agents & Logos
  if (action === 'pnl_agt_page') {
    const targetPage = Number.parseInt(parts[2] || '0', 10) || 0;
    return interaction.update(renderAgentsSection(guildId, session.sessionId, targetPage));
  }

  if (action === 'pnl_agt_btn') {
    const kind = parts[1];
    const numId = Number.parseInt(parts[2], 10);
    const page = Number.parseInt(parts[4] || '0', 10) || 0;
    if (kind === 'preset' && Number.isFinite(numId)) {
      togglePresetAgent(guildId, numId);
      addAuditLog(guildId, userId, 'TOGGLE_PRESET_AGENT', `agentId=${numId}`);
    } else if (kind === 'custom' && Number.isFinite(numId)) {
      toggleCustomAgent(guildId, numId);
      addAuditLog(guildId, userId, 'TOGGLE_CUSTOM_AGENT', `customAgentId=${numId}`);
    }
    return interaction.update(renderAgentsSection(guildId, session.sessionId, page));
  }

  if (action === 'pnl_agt_custom_manage') {
    const page = Number.parseInt(parts[2] || '0', 10) || 0;
    const selected = interaction.values && interaction.values[0];
    if (selected) {
      const segs = selected.split(':');
      const op = segs[0];
      const kind = segs[1];
      const numId = Number.parseInt(segs[2], 10);

      if (op === 'logo') {
        let targetName = 'Agent';
        let targetIdOrSlug = String(numId);
        let currentLogo = '';

        if (kind === 'preset') {
          const preset = getGuildPresetAgents(guildId).find((p) => p.id === numId);
          if (preset) {
            targetName = preset.name;
            targetIdOrSlug = preset.slug;
            currentLogo = preset.logoEmoji || '';
          }
        } else if (kind === 'custom') {
          const custom = getCustomAgentById(guildId, numId);
          if (custom) {
            targetName = custom.name;
            targetIdOrSlug = String(custom.id);
            currentLogo = custom.logoEmoji || '';
          }
        }

        // Zarejestruj sesje oczekiwania na zdjecie z galerii na wypadek gdy user chce wyslac plik w czacie
        pendingLogoUploads.set(`${guildId}:${userId}`, {
          targetType: kind,
          targetIdOrSlug,
          targetName,
          channelId: interaction.channel ? interaction.channel.id : null,
          expiresAt: Date.now() + LOGO_UPLOAD_TTL_MS,
        });

        return interaction.showModal(
          buildAgentLogoModal(session.sessionId, page, `${kind}:${targetIdOrSlug}`, targetName, currentLogo)
        );
      }

      if (op === 'delete' && kind === 'custom' && Number.isFinite(numId)) {
        deleteCustomAgent(guildId, numId);
        addAuditLog(guildId, userId, 'DELETE_CUSTOM_AGENT', `customAgentId=${numId}`);
        return interaction.update(renderAgentsSection(guildId, session.sessionId, page));
      }

      if (op === 'edit' && kind === 'custom' && Number.isFinite(numId)) {
        const existingAgent = getCustomAgentById(guildId, numId);
        if (!existingAgent) {
          return interaction.reply({ content: 'Nie znaleziono agenta do edycji.', flags: MessageFlags.Ephemeral });
        }
        return interaction.showModal(buildCustomAgentModal(session.sessionId, page, existingAgent));
      }
    }
    return interaction.update(renderAgentsSection(guildId, session.sessionId, page));
  }

  if (action === 'pnl_agt_add_modal') {
    const page = Number.parseInt(parts[2] || '0', 10) || 0;
    return interaction.showModal(buildCustomAgentModal(session.sessionId, page, null));
  }

  if (action === 'pnl_agt_test_modal') {
    const page = Number.parseInt(parts[2] || '0', 10) || 0;
    return interaction.showModal(buildTestLinkModal(session.sessionId, page));
  }

  // Sekcja E: Embeds & QC Finder Logo
  if (action === 'pnl_emb_conv_modal') {
    const cfg = getGuildConfig(guildId);
    const qcFinderCfg = getQcFinderConfig(guildId);
    return interaction.showModal(buildConverterEmbedModal(session.sessionId, cfg, qcFinderCfg));
  }

  if (action === 'pnl_emb_qc_logo') {
    const qcFinderCfg = getQcFinderConfig(guildId);
    pendingLogoUploads.set(`${guildId}:${userId}`, {
      targetType: 'qc_finder',
      targetIdOrSlug: 'qc_finder',
      targetName: 'QC Finder (Sprawdź QC)',
      channelId: interaction.channel ? interaction.channel.id : null,
      expiresAt: Date.now() + LOGO_UPLOAD_TTL_MS,
    });

    return interaction.showModal(
      buildAgentLogoModal(
        session.sessionId,
        0,
        'qc_finder:qc_finder',
        'QC Finder (Sprawdź QC)',
        qcFinderCfg.logo_emoji || '🔍'
      )
    );
  }

  if (action === 'pnl_emb_style_modal') {
    const cfg = getGuildConfig(guildId);
    return interaction.showModal(buildEmbedStyleModal(session.sessionId, cfg));
  }

  if (action === 'pnl_emb_meta_modal') {
    const cfg = getGuildConfig(guildId);
    return interaction.showModal(buildEmbedMetaModal(session.sessionId, cfg));
  }

  if (action === 'pnl_emb_toggle_field') {
    const fieldKey = interaction.values && interaction.values[0];
    const allowed = ['show_provider', 'show_photos_count', 'show_batches', 'show_sku', 'show_preview'];
    if (fieldKey && allowed.includes(fieldKey)) {
      const cfg = getGuildConfig(guildId);
      updateGuildConfig(guildId, { [fieldKey]: cfg[fieldKey] ? 0 : 1 });
      addAuditLog(guildId, userId, 'TOGGLE_EMBED_FIELD', `field=${fieldKey}`);
    }
    return interaction.update(renderEmbedSection(guildId, session.sessionId));
  }

  if (action === 'pnl_emb_preview') {
    const previewEmbed = buildPreviewEmbed(guildId);
    return interaction.reply({
      embeds: [previewEmbed],
      flags: MessageFlags.Ephemeral,
    });
  }

  // Sekcja F: Stats
  if (action === 'pnl_stats_tf') {
    const tf = interaction.values && interaction.values[0];
    if (['24h', '7d', '30d', 'all'].includes(tf)) {
      session.timeframe = tf;
    }
    return interaction.update(renderStatsSection(guildId, session.sessionId, session.timeframe, true));
  }

// Sekcja G: Parcel Tracking
  if (action === 'pnl_trk_channel') {
    const selectedChId = interaction.values && interaction.values[0];
    if (selectedChId) {
      updateTrackingConfig(guildId, { panel_channel_id: selectedChId });
      addAuditLog(guildId, userId, 'SET_TRACKING_CHANNEL', `channelId=${selectedChId}`);
    }
    return interaction.update(renderTrackingSection(guildId, session.sessionId));
  }

  if (action === 'pnl_trk_toggle') {
    const trk = getTrackingConfig(guildId);
    const next = !trk.enabled;
    updateTrackingConfig(guildId, { enabled: next ? 1 : 0 });
    addAuditLog(guildId, userId, 'TOGGLE_TRACKING', `enabled=${next}`);
    return interaction.update(renderTrackingSection(guildId, session.sessionId));
  }

  if (action === 'pnl_trk_mode') {
    const trk = getTrackingConfig(guildId);
    const nextMode = trk.delivery_mode === 'dm' ? 'channel' : 'dm';
    updateTrackingConfig(guildId, { delivery_mode: nextMode });
    addAuditLog(guildId, userId, 'SET_TRACKING_DELIVERY_MODE', `mode=${nextMode}`);
    return interaction.update(renderTrackingSection(guildId, session.sessionId));
  }

  if (action === 'pnl_trk_lang') {
    const trk = getTrackingConfig(guildId);
    const nextLang = trk.language === 'en' ? 'pl' : 'en';
    updateTrackingConfig(guildId, { language: nextLang });
    addAuditLog(guildId, userId, 'SET_TRACKING_LANGUAGE', `lang=${nextLang}`);
    return interaction.update(renderTrackingSection(guildId, session.sessionId));
  }

  if (action === 'pnl_trk_publish') {
    const trk = getTrackingConfig(guildId);
    if (!trk.panel_channel_id) {
      return interaction.reply({
        content: 'Najpierw wybierz kanał, na który ma zostać wysłany embed Parcel Tracking.',
        flags: MessageFlags.Ephemeral,
      });
    }
    const targetCh =
      interaction.guild.channels.cache.get(trk.panel_channel_id) ||
      (await interaction.guild.channels.fetch(trk.panel_channel_id).catch(() => null));

    if (!targetCh || !targetCh.isTextBased()) {
      return interaction.reply({
        content: 'Nie udało się odnaleźć wybranego kanału tekstowego.',
        flags: MessageFlags.Ephemeral,
      });
    }

    try {
      const publicPanelPayload = buildPublicTrackingPanelMessage(guildId);
      const sentMsg = await targetCh.send(publicPanelPayload);
      updateTrackingConfig(guildId, { panel_message_id: sentMsg.id });
      addAuditLog(guildId, userId, 'PUBLISH_TRACKING_PANEL', `channelId=${targetCh.id}, msgId=${sentMsg.id}`);
      return interaction.reply({
        content: `✅ Wysłano panel **Parcel Tracking** na kanał <#${targetCh.id}>!`,
        flags: MessageFlags.Ephemeral,
      });
    } catch (err) {
      return interaction.reply({
        content: `❌ Nie udało się wysłać panelu na kanał <#${targetCh.id}>: ${err.message}`,
        flags: MessageFlags.Ephemeral,
      });
    }
  }

  if (action === 'pnl_trk_edit_modal') {
    const trk = getTrackingConfig(guildId);
    return interaction.showModal(buildTrackingCustomizeModal(session.sessionId, trk));
  }

  if (action === 'pnl_trk_test_modal') {
    return interaction.showModal(buildTrackingTestModal(session.sessionId));
  }

  return interaction.reply({ content: 'Nieznana akcja panelu.', flags: MessageFlags.Ephemeral });
}

async function handlePanelModal(interaction) {
  const parts = interaction.customId.split(':');
  const action = parts[0];
  const sessionId = parts[1];
  const page = Number.parseInt(parts[2] || '0', 10) || 0;

  const auth = authorizePanelInteraction(interaction, sessionId);
  if (!auth.ok) {
    return interaction.reply({ content: auth.message, flags: MessageFlags.Ephemeral });
  }

  const { session } = auth;
  const guildId = interaction.guildId;
  const userId = interaction.user.id;

  if (action === 'pnl_modal_ttl') {
    const rawTtl = interaction.fields.getTextInputValue('ttl_hours');
    const parsedTtl = Number.parseInt(String(rawTtl).trim(), 10);
    if (!Number.isFinite(parsedTtl) || parsedTtl < 0 || parsedTtl > 8760) {
      return interaction.reply({
        content: 'Podaj poprawna liczbe godzin z zakresu 0–8760.',
        flags: MessageFlags.Ephemeral,
      });
    }
    updateGuildConfig(guildId, { duplicate_ttl_hours: parsedTtl });
    addAuditLog(guildId, userId, 'SET_DUPLICATE_TTL', `ttlHours=${parsedTtl}`);
    return interaction.update(renderGeneralSection(guildId, session.sessionId, false));
  }

  if (action === 'pnl_modal_set_logo') {
    const page = Number.parseInt(parts[2] || '0', 10) || 0;
    const targetKind = parts[3];
    const targetIdOrSlug = parts[4];
    const rawVal = (interaction.fields.getTextInputValue('logo_input') || '').trim();

    // Jesli pole zostawiono puste -> administrator przesyla zdjecie ze swojej galerii w wiadomosci na czacie
    if (!rawVal) {
      return interaction.reply({
        content:
          '📸 **Wybierz zdjecie ze swojej galerii** i wyslij je teraz na tym kanale jako zwykly obrazek (zalacznik). Bot automatycznie doda je jako logo i przypisze do wybranego przycisku! *(Wpisz `anuluj`, aby przerwac).*',
        flags: MessageFlags.Ephemeral,
      });
    }

    pendingLogoUploads.delete(`${guildId}:${userId}`);

    try {
      let emojiFormatted = '';
      let emojiId = null;
      let logoUrl = '';

      const parsedEmoji = parseButtonEmoji(rawVal);
      if (parsedEmoji) {
        emojiFormatted = parsedEmoji.formatted;
        emojiId = parsedEmoji.id || null;
      } else if (isValidHttpUrl(rawVal)) {
        const created = await createGuildEmojiFromImage(interaction.guild, targetIdOrSlug, rawVal);
        emojiFormatted = created.formatted;
        emojiId = created.id;
        logoUrl = rawVal;
      } else {
        return interaction.reply({
          content: 'Podaj poprawne emoji Discorda (np. `<:logo:123456>`), URL obrazka (`https://...`) lub zostaw pole puste, aby przeslac zdjecie z galerii.',
          flags: MessageFlags.Ephemeral,
        });
      }

      if (targetKind === 'preset') {
        setAgentLogoForGuild(guildId, targetIdOrSlug, {
          emojiValue: emojiFormatted,
          emojiId,
          logoUrl,
        });
        return interaction.update(renderAgentsSection(guildId, session.sessionId, page));
      }

      if (targetKind === 'custom') {
        setCustomAgentLogo(guildId, Number.parseInt(targetIdOrSlug, 10), emojiFormatted);
        return interaction.update(renderAgentsSection(guildId, session.sessionId, page));
      }

      if (targetKind === 'qc_finder') {
        updateQcFinderConfig(guildId, {
          logo_emoji: emojiFormatted,
          logo_emoji_id: emojiId,
          logo_url: logoUrl,
        });
        return interaction.update(renderEmbedSection(guildId, session.sessionId));
      }
    } catch (err) {
      return interaction.reply({
        content: `Nie udalo sie ustawic logo: ${err.message}`,
        flags: MessageFlags.Ephemeral,
      });
    }
  }

  if (action === 'pnl_modal_conv_emb') {
    const convBrand = interaction.fields.getTextInputValue('conv_brand').trim();
    const convDesc = interaction.fields.getTextInputValue('conv_desc').trim();
    const convFooter = interaction.fields.getTextInputValue('conv_footer').trim();
    const convColor = interaction.fields.getTextInputValue('conv_color').trim();
    const qcBtnLabel = interaction.fields.getTextInputValue('qc_btn_label').trim();

    updateGuildConfig(guildId, {
      converter_brand_name: convBrand || 'Repscore.eu · Link Converter',
      converter_description: convDesc || 'Otwórz produkt u wybranego agenta lub sprawdź jego zdjęcia QC.',
      converter_footer: convFooter || 'Repscore.eu · Linki zakupowe',
      converter_color: normalizeHexColor(convColor, '#09090B'),
    });
    updateQcFinderConfig(guildId, {
      button_label: qcBtnLabel || 'Sprawdź QC',
    });
    addAuditLog(guildId, userId, 'UPDATE_CONVERTER_EMBED', `brand=${convBrand}`);
    return interaction.update(renderEmbedSection(guildId, session.sessionId));
  }

  if (action === 'pnl_modal_add_agent' || action === 'pnl_modal_edit_agent') {
    const name = interaction.fields.getTextInputValue('agent_name');
    const domainsRaw = interaction.fields.getTextInputValue('agent_domains');
    const convertTemplateRaw = interaction.fields.getTextInputValue('agent_convert_tpl');
    const paramsRaw = interaction.fields.getTextInputValue('agent_params');
    const regexRaw = interaction.fields.getTextInputValue('agent_regex');

    const check = validateAgentInput({ name, domainsRaw, paramsRaw, regexRaw, convertTemplateRaw });
    if (!check.valid) {
      return interaction.reply({
        content: `Blad walidacji agenta: ${check.error}`,
        flags: MessageFlags.Ephemeral,
      });
    }

    try {
      if (action === 'pnl_modal_add_agent') {
        const created = createCustomAgent(guildId, check.data);
        addAuditLog(guildId, userId, 'CREATE_CUSTOM_AGENT', `name=${created.name}`);
      } else {
        const agentId = Number.parseInt(parts[3] || '', 10);
        const updated = updateCustomAgent(guildId, agentId, check.data);
        addAuditLog(guildId, userId, 'UPDATE_CUSTOM_AGENT', `id=${agentId}, name=${updated.name}`);
      }
      return interaction.update(renderAgentsSection(guildId, session.sessionId, page));
    } catch (err) {
      return interaction.reply({
        content: `Nie udalo sie zapisac agenta: ${err.message}`,
        flags: MessageFlags.Ephemeral,
      });
    }
  }

  if (action === 'pnl_modal_test_link') {
    const sampleUrl = interaction.fields.getTextInputValue('test_url').trim();
    const activeAgents = getAllActiveAgentsForGuild(guildId);
    const qcFinderCfg = getQcFinderConfig(guildId);

    try {
      const converted = await resolveConvertedUrl(sampleUrl);
      const lines = [
        `**Test REPSAPI Link Converter (\`/v1/convert\`):**`,
        `Platforma: **${String(converted.platform).toUpperCase()}** | ID: \`${converted.id}\``,
        `Canonical: \`${converted.canonical}\``,
        `Przycisk QC: ${buildRepscoreQcUrl(converted.canonical, qcFinderCfg.target_base_url)}`,
        `**Aktywni agenci na tym serwerze:**`,
      ];

      const itemCtx = {
        platform: converted.platform,
        productId: converted.id,
        canonicalUrl: converted.canonical,
        rawUrl: sampleUrl,
      };

      for (const ag of activeAgents.slice(0, 8)) {
        const target = buildAgentTargetUrl(ag, itemCtx, converted.agents);
        if (target) {
          lines.push(`• ${ag.logoEmoji ? `${ag.logoEmoji} ` : ''}**${ag.name}**: ${target}`);
        }
      }

      return interaction.reply({
        content: lines.join('\n').slice(0, 1950),
        flags: MessageFlags.Ephemeral,
      });
    } catch (err) {
      return interaction.reply({
        content: `❌ Blad testu konwersji: ${err.message}`,
        flags: MessageFlags.Ephemeral,
      });
    }
  }

  if (action === 'pnl_modal_emb_style') {
    const embedColor = interaction.fields.getTextInputValue('embed_color').trim();
    const embedTitle = interaction.fields.getTextInputValue('embed_title').trim();
    updateGuildConfig(guildId, {
      embed_color: normalizeHexColor(embedColor),
      embed_title: embedTitle || 'Product {{product_id}}',
    });
    addAuditLog(guildId, userId, 'UPDATE_EMBED_STYLE', `color=${embedColor}`);
    return interaction.update(renderEmbedSection(guildId, session.sessionId));
  }

  if (action === 'pnl_modal_emb_meta') {
    const embedAuthor = interaction.fields.getTextInputValue('embed_author').trim();
    const embedFooter = interaction.fields.getTextInputValue('embed_footer').trim();
    const embedIconUrl = interaction.fields.getTextInputValue('embed_icon_url').trim();
    const embedThumbnailUrl = interaction.fields.getTextInputValue('embed_thumbnail_url').trim();

    if (embedIconUrl && !isValidHttpUrl(embedIconUrl)) {
      return interaction.reply({
        content: 'Niepoprawny URL ikony (musi zaczynac sie od http:// lub https://).',
        flags: MessageFlags.Ephemeral,
      });
    }
    if (embedThumbnailUrl && !isValidHttpUrl(embedThumbnailUrl)) {
      return interaction.reply({
        content: 'Niepoprawny URL miniatury (musi zaczynac sie od http:// lub https://).',
        flags: MessageFlags.Ephemeral,
      });
    }

    updateGuildConfig(guildId, {
      embed_author: embedAuthor,
      embed_footer: embedFooter,
      embed_icon_url: embedIconUrl,
      embed_thumbnail_url: embedThumbnailUrl,
    });
    addAuditLog(guildId, userId, 'UPDATE_EMBED_META', 'Zaktualizowano autora/stopke/URL');
    return interaction.update(renderEmbedSection(guildId, session.sessionId));
  }

if (action === 'pnl_modal_trk_edit') {
    const panelTitle = interaction.fields.getTextInputValue('trk_panel_title').trim();
    const btnLabel = interaction.fields.getTextInputValue('trk_btn_label').trim();
    const brandName = interaction.fields.getTextInputValue('trk_brand').trim();
    const footerText = interaction.fields.getTextInputValue('trk_footer').trim();
    const embedColor = interaction.fields.getTextInputValue('trk_color').trim();

    updateTrackingConfig(guildId, {
      panel_title: panelTitle || '🗺️ × TRACKING!',
      button_label: btnLabel || '📍 Sprawdź paczkę',
      brand_name: brandName || 'Repscore.eu',
      footer_text: footerText || '© Repscore.eu',
      embed_color: normalizeHexColor(embedColor, '#38BDF8'),
    });
    addAuditLog(guildId, userId, 'UPDATE_TRACKING_STYLE', `brand=${brandName}`);
    return interaction.update(renderTrackingSection(guildId, session.sessionId));
  }

  if (action === 'pnl_modal_trk_test') {
    const testNum = interaction.fields.getTextInputValue('trk_test_num').trim();
    return deliverTrackingResultToUser(interaction, testNum);
  }

  return interaction.reply({ content: 'Nieznany formularz.', flags: MessageFlags.Ephemeral });
}

module.exports = {
  openPanelCommand,
  handlePanelComponent,
  handlePanelModal,
  tryHandlePendingLogoAttachment,
};
