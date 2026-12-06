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

const PAGE_SIZE = 8;

function renderAgentsSection(guildId, sessionId, page = 0) {
  const cfg = getGuildConfig(guildId);
  const isEn = cfg.language === 'en';
  const presets = getGuildPresetAgents(guildId);
  const customs = getCustomAgents(guildId);

  const combined = [
    ...presets.map((p) => ({ ...p, uid: `preset:${p.id}`, tag: 'Preset' })),
    ...customs.map((c) => ({ ...c, uid: `custom:${c.id}`, tag: isEn ? 'Custom' : 'Wlasny' })),
  ];

  const totalPages = Math.max(1, Math.ceil(combined.length / PAGE_SIZE));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const slice = combined.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  const listLines = slice.map((item) => {
    const statusIcon = item.enabled ? '✅' : '⛔';
    const domainsPreview = (item.domains || []).slice(0, 2).join(', ');
    const tplPreview = item.convertTemplate ? `\n   ↳ URL przycisku: \`${item.convertTemplate.slice(0, 65)}\`` : '';
    return `${statusIcon} **${item.name}** [${item.tag}] — \`${domainsPreview}\`${tplPreview}`;
  });

  const embed = new EmbedBuilder()
    .setColor(normalizeHexColor(cfg.embed_color))
    .setTitle(
      isEn
        ? `Section D — Agent Buttons & Parsers (${safePage + 1}/${totalPages})`
        : `Sekcja D — Przyciski Agentow i Parsery (${safePage + 1}/${totalPages})`
    )
    .setDescription(
      (isEn
        ? 'Click an agent button below to toggle ON/OFF (active agents appear as link buttons under QC embeds), or add/edit/delete custom agents.\n\n'
        : 'Kliknij przycisk agenta ponizej, aby wlaczyc/wylaczyc go (aktywni agenci wyswietlaja sie jako przyciski linkowe pod embedem QC), albo dodaj/edytuj/usun wlasnego agenta.\n\n') +
        (listLines.length > 0 ? listLines.join('\n') : isEn ? 'No agents.' : 'Brak agentow.')
    )
    .addFields({
      name: isEn ? 'Active Buttons Under QC Embeds' : 'Aktywne przyciski pod embedami QC',
      value:
        combined
          .filter((a) => a.enabled)
          .map((a) => `\`${a.name}\``)
          .join(', ') || (isEn ? 'None' : 'Brak'),
      inline: false,
    });

  const components = [];

  for (let i = 0; i < slice.length; i += 4) {
    const chunk = slice.slice(i, i + 4);
    const row = new ActionRowBuilder();
    for (const item of chunk) {
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`pnl_agt_btn:${item.uid}:${sessionId}:${safePage}`)
          .setLabel(`${item.enabled ? '✅' : '⛔'} ${item.name}`.slice(0, 80))
          .setStyle(item.enabled ? ButtonStyle.Success : ButtonStyle.Secondary)
      );
    }
    components.push(row);
  }

  if (customs.length > 0) {
    components.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`pnl_agt_custom_manage:${sessionId}:${safePage}`)
          .setPlaceholder(
            isEn ? 'Edit or delete a custom agent...' : 'Edytuj lub usun wlasnego agenta...'
          )
          .addOptions(
            customs.slice(0, 12).flatMap((c) => [
              {
                label: `✏️ ${isEn ? 'Edit' : 'Edytuj'}: ${c.name}`.slice(0, 100),
                description: (c.convertTemplate || (c.domains || []).join(', ')).slice(0, 100),
                value: `edit:${c.id}`,
              },
              {
                label: `🗑️ ${isEn ? 'Delete' : 'Usun'}: ${c.name}`.slice(0, 100),
                description: (c.domains || []).join(', ').slice(0, 100) || 'Custom',
                value: `delete:${c.id}`,
              },
            ])
          )
      )
    );
  }

  components.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`pnl_agt_add_modal:${sessionId}:${safePage}`)
        .setLabel(isEn ? '+ Add Agent Button' : '+ Dodaj agenta')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`pnl_agt_test_modal:${sessionId}:${safePage}`)
        .setLabel(isEn ? 'Test Link' : 'Test link')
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
    .setPlaceholder('https://www.usfans.com/product/{platform}/{id}')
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
    .setPlaceholder('/product/(?<platform>weidian|taobao|1688)/(?<id>[0-9]+)')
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
    .setTitle('Test parsowania i konwersji linku');

  const linkInput = new TextInputBuilder()
    .setCustomId('test_url')
    .setLabel('Wklej link produktu lub link agenta')
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(true)
    .setMaxLength(1000);

  modal.addComponents(new ActionRowBuilder().addComponents(linkInput));
  return modal;
}

module.exports = {
  renderAgentsSection,
  buildCustomAgentModal,
  buildTestLinkModal,
};
