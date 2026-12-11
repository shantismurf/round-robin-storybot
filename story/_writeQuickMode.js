import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, MessageFlags } from 'discord.js';
import { getConfigValue, log, replaceTemplateVariables, resolveStoryId, validateStoryAccess, validateActiveWriter } from '../utilities.js';
import { PickNextWriter, NextTurn, endTurnGuarded, endTurnThread } from './_turn.js';
import { getActiveThreadId } from '../storybot.js';
import { buildEntryPages, buildEntryEmbed, postEntryToThread, ENTRY_FOOTER_KEYS } from './_entryRenderer.js';
import { resolveMentionsToPlainText } from './_entryMarkup.js';
import { TURN_STATUS, ENTRY_STATUS, STORY_MODE } from '../constants.js';
import { turnNumberSubquery, nextEntryOrderForEntry, confirmedEntryCountSubquery } from './_entryOrder.js';
import { insertEntry, updateEntryContent } from './_entryContent.js';

export const pendingReminderTimeouts = new Map();

export async function handleWrite(connection, interaction) {
  log(`handleWrite entry user=${interaction.user.username} story=${interaction.options.getString('story_id')}`, { show: false, guildName: interaction?.guild?.name });
  try {
    const guildId = interaction.guild.id;
    const storyId = await resolveStoryId(connection, guildId, interaction.options.getString('story_id'));
    if (storyId === null) {
      await interaction.reply({ content: await getConfigValue(connection, 'txtStoryNotFound', guildId), flags: MessageFlags.Ephemeral });
      return;
    }

    const [storyInfo, writerInfo, txtWriteWarning, lblWriteEntry, txtWritePlaceholder, txtNormalModeWrite] = await Promise.all([
      validateStoryAccess(connection, storyId, guildId),
      validateActiveWriter(connection, interaction.user.id, storyId),
      getConfigValue(connection, 'txtWriteWarning', guildId),
      getConfigValue(connection, 'lblWriteEntry', guildId),
      getConfigValue(connection, 'txtWritePlaceholder', guildId),
      getConfigValue(connection, 'txtNormalModeWrite', guildId),
    ]);

    if (!storyInfo.success) {
      await interaction.reply({ content: storyInfo.error, flags: MessageFlags.Ephemeral });
      return;
    }
    if (!writerInfo.success) {
      await interaction.reply({ content: writerInfo.error, flags: MessageFlags.Ephemeral });
      return;
    }
    if (storyInfo.story.mode !== STORY_MODE.QUICK) {
      await interaction.reply({ content: txtNormalModeWrite, flags: MessageFlags.Ephemeral });
      return;
    }

    const modal = new ModalBuilder()
      .setCustomId(`story_write_${storyId}`)
      .setTitle(storyInfo.story.title);

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('entry_content')
          .setLabel(lblWriteEntry)
          .setStyle(TextInputStyle.Paragraph)
          .setPlaceholder(`⚠️ ${txtWriteWarning}\n\n${txtWritePlaceholder}`)
          .setMaxLength(4000)
          .setMinLength(1)
          .setRequired(true)
      )
    );

    await interaction.showModal(modal);

  } catch (error) {
    log(`Error in handleWrite: ${error}`, { show: true, guildName: interaction?.guild?.name });
    await interaction.reply({
      content: await getConfigValue(connection, 'txtWriteFormFailed', interaction.guild.id),
      flags: MessageFlags.Ephemeral
    });
  }
}

