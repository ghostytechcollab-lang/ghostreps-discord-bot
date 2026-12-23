require('dotenv').config();
const { Client, Events, GatewayIntentBits } = require('discord.js');
const ui = require('./ui');
const { UserError } = require('./utils');
const welcome = require('./modules/welcome');
const tickets = require('./modules/tickets');

const modules = [
  require('./modules/settings'),
  require('./modules/embed'),
  require('./modules/moderation'),
  require('./modules/verification'),
  welcome,
  tickets,
];

const commandMap = new Map();
const componentMap = new Map();
for (const mod of modules) {
  for (const command of mod.commands) commandMap.set(command.name, mod);
  for (const [prefix, handler] of Object.entries(mod.components)) componentMap.set(prefix, handler);
}

if (!process.env.DISCORD_TOKEN) {
  console.error('Brak DISCORD_TOKEN w pliku .env');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,    // powitania (uprzywilejowany)
    GatewayIntentBits.MessageContent,  // transkrypty (uprzywilejowany)
  ],
});

const DISCORD_ERRORS = {
  10003: 'Ten kanał już nie istnieje.',
  10007: 'Tego użytkownika nie ma na serwerze.',
  10011: 'Ta rola już nie istnieje.',
  10013: 'Nie znaleziono takiego użytkownika.',
  30013: 'Osiągnięto limit kanałów na serwerze.',
  50001: 'Nie mam dostępu do tego kanału.',
  50013: 'Brakuje mi uprawnień. Sprawdź moje uprawnienia i pozycję roli.',
};

async function handle(i) {
  if (!i.inCachedGuild()) return;
  if (i.isAutocomplete()) return commandMap.get(i.commandName)?.onAutocomplete?.(i);
  if (i.isChatInputCommand()) return commandMap.get(i.commandName)?.onCommand(i);
  if (i.isMessageComponent() || i.isModalSubmit()) {
    const parts = i.customId.split(':');
    return componentMap.get(parts[0])?.(i, parts);
  }
}

client.on(Events.InteractionCreate, async (i) => {
  try {
    await handle(i);
  } catch (error) {
    const known = error instanceof UserError;
    if (!known) console.error('Błąd interakcji:', error);
    if (!i.isRepliable()) return;
    const text = known ? error.message
      : DISCORD_ERRORS[error.code] ?? 'Coś poszło nie tak. Spróbuj ponownie.';
    await ui.respond(i, `❌ ${text}`, ui.COLORS.error).catch((e) => console.error('Nie można odpowiedzieć:', e.message));
  }
});

client.on(Events.GuildMemberAdd, (member) =>
  welcome.onMemberJoin(member).catch((e) => console.error('Błąd powitania:', e.message)));

client.on(Events.ChannelDelete, (channel) => {
  try { tickets.onChannelDelete(channel); } catch (e) { console.error(e); }
});

client.once(Events.ClientReady, async () => {
  console.log(`Zalogowano jako ${client.user.tag}`);
  try {
    tickets.cleanup();
    const body = modules.flatMap((m) => m.commands.map((c) => c.toJSON()));
    await client.application.commands.set(body, process.env.GUILD_ID || undefined);
    console.log(`Zarejestrowano komendy: ${body.length}`);
  } catch (error) {
    console.error('Nie udało się zarejestrować komend:', error);
  }
});

client.on(Events.Error, (e) => console.error('Błąd klienta:', e));
process.on('unhandledRejection', (e) => console.error('Nieobsłużony błąd:', e));

client.login(process.env.DISCORD_TOKEN).catch((error) => {
  console.error('Logowanie nieudane (sprawdź token i intenty w Developer Portal):', error.message);
  process.exit(1);
});
