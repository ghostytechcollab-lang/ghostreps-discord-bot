'use strict';

const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
} = require('discord.js');
const { isValidHttpUrl } = require('../utils/validators');

const COLOR_CHOICES = {
  red: { label: 'Red', rgb: [239, 68, 68] },
  green: { label: 'Green', rgb: [34, 197, 94] },
  blue: { label: 'Blue', rgb: [59, 130, 246] },
  yellow: { label: 'Yellow', rgb: [234, 179, 8] },
  orange: { label: 'Orange', rgb: [249, 115, 22] },
  purple: { label: 'Purple', rgb: [168, 85, 247] },
  pink: { label: 'Pink', rgb: [236, 72, 153] },
  teal: { label: 'Teal', rgb: [20, 184, 166] },
  black: { label: 'Black', rgb: [9, 9, 11] },
  white: { label: 'White', rgb: [255, 255, 255] },
  random: { label: 'Random', rgb: null },
};

const draftSessions = new Map();

function getOrCreateDraft(guildId, userId, channelId) {
  const key = `${guildId}:${userId}`;
  let draft = draftSessions.get(key);
  if (!draft) {
    draft = {
      guildId,
      userId,
      channelId,
      colorKey: 'black',
      rgb: [9, 9, 11],
      title: 'Custom Embed',
      description: 'Use the buttons and dropdowns below to customize this embed.',
      url: '',
      authorName: '',
      authorIcon: '',
      thumbnail: '',
      image: '',
      footerText: 'Repscore.eu',
      footerIcon: '',
      timestamp: false,
      expiresAt: Date.now() + 20 * 60 * 1000,
    };
    draftSessions.set(key, draft);
  }
  draft.expiresAt = Date.now() + 20 * 60 * 1000;
  return draft;
}

function buildDraftEmbed(draft) {
  const emb = new EmbedBuilder().setColor(draft.rgb || [9, 9, 11]);
  if (draft.title) emb.setTitle(draft.title.slice(0, 256));
  if (draft.description) emb.setDescription(draft.description.slice(0, 4096));
  if (draft.url && isValidHttpUrl(draft.url)) emb.setURL(draft.url);
  if (draft.authorName) {
    const a = { name: draft.authorName.slice(0, 256) };
    if (draft.authorIcon && isValidHttpUrl(draft.authorIcon)) a.iconURL = draft.authorIcon;
    emb.setAuthor(a);
  }
  if (draft.thumbnail && isValidHttpUrl(draft.thumbnail)) emb.setThumbnail(draft.thumbnail);
  if (draft.image && isValidHttpUrl(draft.image)) emb.setImage(draft.image);
  if (draft.footerText) {
    const f = { text: draft.footerText.slice(0, 2048) };
    if (draft.footerIcon && isValidHttpUrl(draft.footerIcon)) f.iconURL = draft.footerIcon;
    emb.setFooter(f);
  }
  if (draft.timestamp) emb.setTimestamp();
  return emb;
}