export async function handleWriteModalSubmit(connection, interaction) {
  log(`handleWriteModalSubmit entry user=${interaction.user.username} customId=${interaction.customId}`, { show: false, guildName: interaction?.guild?.name });
  const guildId = interaction.guild.id;
  const storyId = interaction.customId.split('_')[2];
  const rawContent = interaction.fields.getTextInputValue('entry_content')
    .replace(/[​-‍﻿]/g, '')
    .trim()
    .substring(0, 4000);

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  // Resolve mentions to plain display text once, here, at the only point quick-mode content is
  // ever captured — see docs/plans/PLAN-mention-display-text.md. This is what gets stored, shown
  // in the confirm preview, posted to the thread, and exported; there is no later re-resolution.
  const placeholderCfg = await getConfigValue(connection, [
    'txtExportPlaceholderUser', 'txtExportPlaceholderChannel', 'txtExportPlaceholderRole'
  ], guildId);
  const content = await resolveMentionsToPlainText(rawContent, interaction.guild, placeholderCfg);
  let entryId = null;
  try {
    const [turnInfo] = await connection.execute(`
      SELECT t.turn_id, ${confirmedEntryCountSubquery()} + 1 AS turn_number FROM turn t
      JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
      WHERE sw.story_id = ? AND sw.discord_user_id = ? AND t.turn_status = ?
    `, [ENTRY_STATUS.CONFIRMED, storyId, interaction.user.id, TURN_STATUS.ACTIVE]);

    if (turnInfo.length === 0) {
      throw new Error('No active turn found');
    }
    const currentTurnId = turnInfo[0].turn_id;

    const [pendingEntry] = await connection.execute(`
      SELECT story_entry_id FROM story_entry
      WHERE turn_id = ? AND entry_status IN (?, ?)
    `, [currentTurnId, ENTRY_STATUS.PENDING, ENTRY_STATUS.DISCARDED]);

    if (pendingEntry.length > 0) {
      await updateEntryContent(connection, pendingEntry[0].story_entry_id, content, {
        status: ENTRY_STATUS.PENDING, resetCreatedAt: true, guildName: interaction?.guild?.name,
      });
      entryId = String(pendingEntry[0].story_entry_id);
    } else {
      const newId = await insertEntry(connection, {
        turnId: currentTurnId, content, status: ENTRY_STATUS.PENDING, guildName: interaction?.guild?.name,
      });
      entryId = String(newId);
    }

    const timeoutMinutes = parseInt(await getConfigValue(connection, 'cfgEntryTimeoutMinutes', guildId)) || 10;
    const expiresAt = new Date(Date.now() + (timeoutMinutes * 60 * 1000));
    const expiryTimestamp = `<t:${Math.floor(expiresAt.getTime() / 1000)}:R>`;

    const [[storyRow]] = await connection.execute(
      `SELECT scene_break_divider FROM story WHERE story_id = ?`,
      [storyId]
    );

    const previewPayload = await createPreviewEmbed(connection, content, guildId, expiryTimestamp, entryId, storyRow?.scene_break_divider ?? null, turnInfo[0].turn_number);
    await interaction.editReply(previewPayload);

    const reminderTimeout = setTimeout(async () => {
      pendingReminderTimeouts.delete(entryId);
      try {
        const user = await interaction.client.users.fetch(interaction.user.id);
        const dmCfg = await getConfigValue(connection, ['txtDMReminder', 'txtRecoveryInstructions', 'txtPreviewExpires', 'txtPreviewExpiresLine'], guildId);
        const expiresLine = replaceTemplateVariables(dmCfg.txtPreviewExpiresLine, { expires_label: dmCfg.txtPreviewExpires, expires: expiryTimestamp });
        await user.send(`${dmCfg.txtDMReminder}\n\n${dmCfg.txtRecoveryInstructions}\n\n${expiresLine}`);
      } catch (error) {
        log(`Could not send DM reminder to user ${interaction.user.username}`, { show: false, guildName: interaction?.guild?.name });
      }
    }, 5 * 60 * 1000);
    pendingReminderTimeouts.set(entryId, reminderTimeout);

  } catch (error) {
    log(`Error in handleWriteModalSubmit: ${error}`, { show: true, guildName: interaction?.guild?.name });
    await interaction.editReply({
      content: await getConfigValue(connection, 'txtEntryProcessFailed', interaction.guild.id)
    });
  }
}

