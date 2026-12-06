'use strict';

const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { getGuildConfig } = require('../../database/repositories/guildRepo');
const { getGuildPresetAgents, getCustomAgents } = require('../../database/repositories/agentRepo');
const { normalizeHexColor, parseButtonEmoji } = require('../../utils/validators');

const PAGE_SIZE = 8;

function renderAgentsSection(guildId, sessionId, page = 0) {
  const cfg = getGuildConfig(guildId);
  const isEn = cfg.language === 'en';
  const presets = getGuildPresetAgents(guildId);
  const customs = getCustomAgents(guildId);

  const combined = [
    ...presets.map((p) => ({ ...p, uid: `preset:${p.id}`, tag: 'REPSAPI' })),
    ...customs.map((c) => ({ ...c, uid: `custom:${c.id}`, tag: isEn ? 'Custom' : 'Wlasny' })),
  ];

  const totalPages = Math.max(1, Math.ceil(combined.length / PAGE_SIZE));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const slice = combined.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const listLines = slice.map((item) => {
    const statusIcon = item.enabled ? '✅' : '⛔';
    const logoBadge = item.logoEmoji ? ` ${item.logoEmoji}` : '';
    const domainsPreview = (item.domains || []).slice(0, 2).join(', ');
    return `${statusIcon}${logoBadge} **${item.name}** [${item.tag}] — \`${domainsPreview}\``;
  });

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(cfg.embed_color))
    .setTitle(
      isEn
        ? `Section D — Agent Buttons & Logos (${safePage + 1}/${totalPages})`
        : `Sekcja D — Przyciski i Logo Agentow (${safePage + 1}/${totalPages})`
    )
    .setDescription(
      (isEn
        ? 'Click an agent button below to toggle ON/OFF, or select an agent from the dropdown to set its Logo (upload from gallery, URL, or emoji) / edit / delete.\n\n'
        : 'Kliknij przycisk agenta ponizej, aby wlaczyc/wylaczyc go pod embedem, albo wybierz agenta z listy rozwijanej, aby dodac jego **Logo** (z galerii zdjec, URL lub emoji).\n\n') +
        (listLines.length > 0 ? listLines.join('\n') : isEn ? 'No agents.' : 'Brak agentow.')
    )
    .addFields({
      name: isEn ? 'Active Buttons Under Embeds' : 'Aktywne przyciski pod embedami',
      value:
        combined
          .filter((a) => a.enabled)
          .map((a) => `${a.logoEmoji ? `${a.logoEmoji} ` : ''}\`${a.name}\``)
          .join(', ') || (isEn ? 'None' : 'Brak'),
      inline: false,
    });

  const components = [];

  // Przyciski wlaczania/wylaczania agentow (max 2 wiersze po 4 przyciski = 8 na strone)
  for (let i = 0; i < slice.length; i += 4) {
    const chunk = slice.slice(i, i + 4);
    const row = new ActionRowBuilder();
    for (const item of chunk) {
      const btn = new ButtonBuilder()
        .setCustomId(`pnl_agt_btn:${item.uid}:${sessionId}:${safePage}`)
        .setLabel(`${item.enabled ? '✅' : '⛔'} ${item.name}`.slice(0, 80))
        .setStyle(item.enabled ? ButtonStyle.Success : ButtonStyle.Secondary);

      if (item.logoEmoji) {
        const parsedEmoji = parseButtonEmoji(item.logoEmoji);
        if (parsedEmoji) {
          btn.setEmoji(
            parsedEmoji.id
              ? { id: parsedEmoji.id, name: parsedEmoji.name, animated: parsedEmoji.animated }
              : parsedEmoji.name
          );
        }
      }
      row.addComponents(btn);
    }
    components.push(row);
  }

  // Lista wyboru: Dodaj logo (z galerii / URL / emoji) dla dowolnego agenta na stronie lub edytuj/usun wlasnego
  const manageOptions = slice.map((item) => ({
    label: `🖼️ Dodaj / zmien logo: ${item.name}`.slice(0, 100),
    description: item.logoEmoji ? `Aktualne logo: ${item.logoEmoji}` : 'Wybierz zdjecie z galerii, URL lub emoji',
    value: `logo:${item.uid}`,
  }));

  for (const c of customs.slice(0, 6)) {
    manageOptions.push({
      label: `✏️ Edytuj wlasnego agenta: ${c.name}`.slice(0, 100),
      description: (c.domains || []).join(', ').slice(0, 100),
      value: `edit:custom:${c.id}`,
    });
    manageOptions.push({
      label: `🗑️ Usun wlasnego agenta: ${c.name}`.slice(0, 100),
      description: 'Usun z tego serwera',
      value: `delete:custom:${c.id}`,
    });
  }

  if (manageOptions.length > 0) {
    components.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`pnl_agt_custom_manage:${sessionId}:${safePage}`)
          .setPlaceholder('🖼️ Dodaj logo agenta lub edytuj wlasnego...')
          .addOptions(manageOptions.slice(0, 25))
      )
    );
  }

  components.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`pnl_agt_add_modal:${sessionId}:${safePage}`)
        .setLabel(isEn ? '+ Add Custom Agent' : '+ Dodaj wlasnego agenta')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`pnl_agt_test_modal:${sessionId}:${safePage}`)
        .setLabel(isEn ? 'Test Convert' : 'Test konwersji')
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId(`pnl_agt_page:${sessionId}:${Math.max(0, safePage - 1)}`)
        .setLabel('◀')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(safePage <= 0),
      new ButtonBuilder()
        .setCustomId(`pnl_agt_page:${sessionId}:${Math.min(totalPages - 1, safePage + 1)}`)
        .setLabel('▶')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(safePage >= totalPages - 1),
      new ButtonBuilder()
        .setCustomId(`pnl_home:${sessionId}`)
        .setLabel(isEn ? 'Back' : 'Powrot')
        .setStyle(ButtonStyle.Secondary)
    )
  );

  return { embeds: [embed], components };
}

