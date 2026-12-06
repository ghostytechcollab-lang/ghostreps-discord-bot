'use strict';

const crypto = require('crypto');
const {
  MessageFlags,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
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
} = require('../database/repositories/channelRepo');
const { togglePlatform } = require('../database/repositories/platformRepo');
const {
  togglePresetAgent,
  createCustomAgent,
  getCustomAgentById,
  updateCustomAgent,
  toggleCustomAgent,
  deleteCustomAgent,
  getCustomAgents,
  getAllActiveAgentsForGuild,
} = require('../database/repositories/agentRepo');
const { addAuditLog } = require('../database/repositories/auditRepo');
const { validateAgentInput, normalizeHexColor, isValidHttpUrl } = require('../utils/validators');
const { parseMessageLinks } = require('../linking/urlParser');
const { buildAgentTargetUrl } = require('../linking/agentConverter');
const { renderGeneralSection, buildTtlModal } = require('./sections/generalSection');
const { renderChannelsSection } = require('./sections/channelsSection');
const { renderPlatformsSection } = require('./sections/platformsSection');
const {
  renderAgentsSection,
  buildCustomAgentModal,
  buildTestLinkModal,
} = require('./sections/agentsSection');
const { renderEmbedSection, buildEmbedStyleModal, buildEmbedMetaModal } = require('./sections/embedSection');
const { renderStatsSection } = require('./sections/statsSection');
const { buildPreviewEmbed } = require('./embedPreview');
const { logger } = require('../utils/logger');

