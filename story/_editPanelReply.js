/**
 * _editPanelReply.js — showing the edit panel after a click on a message that isn't the panel.
 *
 * Discord gives a bot 15 minutes to edit its reply to an interaction, after which that
 * interaction's token is dead ("Invalid Webhook Token", 50027). The edit panel used to redraw
 * itself through the interaction that opened it, so the whole panel stopped responding 15
 * minutes after `/story edit`. Every click brings an interaction with a fresh token, so the
 * panel now redraws through the click: `interaction.editReply()` after `deferUpdate()` edits the
 * message the clicked component sits on (discord.js InteractionResponses#editReply targets
 * '@original', which for a component interaction is that message).
 *
 * That covers clicks on the panel itself. A few actions are confirmed from a message of their
 * own — the import confirm, the writer picker, a History restore — and those can't reach the
 * panel with a fresh token at all. This sends the updated panel as a new message in their place.
 * It can't be drawn into the clicked message, because that one holds ordinary text or an embed
 * and the panel is a Components V2 message (docs/reference/discordjs_reference.md). Past the 15
 * minutes the old panel stays on screen, stale until clicked, and its buttons still work for the
 * same reason as above.
 */

import { MessageFlags } from 'discord.js';
import { log } from '../utilities.js';

/**
 * Send `panel` below, then delete the message that was clicked and the panel this one replaces.
 * The caller must already have deferred (`deferUpdate()`) the interaction.
 *
 * Leaves `state.originalInteraction` and `state.panelMessageId` naming the new panel, so the next
 * replacement deletes that one. `panelMessageId` is set whenever the panel is a message of its
 * own below the one that was clicked, which is also how Edit in /story read opens it. Without it
 * the delete would take the /story read page instead of the panel.
 *
 * @param {import('discord.js').MessageComponentInteraction} interaction the click, already deferred
 * @param {object} state the edit session
 * @param {object} panel the panel payload to show
 */
export async function replacePanel(interaction, state, panel) {
  const previous = state.originalInteraction;
  const previousPanel = state.panelMessageId ?? '@original';

  const message = await interaction.followUp({ ...panel, flags: panel.flags | MessageFlags.Ephemeral });
  state.originalInteraction = interaction;
  state.panelMessageId = message.id;

  const guildName = interaction?.guild?.name;
  await interaction.deleteReply().catch(err =>
    log(`replacePanel: clicked message for entry ${state.entryId} left in place (user ${interaction.user?.username}): ${err?.message ?? err}`, { show: false, guildName }));
  // Expected to fail once the old panel is more than 15 minutes old: it stays on screen and its
  // buttons keep working, so this is a trace, not a problem.
  await previous?.deleteReply(previousPanel).catch(err =>
    log(`replacePanel: old panel for entry ${state.entryId} left in place (user ${interaction.user?.username}): ${err?.message ?? err}`, { show: false, guildName }));
}
