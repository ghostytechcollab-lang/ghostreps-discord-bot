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
const { normalizeHexColor } = require('../../utils/validators');

const PAGE_SIZE = 10;

function renderAgentsSection(guildId, sessionId, page = 0) {
  const cfg = getGuildConfig(guildId);
  const isEn = cfg.language === 'en';
  const presets = getGuildPresetAgents(guildId);
  const customs = getCustomAgents(guildId);

  const combined = [
    ...presets.map((p) => ({ ...p, uid: `preset:${p.id}`, tag: isEn ? 'Preset' : 'Preset' })),
    ...customs.map((c) => ({ ...c, uid: `custom:${c.id}`, tag: isEn ? 'Custom' : 'Wlasny' })),
  ];

  const totalPages = Math.max(1, Math.ceil(combined.length / PAGE_SIZE));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const slice = combined.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const listLines = slice.map((item) => {
    const statusIcon = item.enabled ? '✅' : '⛔';
    const domainsPreview = (item.domains || []).slice(0, 2).join(', ');
    return `${statusIcon} **${item.name}** [${item.tag}] — \`${domainsPreview}\``;
  });

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(cfg.embed_color))
    .setTitle(
      isEn
        ? `Section D — Agents (${safePage + 1}/${totalPages})`
        : `Sekcja D — Agenci (${safePage + 1}/${totalPages})`
    )
    .setDescription(
      (isEn
        ? 'Select an agent below to toggle ON/OFF on this server, add/edit/delete custom agents, or test a link without calling the API.\n\n'
        : 'Wybierz agenta z listy, aby przelaczyc jego stan na tym serwerze, dodawac/edytowac/usuwac wlasnych agentow lub przetestowac link bez zapytania do API.\n\n') +
        (listLines.length > 0 ? listLines.join('\n') : isEn ? 'No agents.' : 'Brak agentow.')
    )
    .addFields({
      name: isEn ? 'Summary' : 'Podsumowanie',
      value: isEn
        ? `Presets: **${presets.filter((x) => x.enabled).length}/${presets.length} active** • Custom agents: **${customs.length}**`
        : `Presety: **${presets.filter((x) => x.enabled).length}/${presets.length} aktywnych** • Wlasni agenci: **${customs.length}**`,
      inline: false,
    });

  const components = [];

  if (slice.length > 0) {
    components.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`pnl_agt_toggle_sel:${sessionId}:${safePage}`)
          .setPlaceholder(isEn ? 'Toggle preset or custom agent...' : 'Wlacz/wylacz agenta z tej strony...')
          .addOptions(
            slice.map((item) => ({
              label: `${item.name} (${item.enabled ? 'ON' : 'OFF'})`.slice(0, 100),
              description: `${item.tag} • ${(item.domains || [])[0] || ''}`.slice(0, 100),
              value: item.uid,
            }))
          )
      )
    );
  }

  if (customs.length > 0) {
    components.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`pnl_agt_custom_del:${sessionId}:${safePage}`)
          .setPlaceholder(isEn ? 'Select custom agent to DELETE...' : 'Wybierz wlasnego agenta do USUNIECIA...')
          .addOptions(
            customs.slice(0, 25).map((c) => ({
              label: `🗑️ ${c.name}`.slice(0, 100),
              description: (c.domains || []).join(', ').slice(0, 100) || 'Custom',
              value: String(c.id),
            }))
          )
      )
    );
  }

  components.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`pnl_agt_add_modal:${sessionId}:${safePage}`)
        .setLabel(isEn ? 'Add Custom Agent' : 'Dodaj agenta')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`pnl_agt_test_modal:${sessionId}:${safePage}`)
        .setLabel(isEn ? 'Test Link' : 'Test link')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`pnl_agt_page:${sessionId}:${Math.max(0, safePage - 1)}`)
        .setLabel('◀')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(safePage <= 0),
      new ButtonBuilder()
        .setCustomId(`pnl_agt_page:${sessionId}:${Math.min(totalPages - 1, safePage + 1)}`)
        .setLabel('▶')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(safePage >= totalPages - 1)
    )
  );

  components.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`pnl_home:${sessionId}`)
        .setLabel(isEn ? 'Back to Panel' : 'Powrot do panelu')
        .setStyle(ButtonStyle.Secondary)
    )
  );

  return { embeds: [embed], components };
}

function buildAddCustomAgentModal(sessionId, page = 0) {
  const modal = new ModalBuilder()
    .setCustomId(`pnl_modal_add_agent:${sessionId}:${page}`)
    .setTitle('Dodaj wlasnego agenta');

  const nameInput = new TextInputBuilder()
    .setCustomId('agent_name')
    .setLabel('Nazwa agenta (np. MojAgent)')
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(40);

  const domainsInput = new TextInputBuilder()
    .setCustomId('agent_domains')
    .setLabel('Domeny po przecinku (np. example.com, www.example.com)')
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(400);

  const paramsInput = new TextInputBuilder()
    .setCustomId('agent_params')
    .setLabel('Parametry URL (domyslnie: url, link, goodsUrl)')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setValue('url, link, goodsUrl, itemUrl');

  const regexInput = new TextInputBuilder()
    .setCustomId('agent_regex')
    .setLabel('Opcjonalny regex (?<platform>...) (?<id>...)')
    .setStyle(TextInputStyle.Short)
    .setRequired(false)
    .setPlaceholder('/item/(?<platform>weidian|taobao|1688)/(?<id>[0-9]+)');

  modal.addComponents(
    new ActionRowBuilder().addComponents(nameInput),
    new ActionRowBuilder().addComponents(domainsInput),
    new ActionRowBuilder().addComponents(paramsInput),
    new ActionRowBuilder().addComponents(regexInput)
  );

  return modal;
}

function buildTestLinkModal(sessionId, page = 0) {
  const modal = new ModalBuilder()
    .setCustomId(`pnl_modal_test_link:${sessionId}:${page}`)
    .setTitle('Test parsowania linku (bez zapytania do API)');

  const linkInput = new TextInputBuilder()
    .setCustomId('test_url')
    .setLabel('Wklej przykladowy link produktu lub agenta')
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(1000);

  modal.addComponents(new ActionRowBuilder().addComponents(linkInput));
  return modal;
}

module.exports = {
  renderAgentsSection,
  buildAddCustomAgentModal,
  buildTestLinkModal,
};
