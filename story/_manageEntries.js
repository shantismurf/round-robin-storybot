// The entry lists' clicks: Manage Entries in /story manage, picking an entry, paging, Enter Turn
// Number, and Deleted Entries. Drawing them is story/_manageEntriesList.js, and a picked entry
// opens in the edit panel (story/edit.js), which checks the person's rights to it.
//
// customIds, all ending in the story's id, so a list needs no session:
//   story_edit_list_select_<live|deleted>_<storyId>  the list itself
//   story_edit_list_open_<live|deleted>_<storyId>    switch to the other list
//   story_edit_list_turn_<storyId>                   Enter Turn Number
//   story_edit_list_turn_submit_<storyId>            its box

import { MessageFlags } from 'discord.js';
import { getConfigValue, log, replaceTemplateVariables } from '../utilities.js';
import { buildEnterTurnModal, buildEntryListMessage, LIST_VIEW, TURN_MODAL_CONFIG_KEYS } from './_manageEntriesList.js';
import { countConfirmedEntries } from './_entryOrder.js';
import { openEditSession } from './edit.js';

const storyIdFrom = customId => parseInt(customId.split('_').at(-1), 10);
const viewFrom = customId => (customId.split('_').at(-2) === LIST_VIEW.DELETED ? LIST_VIEW.DELETED : LIST_VIEW.LIVE);

export async function handleManageEntriesButton(connection, interaction, manageState) {
  const storyId = manageState.storyId;
  log(`handleManageEntriesButton entry storyId=${storyId} user=${interaction.user.username}`, { show: false, guildName: interaction?.guild?.name });
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await interaction.editReply(await buildEntryListMessage(connection, interaction, { guildId: interaction.guild.id, storyId }));
}

/** A pick from a list: an entry, or the next page of them. */
export async function handleEntryListSelect(connection, interaction) {
  const storyId = storyIdFrom(interaction.customId);
  const view = viewFrom(interaction.customId);
  const guildId = interaction.guild.id;
  const selected = interaction.values[0];
  log(`handleEntryListSelect entry storyId=${storyId} view=${view} selected=${selected} user=${interaction.user.username}`, { show: false, guildName: interaction?.guild?.name });
  await interaction.deferUpdate();

  if (selected.startsWith('__entrypage__')) {
    const offset = parseInt(selected.replace('__entrypage__', ''), 10);
    return await interaction.editReply(await buildEntryListMessage(connection, interaction, { guildId, storyId, view, offset }));
  }
  await openEditSession(connection, interaction, {
    guildId, storyId, entryId: parseInt(selected, 10), source: 'list', fromList: true,
  });
}

/** Enter Turn Number, Deleted Entries, and Back to List on the deleted list. */
export async function handleEntryListButton(connection, interaction) {
  const customId = interaction.customId;
  const storyId = storyIdFrom(customId);
  const guildId = interaction.guild.id;
  log(`handleEntryListButton entry customId=${customId} user=${interaction.user.username}`, { show: false, guildName: interaction?.guild?.name });

  if (customId.startsWith('story_edit_list_turn_')) {
    // No defer: showModal has to be the first response.
    const cfg = await getConfigValue(connection, TURN_MODAL_CONFIG_KEYS, guildId);
    return await interaction.showModal(buildEnterTurnModal(cfg, storyId));
  }
  await interaction.deferUpdate();
  await interaction.editReply(await buildEntryListMessage(connection, interaction, { guildId, storyId, view: viewFrom(customId) }));
}

/** The Enter Turn Number box's submit: opens that turn's entry in place of the list. */
export async function handleEnterTurnSubmit(connection, interaction) {
  const storyId = storyIdFrom(interaction.customId);
  const guildId = interaction.guild.id;
  const guildName = interaction?.guild?.name;
  const typed = interaction.fields.getTextInputValue('turn_number').trim();
  await interaction.deferUpdate();

  const total = await countConfirmedEntries(connection, storyId);
  const turnNumber = /^\d+$/.test(typed) ? Number(typed) : NaN;
  if (!(turnNumber >= 1 && turnNumber <= total)) {
    log(`handleEnterTurnSubmit: "${typed}" is not a turn in story ${storyId} (1-${total}), entered by ${interaction.user.username} (${interaction.user.id})`, { show: true, guildName });
    return await interaction.followUp({
      content: replaceTemplateVariables(await getConfigValue(connection, 'txtManageEntriesChangeOrderInvalid', guildId), { total: String(total) }),
      flags: MessageFlags.Ephemeral,
    });
  }
  await openEditSession(connection, interaction, { guildId, storyId, turnNumber, source: 'list', fromList: true });
}
