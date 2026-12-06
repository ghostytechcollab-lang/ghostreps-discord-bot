# Repscore Discord Bot (v1.1)

Wieloserwerowy bot Discord dla **Repscore.eu** napisany w **Node.js (CommonJS)**, **discord.js v14** oraz **better-sqlite3**.

## Co nowego w v1.1?
- **Przyciski agentow z automatyczna konwersja linkow (`src/linking/agentConverter.js`)**: pod kazdym embedem QC wyswietlaja sie przyciski linkowe (`ButtonStyle.Link`) prowadzace bezposrednio na strony aktywnych agentow (domyslnie wlaczone: `KakoBuy`, `CNShopper`, `OSSBuy`, `USFans`, plus wlasne agenty serwera) oraz przycisk `📸 Galeria QC`.
- **Zarzadzanie przyciskami agentow w `/panel` -> `D. Agenci`**: kazdy agent ma wlasny przycisk przelaczania (`✅ / ⛔`), a wlasne agenty posiadaja pole **URL przycisku** (np. `https://www.usfans.com/product/{platform}/{id}` lub `https://mojagent.com/item?url={encodedUrl}`), edycje, usuwanie oraz podglad wygenerowanych linkow w **Test link**.
- **Odswiezony wyglad embedu QC (`src/services/embedService.js`)**: czytelny uklad z ikonami sekcji (`📦 Product ...`, `📸 QC Photos`, `🗂️ Batches`, `🏷️ Provider`, `🎨 SKU`), podgladem zdjecia QC (`?w=640`) oraz przyciskami agentow w ukladzie 2xN pod embedem.

## Uruchomienie
1. `npm install`
2. `cp .env.example .env` i uzupelnij `DISCORD_TOKEN`, `DISCORD_CLIENT_ID`, `REPSAPI_KEY`
3. `npm run deploy`
4. `npm start`