function renderBuilderPayload(draft) {
  const colorRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`emb_b_color:${draft.guildId}:${draft.userId}`)
      .setPlaceholder('Select embed color...')
      .addOptions(
        Object.entries(COLOR_CHOICES).map(([k, v]) => ({
          label: v.label,
          value: k,
          default: draft.colorKey === k,
        }))
      )
  );

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`emb_b_main:${draft.guildId}:${draft.userId}`).setLabel('Title & Desc').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`emb_b_author:${draft.guildId}:${draft.userId}`).setLabel('Author & URL').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`emb_b_media:${draft.guildId}:${draft.userId}`).setLabel('Thumb & Image').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`emb_b_footer:${draft.guildId}:${draft.userId}`).setLabel('Footer & Icon').setStyle(ButtonStyle.Secondary)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`emb_b_ts:${draft.guildId}:${draft.userId}`)
      .setLabel(`Timestamp: ${draft.timestamp ? 'ON' : 'OFF'}`)
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`emb_b_send:${draft.guildId}:${draft.userId}`).setLabel('Send to Channel').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`emb_b_cancel:${draft.guildId}:${draft.userId}`).setLabel('Cancel').setStyle(ButtonStyle.Danger)
  );

  return {
    content: '**Embed Builder Preview** (only you can edit this panel):',
    embeds: [buildDraftEmbed(draft)],
    components: [colorRow, row1, row2],
  };
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('embed')
    .setDescription('Interactive Carl-bot style embed builder with live preview')
    .setDMPermission(false),

  async execute(interaction) {
    if (!interaction.inGuild() || !interaction.guildId) {
      return interaction.reply({ content: 'Server-only command.', flags: MessageFlags.Ephemeral });
    }
    const draft = getOrCreateDraft(interaction.guildId, interaction.user.id, interaction.channelId);
    return interaction.reply({
      ...renderBuilderPayload(draft),
      flags: MessageFlags.Ephemeral,
    });
  },

  async handleComponent(interaction) {
    const parts = interaction.customId.split(':');
    const action = parts[0];
    const ownerId = parts[2];
    if (ownerId !== interaction.user.id) {
      return interaction.reply({
        content: 'You cannot edit another user’s embed builder session.',
        flags: MessageFlags.Ephemeral,
      });
    }
    const draft = getOrCreateDraft(interaction.guildId, interaction.user.id, interaction.channelId);

    if (action === 'emb_b_color') {
      const chosen = interaction.values?.[0] || 'black';
      const spec = COLOR_CHOICES[chosen] || COLOR_CHOICES.black;
      draft.colorKey = chosen;
      draft.rgb =
        chosen === 'random'
          ? [Math.floor(Math.random() * 256), Math.floor(Math.random() * 256), Math.floor(Math.random() * 256)]
          : spec.rgb;
      return interaction.update(renderBuilderPayload(draft));
    }

    if (action === 'emb_b_ts') {
      draft.timestamp = !draft.timestamp;
      return interaction.update(renderBuilderPayload(draft));
    }

    if (action === 'emb_b_cancel') {
      draftSessions.delete(`${interaction.guildId}:${interaction.user.id}`);
      return interaction.update({ content: 'Embed builder cancelled.', embeds: [], components: [] });
    }

    if (action === 'emb_b_send') {
      const ch = await interaction.guild.channels.fetch(draft.channelId).catch(() => null);
      if (!ch || !ch.isTextBased()) {
        return interaction.reply({ content: 'Target channel is unavailable.', flags: MessageFlags.Ephemeral });
      }
      await ch.send({ embeds: [buildDraftEmbed(draft)] });
      draftSessions.delete(`${interaction.guildId}:${interaction.user.id}`);
      return interaction.update({
        content: `✅ Embed sent to <#${draft.channelId}>.`,
        embeds: [],
        components: [],
      });
    }

    if (action === 'emb_b_main') {
      const modal = new ModalBuilder().setCustomId(`emb_m_main:${draft.guildId}:${draft.userId}`).setTitle('Edit Title & Description');
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('title').setLabel('Title').setStyle(TextInputStyle.Short).setRequired(false).setValue(draft.title || '')
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('description').setLabel('Description').setStyle(TextInputStyle.Paragraph).setRequired(false).setValue(draft.description || '')
        )
      );
      return interaction.showModal(modal);
    }

    if (action === 'emb_b_author') {
      const modal = new ModalBuilder().setCustomId(`emb_m_author:${draft.guildId}:${draft.userId}`).setTitle('Edit Author & Title URL');
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('author_name').setLabel('Author Name').setStyle(TextInputStyle.Short).setRequired(false).setValue(draft.authorName || '')
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('author_icon').setLabel('Author Icon URL').setStyle(TextInputStyle.Short).setRequired(false).setValue(draft.authorIcon || '')
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('title_url').setLabel('Title URL (https://...)').setStyle(TextInputStyle.Short).setRequired(false).setValue(draft.url || '')
        )
      );
      return interaction.showModal(modal);
    }

    if (action === 'emb_b_media') {
      const modal = new ModalBuilder().setCustomId(`emb_m_media:${draft.guildId}:${draft.userId}`).setTitle('Edit Thumbnail & Image');
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('thumbnail').setLabel('Thumbnail URL (https://...)').setStyle(TextInputStyle.Short).setRequired(false).setValue(draft.thumbnail || '')
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('image').setLabel('Main Image URL (https://...)').setStyle(TextInputStyle.Short).setRequired(false).setValue(draft.image || '')
        )
      );
      return interaction.showModal(modal);
    }

    if (action === 'emb_b_footer') {
      const modal = new ModalBuilder().setCustomId(`emb_m_footer:${draft.guildId}:${draft.userId}`).setTitle('Edit Footer & Footer Icon');
      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('footer_text').setLabel('Footer Text').setStyle(TextInputStyle.Short).setRequired(false).setValue(draft.footerText || '')
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('footer_icon').setLabel('Footer Icon URL (https://...)').setStyle(TextInputStyle.Short).setRequired(false).setValue(draft.footerIcon || '')
        )
      );
      return interaction.showModal(modal);
    }
  },

  async handleModal(interaction) {
    const parts = interaction.customId.split(':');
    const action = parts[0];
    const ownerId = parts[2];
    if (ownerId !== interaction.user.id) {
      return interaction.reply({ content: 'Unauthorized modal session.', flags: MessageFlags.Ephemeral });
    }
    const draft = getOrCreateDraft(interaction.guildId, interaction.user.id, interaction.channelId);

    if (action === 'emb_m_main') {
      draft.title = interaction.fields.getTextInputValue('title').trim();
      draft.description = interaction.fields.getTextInputValue('description').trim();
    } else if (action === 'emb_m_author') {
      draft.authorName = interaction.fields.getTextInputValue('author_name').trim();
      const ai = interaction.fields.getTextInputValue('author_icon').trim();
      const tu = interaction.fields.getTextInputValue('title_url').trim();
      if (ai && !isValidHttpUrl(ai)) return interaction.reply({ content: 'Invalid Author Icon URL.', flags: MessageFlags.Ephemeral });
      if (tu && !isValidHttpUrl(tu)) return interaction.reply({ content: 'Invalid Title URL.', flags: MessageFlags.Ephemeral });
      draft.authorIcon = ai;
      draft.url = tu;
    } else if (action === 'emb_m_media') {
      const th = interaction.fields.getTextInputValue('thumbnail').trim();
      const im = interaction.fields.getTextInputValue('image').trim();
      if (th && !isValidHttpUrl(th)) return interaction.reply({ content: 'Invalid Thumbnail URL.', flags: MessageFlags.Ephemeral });
      if (im && !isValidHttpUrl(im)) return interaction.reply({ content: 'Invalid Image URL.', flags: MessageFlags.Ephemeral });
      draft.thumbnail = th;
      draft.image = im;
    } else if (action === 'emb_m_footer') {
      draft.footerText = interaction.fields.getTextInputValue('footer_text').trim();
      const fi = interaction.fields.getTextInputValue('footer_icon').trim();
      if (fi && !isValidHttpUrl(fi)) return interaction.reply({ content: 'Invalid Footer Icon URL.', flags: MessageFlags.Ephemeral });
      draft.footerIcon = fi;
    }

    return interaction.update(renderBuilderPayload(draft));
  },
};
