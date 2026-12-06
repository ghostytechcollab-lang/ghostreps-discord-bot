# Repscore Discord Bot

Wielosekcyjny bot Discord dla **Repscore.eu** napisany w **Node.js (CommonJS)**, **discord.js v14** oraz **better-sqlite3**. Bez panelu WWW — cala konfiguracja odbywa sie bezpośrednio na Discordzie poprzez komendę `/panel`.

## Najwazniejsze funkcje
- **Pelny Multi-Server**: osobna konfiguracja, kanały nasłuchujące, kanały wynikowe, platformy (`Weidian`, `Taobao`, `1688`), agenci, duplikaty, wygląd embedów oraz statystyki dla każdego serwera (`guild_id`).
- **Panel `/panel`**: sekcje `General`, `Channels`, `Platforms`, `Agents`, `Embed`, `Stats` — odpowiedzi ephemeral, przypisane do osoby otwierającej panel.
- **Dynamiczny system agentów (`agentRegistry`)**: wbudowane presety (`Kakobuy`, `USFans`, `OSSBuy`, `CNShopper`, `Mulebuy`, `Hoobuy`, `Sugargoo`, `Pandabuy`, `LoveGoBuy`, `ACBuy`, `Superbuy`, `Basetao`, `CSSBuy`, `Oopbuy`) + własne agenty per serwer, walidacja regex/ReDoS, test linku (`Test link`) bez wysyłania żądań do API oraz ochrona przed SSRF.
- **Integracja z RepsAPI (`https://repsapi.pl/v1/qc`)**: obsługa `Authorization: Bearer <REPSAPI_KEY>`, timeouty, retry z exponential backoff, rate limiter, cache w pamięci oraz interaktywna galeria QC na Discordzie (`Previous`, `Next`, `JPG/WebP`, wybór partii, `Close Gallery`).

---

## Instrukcja krok po kroku na telefonie (iPhone) — Pliki, Working Copy, GitHub i uruchomienie

### 1. Pobranie pliku ZIP i rozpakowanie w aplikacji Pliki
1. Pobierz plik **`repscore-discord-bot.zip`** na iPhone'a (zostanie zapisany w aplikacji **Pliki** w folderze *Pobrane* / *Downloads*).
2. Otwórz aplikację **Pliki**, stuknij plik `repscore-discord-bot.zip`.
3. Jeśli nie rozpakuje się automatycznie, przytrzymaj plik `repscore-discord-bot.zip` i wybierz **Rozpakuj** (*Uncompress*).
4. Powstanie folder `repscore-discord-bot` zawierający `src/`, `package.json`, `.env.example`, `.gitignore` oraz `README.md`.

### 2. Import do Working Copy i pierwszy commit
1. Otwórz aplikację **Working Copy** na iPhone.
2. Stuknij ikonę **`+`** w prawym górnym rogu i wybierz **Link to local folder** (lub *Add repository* -> *Link to local folder*).
3. Wskaż rozpakowany folder `repscore-discord-bot` w aplikacji **Pliki**.
4. Working Copy zainicjuje repozytorium Git. Stuknij **Commit** (wprowadź np. wiadomość `Initial commit: Repscore Discord Bot`) i zatwierdź.

### 3. Puste, prywatne repozytorium na GitHubie i połączenie z Working Copy
1. Wejdź na **github.com** w przeglądarce (Safari), zaloguj się i kliknij **`+`** -> **New repository**.
2. Nadaj nazwę (np. `repscore-discord-bot`), zaznacz **Private** i **nie** zaznaczaj opcji dodawania README / `.gitignore` / licencji (repozytorium ma być puste). Kliknij **Create repository**.
3. Skopiuj adres URL repozytorium (np. `https://github.com/TWOJ_LOGIN/repscore-discord-bot.git`).
4. W **Working Copy** otwórz swoje repozytorium -> wejdź w **Remotes** -> **Add Remote** -> wklej URL z GitHuba.
5. Następnie stuknij **Push** i zaloguj się do konta GitHub / tokenem PAT, aby wysłać pliki.