export async function handleEntryConfirmation(connection, interaction) {
  log(`handleEntryConfirmation entry action=${interaction.customId.split('_')[0]} customId=${interaction.customId}`, { show: false, guildName: interaction?.guild?.name });
  const [action, , entryIdStr] = interaction.customId.split('_');
  const entryId = entryIdStr;

  try {
    await interaction.deferUpdate();

    if (action === 'confirm') {
      await confirmEntry(connection, entryId, interaction);
    } else if (action === 'discard') {
      await discardEntry(connection, entryId, interaction);
    }

  } catch (error) {
    log(`Error in handleEntryConfirmation: ${error}`, { show: true, guildName: interaction?.guild?.name });
    await interaction.editReply({
      content: await getConfigValue(connection, 'txtActionFailed', interaction.guild.id),
      components: []
    });
  }
}

export async function confirmEntry(connection, entryId, interaction) {
  log(`confirmEntry entry entryId=${entryId} user=${interaction.user.username}`, { show: false, guildName: interaction?.guild?.name });
  if (pendingReminderTimeouts.has(entryId)) {
    clearTimeout(pendingReminderTimeouts.get(entryId));
    pendingReminderTimeouts.delete(entryId);
  }

  const txn = await connection.getConnection();
  await txn.beginTransaction();

  try {
    // The entry takes its slot in the reading order as it becomes confirmed, not when the
    // pending row was staged: a draft that is never submitted must not hold a slot, and the
    // turn_number read just below counts rows by entry_order.
    const entryOrder = await nextEntryOrderForEntry(txn, entryId);
    await txn.execute(`
      UPDATE story_entry SET entry_status = ?, entry_order = ? WHERE story_entry_id = ?
    `, [ENTRY_STATUS.CONFIRMED, entryOrder, entryId]);

    const [entryInfo] = await txn.execute(`
      SELECT se.turn_id, se.content, sw.story_id, sw.discord_user_id, sw.discord_display_name, t.thread_id,
             s.story_thread_id, s.restricted_thread_id, s.rating, s.show_authors, s.scene_break_divider,
             ${turnNumberSubquery()} as turn_number
      FROM story_entry se
      JOIN turn t ON se.turn_id = t.turn_id
      JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
      JOIN story s ON sw.story_id = s.story_id
      WHERE se.story_entry_id = ?
    `, [ENTRY_STATUS.CONFIRMED, entryId]);

    if (entryInfo.length === 0) {
      throw new Error(`Entry not found for ID ${entryId}`);
    }

    const { turn_id, content, story_id, discord_user_id, discord_display_name, show_authors, scene_break_divider, turn_number, thread_id: turnThreadId } = entryInfo[0];
    const activeThreadId = getActiveThreadId(entryInfo[0]);

    const ended = await endTurnGuarded(txn, turn_id);
    if (!ended) {
      await txn.rollback();
      await interaction.editReply({
        content: await getConfigValue(connection, 'txtWriteTurnEnded', interaction.guild.id),
        embeds: [],
        components: []
      });
      return;
    }

    const nextWriterId = await PickNextWriter(txn, story_id);
    const nextTurnResult = nextWriterId
      ? await NextTurn(txn, interaction, nextWriterId)
      : { success: false, error: 'No eligible next writer' };

    await txn.commit();

    // A turn that started in normal or slow mode and switched to Quick still has its turn thread,
    // kept for the writer's draft. Close it the same way a finalized turn's thread is closed.
    if (turnThreadId) {
      await endTurnThread(connection, interaction.guild, turnThreadId, discord_user_id, interaction.guild.id)
        .catch(err => log(`confirmEntry: turn thread ${turnThreadId} cleanup failed for story ${story_id}: ${err?.stack ?? err}`, { show: true, guildName: interaction?.guild?.name }));
    }

    if (!nextTurnResult.success) {
      log(`confirmEntry: NextTurn failed for story ${story_id} after turn ${turn_id} was confirmed — story has no active turn: ${nextTurnResult.error}`, { show: true, guildName: interaction?.guild?.name, hub: true });
    }

    try {
      const storyThread = await interaction.guild.channels.fetch(activeThreadId);
      if (storyThread.locked) await storyThread.setLocked(false).catch(() => {});
      if (storyThread.archived) await storyThread.setArchived(false).catch(() => {});
      await postEntryToThread(connection, storyThread, {
        content, storyId: story_id, turnNumber: turn_number, writerName: discord_display_name,
        showAuthors: !!show_authors, sceneBreakDivider: scene_break_divider, guildId: interaction.guild.id,
      });
    } catch (threadError) {
      log(`Failed to post entry to story thread: ${threadError}`, { show: true, guildName: interaction?.guild?.name });
    }

    await interaction.editReply({
      content: await getConfigValue(connection, 'txtEntrySubmitted', interaction.guild.id),
      embeds: [],
      components: []
    });

  } catch (error) {
    await txn.rollback();
    log(`Error in confirmEntry: ${error}`, { show: true, guildName: interaction?.guild?.name });
    throw error;
  } finally {
    txn.release();
  }
}

