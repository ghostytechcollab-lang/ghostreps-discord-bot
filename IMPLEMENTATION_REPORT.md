# Repscore.eu — implementation report (continued)

## Added in this update
- `/moderation_panel` (Discord requires lowercase slash-command names): public control panel; warning, timeout, ban, case removal and user history workflows. Cases are stored in SQLite and removals preserve the original case.
- `/verify_panel`: admin configuration of a public verification channel and role; one-time arithmetic challenge; grants configured role after correct answer.
- `/welcome_panel` (Discord requires lowercase slash-command names): per-guild SQLite settings, enable/disable, edit title/description/color/footer, preview, and `guildMemberAdd` automatic public welcome.
- `/embed`: public embed builder with title, description, color choices and send/cancel controls.
- Added migration v3 for verification, welcome and embed preset storage.
- Enabled `GuildMembers` gateway intent.

## Files added
- `src/commands/Moderation_Panel.js`
- `src/commands/verify_panel.js`
- `src/commands/Welcome_panel.js`
- `src/commands/embed.js`
- `src/services/communityFeatures.js`
- `src/events/guildMemberAdd.js`

## Files changed
- `src/database/migrations.js`
- `src/events/interactionCreate.js`
- `src/index.js`

## Limitations / configuration
- Enable the **Server Members Intent** in the Discord Developer Portal for welcome events.
- The bot needs Manage Roles, Moderate Members, Ban Members, View Channel, Send Messages and Embed Links as applicable. Its highest role must be above the verification role.
- Moderation actions require the bot's Discord permissions and target hierarchy to allow the operation.
- Verification challenges are short-lived and in-memory; pending challenges are invalidated by a bot restart.
- Embed Creator currently supports title, description and preset color with preview/send. Advanced author, thumbnail, image, timestamp, persisted draft editing and upload controls are not yet implemented.
- Welcome logo/image URL upload and thumbnail toggle configuration are not yet exposed in the panel.
- Real Discord API integration tests require a configured test guild and were not run in this environment.