const PANEL_TTL_MS = 15 * 60 * 1000;
const panelSessions = new Map();

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [sid, s] of panelSessions.entries()) {
    if (now > s.expiresAt) {
      panelSessions.delete(sid);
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

function renderPanelHome(guildId, sessionId) {
  const cfg = getGuildConfig(guildId);
  const isEn = cfg.language === 'en';
  const monitored = getMonitoredChannels(guildId);
  const outputs = getOutputChannels(guildId);
  const customs = getCustomAgents(guildId);

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(cfg.embed_color))
    .setTitle(isEn ? 'Repscore.eu — Server Configuration Panel' : 'Repscore.eu — Panel Konfiguracji Serwera')
    .setDescription(
      isEn
        ? 'Select a configuration section below. All changes are stored per server in SQLite.'
        : 'Wybierz sekcje konfiguracji ponizej. Wszystkie zmiany zapisywane sa niezaleznie dla tego serwera.'
    )
    .addFields(
      { name: isEn ? 'Status' : 'Status', value: cfg.bot_enabled ? '✅ Active' : '⛔ Paused', inline: true },
      { name: isEn ? 'Monitored Channels' : 'Kanaly nasluchujace', value: `**${monitored.length}**`, inline: true },
      { name: isEn ? 'Output Channels' : 'Kanaly wynikowe', value: `**${outputs.length}**`, inline: true },
      { name: isEn ? 'Custom Agents' : 'Wlasni agenci', value: `**${customs.length}**`, inline: true },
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
      .setLabel(isEn ? 'D. Agents' : 'D. Agenci')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`pnl_sec:embed:${sessionId}`)
      .setLabel(isEn ? 'E. Embed' : 'E. Embed')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`pnl_sec:stats:${sessionId}`)
      .setLabel(isEn ? 'F. Stats' : 'F. Statystyki')
      .setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [row1, row2] };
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
      return interaction.update(renderChannelsSection(guildId, session.sessionId, interaction.guild, botUserId));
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
  }

  if (action === 'pnl_gen_bot') {
    const cfg = getGuildConfig(guildId);
    const next = !cfg.bot_enabled;
    updateGuildConfig(guildId, { bot_enabled: next ? 1 : 0 });
    addAuditLog(guildId, userId, 'TOGGLE_BOT', `bot_enabled=${next}`);
    logger.info('CONFIG', 'Zmieniono stan bota na serwerze', { guildId, userId, botEnabled: next });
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
    logger.warn('CONFIG', 'Zresetowano konfiguracje serwera', { guildId, userId });
    return interaction.update(renderGeneralSection(guildId, session.sessionId, false));
  }

  if (action === 'pnl_ch_monitor') {
    setMonitoredChannels(guildId, interaction.values || []);
    addAuditLog(guildId, userId, 'SET_MONITORED_CHANNELS', `count=${(interaction.values || []).length}`);
    return interaction.update(renderChannelsSection(guildId, session.sessionId, interaction.guild, botUserId));
  }

  if (action === 'pnl_ch_output') {
    setOutputChannels(guildId, interaction.values || []);
    addAuditLog(guildId, userId, 'SET_OUTPUT_CHANNELS', `count=${(interaction.values || []).length}`);
    return interaction.update(renderChannelsSection(guildId, session.sessionId, interaction.guild, botUserId));
  }

  if (action === 'pnl_ch_clear_mon') {
    setMonitoredChannels(guildId, []);
    addAuditLog(guildId, userId, 'CLEAR_MONITORED_CHANNELS', null);
    return interaction.update(renderChannelsSection(guildId, session.sessionId, interaction.guild, botUserId));
  }

  if (action === 'pnl_ch_clear_out') {
    setOutputChannels(guildId, []);
    addAuditLog(guildId, userId, 'CLEAR_OUTPUT_CHANNELS', null);
    return interaction.update(renderChannelsSection(guildId, session.sessionId, interaction.guild, botUserId));
  }

  if (action === 'pnl_ch_check') {
    const mon = getMonitoredChannels(guildId);
    const out = getOutputChannels(guildId);
    const lines = [];

    for (const m of mon) {
      const ch = interaction.guild.channels.cache.get(m.channel_id);
      const missing = ch
        ? getMissingChannelPermissions(ch, botUserId, REQUIRED_MONITOR_CHANNEL_PERMS)
        : ['Brak kanalu'];
      lines.push(`Nasluch <#${m.channel_id}>: ${missing.length === 0 ? '✅ OK' : `⚠️ Brak: ${missing.join(', ')}`}`);
    }

    for (const o of out) {
      const ch = interaction.guild.channels.cache.get(o.channel_id);
      const missing = ch
        ? getMissingChannelPermissions(ch, botUserId, REQUIRED_OUTPUT_CHANNEL_PERMS)
        : ['Brak kanalu'];
      lines.push(`Wyniki <#${o.channel_id}>: ${missing.length === 0 ? '✅ OK' : `⚠️ Brak: ${missing.join(', ')}`}`);
    }

    return interaction.reply({
      content: lines.length > 0 ? lines.join('\n').slice(0, 1900) : 'Nie skonfigurowano jeszcze zadnych kanalow.',
      flags: MessageFlags.Ephemeral,
    });
  }

  if (action === 'pnl_plt_toggle') {
    const platformKey = parts[1];
    togglePlatform(guildId, platformKey);
    addAuditLog(guildId, userId, 'TOGGLE_PLATFORM', `platform=${platformKey}`);
    return interaction.update(renderPlatformsSection(guildId, session.sessionId));
  }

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
      const [op, rawId] = selected.split(':');
      const customId = Number.parseInt(rawId, 10);
      if (op === 'delete' && Number.isFinite(customId)) {
        deleteCustomAgent(guildId, customId);
        addAuditLog(guildId, userId, 'DELETE_CUSTOM_AGENT', `customAgentId=${customId}`);
        logger.info('AGENT', 'Usunieto wlasnego agenta na serwerze', { guildId, userId, customId });
        return interaction.update(renderAgentsSection(guildId, session.sessionId, page));
      }
      if (op === 'edit' && Number.isFinite(customId)) {
        const existingAgent = getCustomAgentById(guildId, customId);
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

  if (action === 'pnl_stats_tf') {
    const tf = interaction.values && interaction.values[0];
    if (['24h', '7d', '30d', 'all'].includes(tf)) {
      session.timeframe = tf;
    }
    return interaction.update(renderStatsSection(guildId, session.sessionId, session.timeframe, true));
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
        addAuditLog(
          guildId,
          userId,
          'CREATE_CUSTOM_AGENT',
          `name=${created.name}, domains=${created.domains.join(',')}`
        );
        logger.info('AGENT', 'Dodano wlasnego agenta', { guildId, userId, name: created.name });
      } else {
        const agentId = Number.parseInt(parts[3] || '', 10);
        const updated = updateCustomAgent(guildId, agentId, check.data);
        addAuditLog(guildId, userId, 'UPDATE_CUSTOM_AGENT', `id=${agentId}, name=${updated.name}`);
        logger.info('AGENT', 'Zaktualizowano wlasnego agenta', { guildId, userId, agentId, name: updated.name });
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
    const parsed = parseMessageLinks(sampleUrl, activeAgents);

    const lines = [
      `**Test linku i konwersji przyciskow (bez zapytania do API):**`,
      `Link: \`${sampleUrl.slice(0, 260)}\``,
    ];

    if (parsed.resolvedItems.length > 0) {
      for (const item of parsed.resolvedItems) {
        lines.push(
          `✅ Rozpoznano: **${item.platform.toUpperCase()}** | ID: \`${item.productId}\` | Zrodlo: **${
            item.agentName || 'Link bezposredni'
          }**`
        );
        const convertedPreviews = activeAgents
          .map((ag) => {
            const target = buildAgentTargetUrl(ag, item);
            return target ? `• **${ag.name}**: ${target}` : null;
          })
          .filter(Boolean)
          .slice(0, 6);

        if (convertedPreviews.length > 0) {
          lines.push(`**Wygenerowane linki przyciskow:**\n${convertedPreviews.join('\n')}`);
        }
      }
    } else if (parsed.unresolvedItems.length > 0) {
      for (const u of parsed.unresolvedItems) {
        lines.push(
          `⚠️ Wykryto link${u.agentName ? ` agenta **${u.agentName}**` : ''}, ale nie wyodrebniono platformy/ID: ${u.reason}`
        );
      }
    } else {
      lines.push('❌ Nie rozpoznano wspieranego linku platformy ani aktywnego agenta na tym serwerze.');
    }

    return interaction.reply({
      content: lines.join('\n').slice(0, 1950),
      flags: MessageFlags.Ephemeral,
    });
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

  return interaction.reply({ content: 'Nieznany formularz.', flags: MessageFlags.Ephemeral });
}

module.exports = {
  openPanelCommand,
  handlePanelComponent,
  handlePanelModal,
};
