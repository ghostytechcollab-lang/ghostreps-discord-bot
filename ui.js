const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, LabelBuilder,
  MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle,
} = require('discord.js');
const { getSettings } = require('./db');

const COLORS = {
  main: 0x3498db,     // niebieski: powitania, panele
  white: 0xffffff,    // system ticketów
  dark: 0x2b2d31,     // weryfikacja
  success: 0x57f287,
  warn: 0xfee75c,
  error: 0xed4245,
};

const brandOf = (guild) => getSettings(guild.id).brand || guild.name;

// Tytuł w stylu "🛡️ MARKA × SEKCJA"
const title = (guild, emoji, section) =>
  `${emoji} ${brandOf(guild).toUpperCase()} × ${section.toUpperCase()}`.slice(0, 256);

const quote = (text) => text.split('\n').map((line) => `> ${line}`).join('\n');

function embed(guild, { color = COLORS.main, heading, text, footer, timestamp = false }) {
  const e = new EmbedBuilder().setColor(color)
    .setFooter({ text: footer ? `${brandOf(guild)} • ${footer}` : brandOf(guild) });
  if (heading) e.setTitle(heading);
  if (text) e.setDescription(text);
  if (timestamp) e.setTimestamp();
  return e;
}

const notice = (text, color = COLORS.main) => new EmbedBuilder().setColor(color).setDescription(text);

const button = (customId, label, emoji, style = ButtonStyle.Secondary) =>
  new ButtonBuilder().setCustomId(customId).setLabel(label).setEmoji(emoji).setStyle(style);

const row = (...components) => new ActionRowBuilder().addComponents(...components);

/** fields: [{ id, label, value, long, required, max, placeholder }] */
function modal(customId, heading, fields) {
  return new ModalBuilder().setCustomId(customId).setTitle(heading.slice(0, 45)).addLabelComponents(
    ...fields.map((f) => {
      const input = new TextInputBuilder()
        .setCustomId(f.id)
        .setStyle(f.long ? TextInputStyle.Paragraph : TextInputStyle.Short)
        .setRequired(f.required ?? false)
        .setMaxLength(f.max ?? 400);
      if (f.value) input.setValue(f.value);
      if (f.placeholder) input.setPlaceholder(f.placeholder);
      return new LabelBuilder().setLabel(f.label.slice(0, 45)).setTextInputComponent(input);
    }),
  );
}

// Odpowiedź widoczna tylko dla użytkownika, niezależnie od stanu interakcji.
async function respond(i, text, color = COLORS.main) {
  const payload = { embeds: [notice(text, color)] };
  if (i.deferred && !i.replied && i.ephemeral !== null) return i.editReply(payload);
  const hidden = { ...payload, flags: MessageFlags.Ephemeral };
  return i.deferred || i.replied ? i.followUp(hidden) : i.reply(hidden);
}

const ok = (i, text) => respond(i, `✅ ${text}`, COLORS.success);

module.exports = { COLORS, brandOf, title, quote, embed, notice, button, row, modal, respond, ok };
