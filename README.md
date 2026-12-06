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