function buildAgentLogoModal(sessionId, page, targetUid, targetName, currentLogo = '') {
  const modal = new ModalBuilder()
    .setCustomId(`pnl_modal_set_logo:${sessionId}:${page}:${targetUid}`)
    .setTitle(`Logo: ${targetName}`.slice(0, 45));

  const emojiOrUrlInput = new TextInputBuilder()
    .setCustomId('logo_input')
    .setLabel('Wpisz emoji (<:logo:id> / 🟢) LUB URL (https://...)')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setPlaceholder('Zostaw puste, aby przeslac zdjecie z galerii na czacie!')
    .setValue(currentLogo || '');

  modal.addComponents(new ActionRowBuilder().addComponents(emojiOrUrlInput));
  return modal;
}

function buildCustomAgentModal(sessionId, page = 0, existingAgent = null) {
  const isEdit = Boolean(existingAgent);
  const modal = new ModalBuilder()
    .setCustomId(
      isEdit
        ? `pnl_modal_edit_agent:${sessionId}:${page}:${existingAgent.id}`
        : `pnl_modal_add_agent:${sessionId}:${page}`
    )
    .setTitle(isEdit ? `Edytuj agenta: ${existingAgent.name}`.slice(0, 45) : 'Dodaj wlasnego agenta');

  const nameInput = new TextInputBuilder()
    .setCustomId('agent_name')
    .setLabel('Nazwa na przycisku (np. USFans, KakoBuy)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(40)
    .setValue(existingAgent ? existingAgent.name : '');

  const domainsInput = new TextInputBuilder()
    .setCustomId('agent_domains')
    .setLabel('Domeny po przecinku (np. usfans.com, www.usfans.com)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(300)
    .setValue(existingAgent ? (existingAgent.domains || []).join(', ') : '');

  const convertTplInput = new TextInputBuilder()
    .setCustomId('agent_convert_tpl')
    .setLabel('URL przycisku ({encodedUrl}, {url}, {platform}, {id})')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setMaxLength(400)
    .setPlaceholder('https://usfans.com/product/3/{id}')
    .setValue(existingAgent && existingAgent.convertTemplate ? existingAgent.convertTemplate : '');

  const paramsInput = new TextInputBuilder()
    .setCustomId('agent_params')
    .setLabel('Parametry wejsciowe URL (domyslnie: url, link, goodsUrl)')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setValue(
      existingAgent && Array.isArray(existingAgent.paramNames)
        ? existingAgent.paramNames.join(', ')
        : 'url, link, goodsUrl, itemUrl'
    );

  const regexInput = new TextInputBuilder()
    .setCustomId('agent_regex')
    .setLabel('Opcjonalny regex (?<platform>...) (?<id>...)')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setValue(existingAgent && existingAgent.regexPattern ? existingAgent.regexPattern : '');

  modal.addComponents(
    new ActionRowBuilder().addComponents(nameInput),
    new ActionRowBuilder().addComponents(domainsInput),
    new ActionRowBuilder().addComponents(convertTplInput),
    new ActionRowBuilder().addComponents(paramsInput),
    new ActionRowBuilder().addComponents(regexInput)
  );

  return modal;
}

function buildTestLinkModal(sessionId, page = 0) {
  const modal = new ModalBuilder()
    .setCustomId(`pnl_modal_test_link:${sessionId}:${page}`)
    .setTitle('Test REPSAPI Link Converter');

  const linkInput = new TextInputBuilder()
    .setCustomId('test_url')
    .setLabel('Wklej dowolny link produktu lub agenta')
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(1000);

  modal.addComponents(new ActionRowBuilder().addComponents(linkInput));
  return modal;
}

module.exports = {
  renderAgentsSection,
  buildAgentLogoModal,
  buildCustomAgentModal,
  buildTestLinkModal,
};