### 4. Jak sprawdzić, że `.env` i token NIE trafiły do repozytorium
1. Projekt zawiera plik `.gitignore`, w którym znajdują się wpisy `.env`, `node_modules/` oraz `data/`.
2. Nigdy nie twórz pliku `.env` bezpośrednio wewnątrz folderu commitowanego do Gita bez upewnienia się, że jest ignorowany — zamiast tego trzymaj w repozytorium wyłącznie `.env.example`.
3. W **Working Copy** sprawdź listę plików w repozytorium oraz historię commitów: upewnij się, że na liście **nie ma** pliku `.env` ani żadnego ciągu przypominającego token Discorda czy klucz `REPSAPI_KEY`.
4. Jeśli przez pomyłkę kiedykolwiek dodasz plik z sekretem, natychmiast unieważnij token w Discord Developer Portal i wygeneruj nowy.

### 5. Discord Developer Portal, token, Intent oraz link zaproszenia
1. Wejdź na **discord.com/developers/applications** i kliknij **New Application** (nazwa np. `Repscore Bot`).
2. W zakładce **Bot**:
   - Skopiuj **Token** (to będzie `DISCORD_TOKEN` — zachowaj go w tajemnicy).
   - W sekcji **Privileged Gateway Intents** włącz **Message Content Intent** (wymagane, aby bot czytał wiadomości z linkami na kanałach nasłuchujących) i zapisz zmiany.
3. W zakładce **General Information** (lub *OAuth2*) skopiuj **Application ID** (to będzie `DISCORD_CLIENT_ID`).
4. Aby zaprosić bota na serwer: przejdź do **OAuth2 -> URL Generator**:
   - W **Scopes** zaznacz `bot` oraz `applications.commands`.
   - W **Bot Permissions** zaznacz m.in. `View Channels`, `Send Messages`, `Embed Links`, `Read Message History`.
   - Otwórz wygenerowany link w przeglądarce i dodaj bota na wybrany serwer.

### 6. Uruchomienie bota (host 24/7: VPS, Railway lub pm2)
Na serwerze Linux / VPS / Railway (w katalogu projektu):
1. Zainstaluj zależności:
   ```bash
   npm install
   ```
2. Utwórz plik `.env` na podstawie `.env.example` i uzupełnij zmienne:
   ```bash
   cp .env.example .env
   nano .env
   ```
   Wpisz `DISCORD_TOKEN`, `DISCORD_CLIENT_ID` oraz `REPSAPI_KEY`.
3. Zarejestruj komendy slash (`/panel`, `/stats`, `/help`, `/ping`):
   ```bash
   npm run deploy
   ```
4. Uruchom bota:
   ```bash
   npm start
   ```
   Dla pracy 24/7 na VPS możesz użyć `pm2`:
   ```bash
   npm install -g pm2
   pm2 start src/index.js --name repscore-bot
   pm2 save
   ```

### 7. Jak dodać własnego agenta w `/panel` i jak go przetestować
1. Na serwerze Discord wpisz `/panel` (wymaga uprawnienia *Manage Server* lub *Administrator*).
2. Kliknij **D. Agenci** -> **Dodaj agenta**.
3. Wypełnij formularz:
   - **Nazwa agenta**: np. `MojAgent`
   - **Domeny**: np. `mojagent.com, www.mojagent.com`
   - **Parametry URL**: np. `url, link, goodsUrl`
   - **Opcjonalny regex**: np. `/item/(?<platform>weidian|taobao|1688)/(?<id>[0-9]+)`
4. Wyślij formularz, a następnie kliknij **Test link**, wklej przykładowy link i sprawdź wynik parsowania (bot pokaże wykrytą platformę, ID oraz agenta bez wysyłania żądania do RepsAPI).

### 8. Typowe błędy i ich rozwiązania
- **Bot nie reaguje na linki na kanale**: sprawdź w `/panel` -> **A. Ogolne**, czy bot i auto-wykrywanie są włączone; sprawdź w **B. Kanaly**, czy kanał jest dodany do *Kanałów nasłuchujących*; upewnij się, że włączono **Message Content Intent** w Discord Developer Portal.
- **Komendy `/panel` itp. nie pojawiają się na serwerze**: uruchom ponownie `npm run deploy` i poczekaj chwilę na propagację komend globalnych Discorda.
- **Błąd autoryzacji RepsAPI (401/403)**: sprawdź poprawność `REPSAPI_KEY` w pliku `.env` i zrestartuj proces bota.
- **Błąd natywnego modułu `better-sqlite3` przy `npm install`**: upewnij się, że używasz **Node.js 20+** oraz masz zainstalowane narzędzia budowania (`python3`, `make`, `g++` na Linux).