export async function discardEntry(connection, entryId, interaction) {
  log(`discardEntry entry entryId=${entryId} user=${interaction.user.username}`, { show: false, guildName: interaction?.guild?.name });
  if (pendingReminderTimeouts.has(entryId)) {
    clearTimeout(pendingReminderTimeouts.get(entryId));
    pendingReminderTimeouts.delete(entryId);
  }

  try {
    await connection.execute(`
      UPDATE story_entry SET entry_status = ? WHERE story_entry_id = ?
    `, [ENTRY_STATUS.DISCARDED, entryId]);

    await interaction.editReply({
      content: await getConfigValue(connection, 'txtEntryDiscarded', interaction.guild.id),
      embeds: [],
      components: []
    });

  } catch (error) {
    log(`Error in discardEntry: ${error}`, { show: true, guildName: interaction?.guild?.name });
    throw error;
  }
}

export async function createPreviewEmbed(connection, content, guildId, discordTimestamp, entryId, sceneBreakDivider = null, turnNumber = null) {
  const [title, expiresLabel, statsLabel, statsTemplate, expiresLineTemplate, btnSubmit, btnDiscard, footerTemplates] = await Promise.all([
    getConfigValue(connection, 'txtPreviewTitle', guildId),
    getConfigValue(connection, 'txtPreviewExpires', guildId),
    getConfigValue(connection, 'lblEntryStats', guildId),
    getConfigValue(connection, 'txtEntryStatsTemplate', guildId),
    getConfigValue(connection, 'txtPreviewExpiresLine', guildId),
    getConfigValue(connection, 'btnSubmit', guildId),
    getConfigValue(connection, 'btnDiscard', guildId),
    getConfigValue(connection, ENTRY_FOOTER_KEYS, guildId),
  ]);

  // Word count lives in the shared entry footer now. This field carries what only matters while
  // writing: the character limit and when the preview expires (timestamps render in fields but
  // not in footers).
  // The expiry line is its own key so the reminder DM above uses the same wording.
  const statsText = [
    replaceTemplateVariables(statsTemplate, { char_count: content.length }),
    replaceTemplateVariables(expiresLineTemplate, { expires_label: expiresLabel, expires: discordTimestamp }),
  ].join('\n');

  const statsRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`confirm_entry_${entryId}`)
      .setLabel(btnSubmit)
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`discard_entry_${entryId}`)
      .setLabel(btnDiscard)
      .setStyle(ButtonStyle.Danger)
  );

  const pages = buildEntryPages(content, { turnNumber, writerName: null, showAuthors: false, storyEntryId: entryId, sceneBreakDivider });
  const page = pages[0];

  const result = buildEntryEmbed(page, {
    title,
    pageIndex: 0,
    totalPages: pages.length,
    context: 'preview',
    extraButtons: [statsRow],
    guildId,
    imagePageIndex: 0,
    footerTemplates,
  });

  if (result.embeds[0]) {
    result.embeds[0].addFields({ name: statsLabel, value: statsText });
  }

  return result;
}
