# Repscore.eu Discord Bot — Link Converter, QC Finder & Parcel Tracking (v1.3)

Wieloserwerowy bot Discord dla **Repscore.eu** napisany w **Node.js (CommonJS)**, **discord.js v14** oraz **better-sqlite3** (SQLite).

## Najwazniejsze funkcje
1. **Parcel Tracking (`GET /v1/tracking?num=...` z `REPSAPI.pl`)**:
   - Dedykowana sekcja w `/panel` -> **`G. Parcel Tracking`** (osobna na kazdym serwerze).
   - Wybor kanalu docelowego i publikacja publicznego embedu (`🗺️ × TRACKING!` + przycisk `📍 Sprawdź paczkę`), obok komendy `/tracking numer:<numer>`.
   - Wybor miejsca wysylki wyniku: **Na DM** (wiadomosc prywatna) lub **Na tym czacie**.
   - Wybor jezyka statusow i przyciskow: **Polski (PL)** lub **Angielski (EN)**.
   - Embed wyniku / braku przesylki (`REPSCORE.EU × TRACKING`, stopka `© Repscore.eu`) z przyciskiem **`⏱️ Oszacuj czas dostawy`** / **`⏱️ Estimate Shipping`**, ktory po kliknieciu wyswietla okno `summary.estimated_delivery` (`from` – `to`, `based_on`, `from_stage`, `slower_than_usual`).
2. **REPSAPI.pl Link Converter (`GET /v1/convert`) & QC Finder (`GET /v1/qc`)**:
   - Obsluga 25+ agentow, wlasnych logo agentow i QC Findera z galerii zdjec / URL / emoji oraz przycisku `🔍 Sprawdź QC` prowadzacego na `https://www.repscore.eu/?url=...`.

3. **QC Finder: 4 zdjecia podgladowe** (siatka w embedzie; kazde zdjecie mozna kliknac i powiekszyc, z przewijaniem miedzy nimi). Wlaczane/wylaczane przelacznikiem `show_preview` w `/panel` -> Wyglad embedow.

## Uruchomienie
1. `npm install`
2. `cp .env.example .env` i uzupelnij `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `REPSAPI_KEY`
3. `npm run deploy`
4. `npm start`


## QC Photo Branding (Repscore.eu)

- Komenda `/qc_branding` przyjmuje zdjęcie jako załącznik Discord (JPG/JPEG, PNG lub WEBP), generuje podgląd i udostępnia zatwierdzenie.
- Nakładka panelu jest wycięta z dostarczonego wzoru referencyjnego; położenie, skala i włączenie są zapisywane per serwer w SQLite.
- Oryginalny plik wejściowy nie jest nadpisywany. Oznaczenia źródła/autorstwa pozostają na zdjęciu; moduł dodaje własną nakładkę, a nie usuwa cudzych znaków wodnych.
- Panel konfiguracyjny `/panel` oraz `/qc_branding` są dostępne wyłącznie dla ról o ID skonfigurowanych w `src/utils/permissions.js`. `/tracking`, Link Converter i QC Finder pozostają dostępne dla wszystkich ról.

## Testy i ograniczenia

Uruchom `npm test` oraz `node --check` dla plików w `src`. Testy QC sprawdzają wymiary wyjściowe, formaty wejściowe i inicjalizację cache trackingu. Do pełnego uruchomienia wymagane są `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `REPSAPI_KEY`, dostęp do Discord API oraz instalacja zależności natywnych (`better-sqlite3`, `sharp`).


## Community modules added
Discord slash-command names are case-insensitive but must be lowercase, so use:
- `/moderation_panel` — public moderation panel (admin roles / Manage Guild gate).
- `/verify_panel channel:#channel role:@role` — publishes a public verification panel.
- `/welcome_panel channel:#channel enabled:true` — configures per-server welcome automation.
- `/embed title:... description:... color:...` — public embed preview with Send/Cancel.

### Required Discord setup
Enable **Server Members Intent** in the Discord Developer Portal and grant the bot:
- View Channel, Send Messages, Embed Links
- Manage Roles (verification; bot role must be above the granted role)
- Moderate Members (timeouts)
- Ban Members (ban/unban)

Run `npm install`, `npm run deploy`, then `npm start`. The new settings are stored by SQLite migration v3.
