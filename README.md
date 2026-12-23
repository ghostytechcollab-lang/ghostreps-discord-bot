# Bot Discord: moderacja, weryfikacja, powitania, tickety

Node.js 20+ · discord.js v14 · SQLite

## Struktura
```
├── package.json
├── .env.example
├── .gitignore
└── src/
    ├── index.js            start, intenty, obsługa błędów, rejestracja komend
    ├── db.js               baza i ustawienia per serwer
    ├── ui.js               styl: kolory, embedy, przyciski, formularze
    ├── utils.js            uprawnienia, walidacja, logi
    └── modules/
        ├── settings.js     /ustawienia
        ├── embed.js        /embed
        ├── moderation.js   /ban /unban /mute /unmute /moderator-panel
        ├── verification.js /weryfikacja-panel
        ├── welcome.js      /welcome-ustaw /welcome-test
        └── tickets.js      /ticket-panel
```

## 1. Utworzenie bota
1. Wejdź na https://discord.com/developers/applications i kliknij **New Application**.
2. Zakładka **Bot** → **Reset Token** → skopiuj token. Nikomu go nie pokazuj.
3. W sekcji **Privileged Gateway Intents** włącz:
   - **Server Members Intent** (powitania)
   - **Message Content Intent** (treść w transkryptach)

   Presence Intent zostaw wyłączony.

## 2. Zaproszenie na serwer
1. **OAuth2** → **URL Generator**.
2. Scopes: `bot` i `applications.commands`.
3. Bot Permissions: View Channels, Send Messages, Embed Links, Attach Files, Read Message History,
   Manage Channels, Manage Roles, Kick Members, Ban Members, Moderate Members, Mention Everyone
   (do pingowania roli obsługi w tickecie).
4. Otwórz wygenerowany link i wybierz serwer.
5. **Ważne:** Ustawienia serwera → Role: przesuń rolę bota NAD role, które ma nadawać i karać.

## 3. Uruchomienie
1. Zainstaluj Node.js (wersja LTS) z https://nodejs.org
2. W folderze projektu:
   ```
   npm install
   ```
3. Skopiuj `.env.example` jako `.env` i wklej token. Dla testów wpisz też `GUILD_ID`
   (Discord → Ustawienia → Zaawansowane → Tryb dewelopera, potem PPM na serwer → Kopiuj ID).
4. ```
   npm start
   ```
   W konsoli powinno pojawić się „Zalogowano jako…” i „Zarejestrowano komendy: 11”.

## 4. Konfiguracja na Discordzie
1. `/ustawienia nazwa:Ghost Reps` → wybierz kanał logów (prywatny!), role moderatorów i adminów.
2. `/weryfikacja-panel kanał rola obrazek`
3. `/welcome-ustaw kanał` → `/welcome-test`
4. `/ticket-panel kanał kategoria rola_obsługi`

Komendy są widoczne dla wszystkich, ale bot sprawdza role przy każdym użyciu.
Możesz je dodatkowo ukryć: Ustawienia serwera → Integracje → Twój bot.
Osoby z uprawnieniem Administrator mają pełny dostęp od początku.

## 5. Hosting 24/7
**VPS (np. Ubuntu), zalecane:**
```
npm install
npm install -g pm2
pm2 start src/index.js --name bot
pm2 save
pm2 startup      # wykonaj polecenie, które wypisze
pm2 logs bot     # podgląd logów
```
**Hosting botów / Railway itp.:** wgraj pliki (bez `node_modules` i `.env`), ustaw zmienne
`DISCORD_TOKEN` i `DB_PATH` w panelu, komenda startowa `npm start`.
Baza musi leżeć na **trwałym dysku** (np. wolumen i `DB_PATH=/data/bot.db`), inaczej zniknie przy
każdym wdrożeniu.

Kopia zapasowa: zatrzymaj bota i skopiuj folder `data/`.

## Najczęstsze problemy
- `Used disallowed intents`: nie włączyłeś intentów z punktu 1.
- „Brakuje mi uprawnień”: rola bota jest za nisko lub brakuje jej uprawnienia na kanale/kategorii.
- Nie widać komend: ustaw `GUILD_ID` albo poczekaj chwilę i zrestartuj aplikację Discord.
  Jeśli komendy są podwójne, to raz zostały zarejestrowane globalnie, a raz na serwerze.
