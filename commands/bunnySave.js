import { ContextMenuCommandBuilder, ApplicationCommandType, InteractionContextType } from 'discord.js';
import { showSaveFromMessageModal } from './bunny.js';

// The right-click (Apps menu) item on any message. Its name is registered with Discord before any
// config is read, so it is written here like the slash commands' descriptions (approved in the
// plot bunny wording doc, 2026-12-12). Its modal and the panel it leads to live in commands/bunny.js.
const data = new ContextMenuCommandBuilder()
  .setName('Save as plot bunny')
  .setType(ApplicationCommandType.Message)
  .setContexts(InteractionContextType.Guild);

export default { data, execute: showSaveFromMessageModal };
