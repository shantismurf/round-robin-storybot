import { getConfigValue, log, logGuildEvent, replaceTemplateVariables } from './utilities.js';
import { ChannelType, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { STORY_STATUS, TURN_STATUS, JOB_STATUS, WRITER_STATUS, STORY_MODE } from './constants.js';
import { postStoryFeedCreationAnnouncement, postStoryFeedActivationAnnouncement } from './announcements.js';
import { resolveFeedChannelId, isRestricted, joinRefusalMessage } from './story/_metadata.js';
import { checkStoryDelay } from './story/_delay.js';
import { PickNextWriter, NextTurn, postStoryThreadActivity } from './story/_turn.js';
import { updateStoryStatusMessage, buildThreadTitle } from './story/_storyStatus.js';
import { postEntryToThread } from './story/_entryRenderer.js';
import { seedStarterOpening } from './story/_starterOpening.js';
import { starterActionEmbed } from './story/_strangerTurn.js';
import { getStarterTutorial } from './story/_starterTutorial.js';

// Config the starter story's opening posts (postStoryThreadOpening, and postStrangerStays on the first join). _starterStory.js checks
// these are all present before it creates the story.
export const STARTER_OPENING_KEYS = [
  'txtStoryThreadTurnStartSlow', 'txtStarterStoryInvite', 'btnJoinStory', 'txtStarterStoryStays', 'txtStarterStoryStaysTips',
  'txtStarterStorySignUpSheet', 'lblStatusNextWriter', 'cfgStarterStoryLeavesColor',
];

export { checkStoryDelay } from './story/_delay.js';
export { PickNextWriter, NextTurn, postStoryThreadActivity, deleteThreadAndAnnouncement, skipActiveTurn } from './story/_turn.js';
export { updateStoryStatusMessage } from './story/_storyStatus.js';
export { migrateStoryThread } from './story/_migration.js';

/**
 * Returns the currently active story thread ID.
 * story_thread_id is the permanent unrestricted thread (set at creation, never overwritten).
 * restricted_thread_id is the permanent restricted thread (set on first NR->M migration).
 * For restricted-rated stories that have a dedicated restricted thread, that is the active one.
 */
export function getActiveThreadId(story) {
  return (isRestricted(story.rating) && story.restricted_thread_id)
    ? story.restricted_thread_id
    : story.story_thread_id;
}

/**
 * CreateStory function with explicit transaction handling
 */
export async function CreateStory(connection, interaction, storyInput, { starter = null } = {}) {
  log(`CreateStory: entry title="${storyInput.storyTitle}"`, { show: false, guildName: interaction?.guild?.name });
  const guild_id = interaction.guild.id;
  const txn = await connection.getConnection();
  await txn.beginTransaction();

  try {

    // Step 1: Insert story record
    const storyStatus = (storyInput.delayHours > 0 || storyInput.delayWriters > 0) ? STORY_STATUS.DELAYED : STORY_STATUS.ACTIVE;

    // Calculate next guild-local story number
    const [[{ nextGuildStoryId }]] = await txn.execute(
      `SELECT COALESCE(MAX(guild_story_id), 0) + 1 AS nextGuildStoryId FROM story WHERE guild_id = ?`,
      [guild_id]
    );

    const [storyResult] = await txn.execute(
      `INSERT INTO story (guild_id, guild_story_id, title, story_status, mode, turn_length_hours,
       reminder_timing, story_turn_privacy, show_authors, story_delay_hours, story_delay_users, story_order_type, max_writers,
       rating, warnings, main_pairing, other_relationships, characters, dynamic, tags, scene_break_divider, summary, ground_rules)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        guild_id,
        nextGuildStoryId,
        storyInput.storyTitle,
        storyStatus,
        storyInput.mode ?? STORY_MODE.NORMAL,
        storyInput.turnLength,
        storyInput.timeoutReminder,
        storyInput.hideTurnThreads,
        storyInput.showAuthors,
        storyInput.delayHours,
        storyInput.delayWriters,
        storyInput.orderType,
        storyInput.maxWriters ?? null,
        storyInput.rating ?? 'NR',
        storyInput.warnings ?? null,
        storyInput.mainPairing ?? null,
        storyInput.otherRelationships ?? null,
        storyInput.characters ?? null,
        storyInput.dynamic ?? null,
        storyInput.tags ?? null,
        storyInput.sceneBreakDivider ?? null,
        storyInput.summary ?? null,
        storyInput.groundRules ?? null
      ]
    );

    const storyId = storyResult.insertId;
    const guildStoryId = nextGuildStoryId;

    // Step 2: Create delay job if needed
    if (storyInput.delayHours) {
      const delayTime = new Date(Date.now() + (storyInput.delayHours * 60 * 60 * 1000));
      await txn.execute(
        `INSERT INTO job (job_type, payload, run_at, job_status) VALUES (?, ?, ?, ?)`,
        ['checkStoryDelay', JSON.stringify({ storyId }), delayTime, JOB_STATUS.PENDING]
      );
    }

    // Step 3: Get story feed channel (restricted if M/E rated) and create story thread
    const storyFeedChannelId = await resolveFeedChannelId(connection, guild_id, storyInput.rating ?? 'NR');
    const channel = await interaction.guild.channels.fetch(storyFeedChannelId);

    if (!channel) {
      throw new Error('Story feed channel not found');
    }

    const threadTitle = await buildThreadTitle(connection, {
      guild_id,
      guild_story_id: guildStoryId,
      title: storyInput.storyTitle,
      story_status: storyStatus
    });

    const storyThread = await channel.threads.create({
      name: threadTitle,
      type: ChannelType.PublicThread,
      reason: `Story thread for story ID ${guildStoryId}`
    });

    // Step 4: Update story with thread ID
    await txn.execute(
      `UPDATE story SET story_thread_id = ? WHERE story_id = ?`,
      [storyThread.id, storyId]
    );

    // Step 5 (starter story only): the made-up stranger joins first, so it is the creator while
    // it is in the story, and its opening entry goes in as Turn 1, already ended. A real turn
    // started through NextTurn would open a turn thread and DM the bot's own account.
    let strangerWriterId = null;
    if (starter) {
      strangerWriterId = await seedStarterOpening(txn, storyId, interaction.client.user.id, starter);
      log(`CreateStory: starter story ${storyId} seeded with stranger writer ${strangerWriterId}`, { show: false, guildName: interaction?.guild?.name });
    }

    // Step 6: Add the person who clicked as a writer (the creator). The starter story adds no one:
    // it waits, delayed until a second writer joins, and the first person to join starts the
    // tutorial (LeeAnn, 2026-12-16). See StoryJoin's starterStart.
    let writerResult = null;
    if (!starter) {
      writerResult = await StoryJoin(txn, interaction, storyInput, storyId);
      if (!writerResult.success) {
        throw new Error(writerResult.error);
      }
    }

    // Step 7: Start the first turn if story is active (no delay). Announcement is deferred so the
    // thread's opening lines can go in order after commit (postStoryThreadOpening).
    let turnResult = null;
    if (storyStatus === STORY_STATUS.ACTIVE) {
      const firstWriterId = await PickNextWriter(txn, storyId);
      if (!firstWriterId) {
        throw new Error('No writer available to start the first turn');
      }
      turnResult = await NextTurn(txn, interaction, firstWriterId, { deferAnnouncement: true });
      if (!turnResult.success) {
        throw new Error(turnResult.error);
      }
    }

    // Commit transaction
    await txn.commit();

    // The starter story gets its own event, so it doesn't count as an admin making a story
    await logGuildEvent(connection, guild_id, starter ? 'starter_story_created' : 'story_created');

    // The creator is the story's first writer — add them to the story thread the same way
    // handleJoinConfirm adds joiners. For the starter story it is the admin who ran setup, added
    // so they can find the thread, though they are not a writer until they join.
    storyThread.members.add(interaction.user.id)
      .then(() => log(`CreateStory: added creator ${interaction.user.username} to story thread ${storyThread.id} for story ${storyId}`, { show: false, guildName: interaction?.guild?.name }))
      .catch(error =>
        log(`CreateStory: failed to add creator ${interaction.user.username} to story thread ${storyThread.id} for story ${storyId}: ${error?.stack ?? error}`, { show: true, guildName: interaction?.guild?.name })
      );

    // Post story creation announcement after commit so writer count is visible
    await postStoryFeedCreationAnnouncement(connection, storyId, interaction, { creatorName: starter?.strangerName ?? null });

    postStoryThreadOpening(connection, interaction, storyId, storyThread, {
      creatorName: writerResult?.displayName ?? null, turnResult, starter,
    });

    return {
      success: true,
      storyId,
      message: `✅ **Story "${storyInput.storyTitle}" created successfully!**\n${writerResult?.confirmationMessage ?? ''}`
    };

  } catch (error) {
    await txn.rollback();
    log(`CreateStory failed: ${error}`, { show: true, guildName: interaction?.guild?.name });

    const txtThreadCreationFailed = await getConfigValue(connection, 'txtThreadCreationFailed', interaction.guild.id);
    return {
      success: false,
      error: txtThreadCreationFailed
    };
  } finally {
    txn.release();
  }
}

/**
 * The story thread's opening lines, posted in order after CreateStory commits. Not awaited by
 * CreateStory, so the /story add reply doesn't wait on Discord, but sequential inside so the
 * lines land in order: the status post (and creator tip) first, then the creator's join line,
 * then the first turn's start line.
 *
 * Every story now gets the creator's join line (LeeAnn, 2026-11-19). Before, only the Join
 * button's confirm step posted one, so creators never had one.
 *
 * The starter story has no creator yet: it posts the stranger's Turn 1 start line, its entry,
 * and an invitation with the Join button. The first person to join starts the tutorial, and the
 * stranger's sign-up sheet and tips post then (handleJoinConfirm, postStrangerStays).
 */
async function postStoryThreadOpening(connection, interaction, storyId, storyThread, { creatorName, turnResult, starter }) {
  const guild = interaction.guild;
  try {
    await updateStoryStatusMessage(connection, guild, storyId);

    if (starter) {
      const cfg = await getConfigValue(connection, ['txtStoryThreadTurnStartSlow', 'txtStarterStoryInvite', 'btnJoinStory', 'cfgStarterStoryLeavesColor'], guild.id);
      await storyThread.send(replaceTemplateVariables(cfg.txtStoryThreadTurnStartSlow, { turn_number: '1', writer_name: starter.strangerName }));
      // Same author line and footer as every other posted entry (story/_entryRenderer.js)
      await postEntryToThread(connection, storyThread, {
        content: starter.entryText, storyId, turnNumber: 1, writerName: starter.strangerName, showAuthors: true,
        sceneBreakDivider: starter.sceneBreakDivider ?? null, guildId: guild.id,
      });
      // The invitation: a stranger embed with the status post's own Join button under it
      const joinRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`story_join_${storyId}`).setLabel(cfg.btnJoinStory).setStyle(ButtonStyle.Primary)
      );
      await storyThread.send({ embeds: [starterActionEmbed(cfg.txtStarterStoryInvite, cfg.cfgStarterStoryLeavesColor, guild?.name)], components: [joinRow] });
      log(`postStoryThreadOpening: starter story ${storyId} opening and invitation posted in thread ${storyThread.id}`, { show: false, guildName: guild?.name });
      return;
    }

    const template = await getConfigValue(connection, 'txtStoryThreadWriterJoin', guild.id);
    await storyThread.send(replaceTemplateVariables(template, { writer_name: creatorName }));
    if (turnResult?.announce) await turnResult.announce(connection);
    log(`postStoryThreadOpening: opening posted for story ${storyId} in thread ${storyThread.id}`, { show: false, guildName: guild?.name });
  } catch (error) {
    log(`postStoryThreadOpening failed for story ${storyId} thread ${storyThread?.id}: ${error?.stack ?? error}`, { show: true, guildName: guild?.name });
  }
}

/**
 * StoryJoin function - adds a writer to a story. Someone who left gets their old story_writer row
 * switched back to Active, so their past entries stay theirs. It takes a new joined_at, so whoever
 * became the creator while they were gone keeps the role (LeeAnn, 2026-12-23).
 * storyInput.anyStatus also restores paused and removed writers. Only handleReopenStory passes it.
 */
export async function StoryJoin(connection, interaction, storyInput, storyId) {
  log(`StoryJoin: entry storyId=${storyId} user=${interaction.user.username}`, { show: false, guildName: interaction?.guild?.name });
  try {
    const guild_id = interaction.guild.id;
    const userId = interaction.user.id;
    const displayName = interaction.member.displayName || interaction.user.displayName || interaction.user.username;
    const penName = storyInput.penName || displayName;

    // Check if user is or was in this story
    const [existingWriter] = await connection.execute(
      `SELECT story_writer_id, sw_status FROM story_writer WHERE story_id = ? AND discord_user_id = ?`,
      [storyId, userId]
    );
    const formerWriter = existingWriter[0] ?? null;

    if (formerWriter) {
      const mayRestore = storyInput.anyStatus && formerWriter.sw_status !== WRITER_STATUS.ACTIVE;
      const refusal = mayRestore ? null : await joinRefusalMessage(connection, formerWriter.sw_status, guild_id);
      if (refusal) {
        log(`StoryJoin: user ${displayName} (${userId}) can't join story ${storyId}, writer status ${formerWriter.sw_status}`, { show: true, guildName: interaction?.guild?.name });
        return { success: false, error: refusal };
      }
    }

    const turnPrivacy = storyInput.writerTurnPrivacy !== undefined ? storyInput.writerTurnPrivacy : storyInput.keepPrivate;
    const notificationPrefs = storyInput.notificationPrefs || 'dm';

    // Goes to the end of a Fixed order rotation. The highest order plus one, not the active writer
    // count plus one, which repeats a number once anyone has left.
    const [orderResult] = await connection.execute(
      `SELECT COALESCE(MAX(writer_order), 0) + 1 AS next_order FROM story_writer WHERE story_id = ?`,
      [storyId]
    );
    const writerOrder = Number(orderResult[0].next_order);

    let storyWriterId;
    if (formerWriter) {
      // Guarded on the status just read, so a second click can't join twice
      const [restored] = await connection.execute(
        `UPDATE story_writer SET sw_status = ?, joined_at = NOW(), left_at = NULL, discord_display_name = ?,
                pen_name = ?, turn_privacy = ?, notification_prefs = ?, writer_order = ?
         WHERE story_writer_id = ? AND sw_status = ?`,
        [WRITER_STATUS.ACTIVE, displayName, penName, turnPrivacy, notificationPrefs, writerOrder,
         formerWriter.story_writer_id, formerWriter.sw_status]
      );
      if (restored.affectedRows === 0) {
        return { success: false, error: await joinRefusalMessage(connection, WRITER_STATUS.ACTIVE, guild_id) };
      }
      storyWriterId = formerWriter.story_writer_id;
      log(`StoryJoin: ${displayName} (${userId}) rejoined story ${storyId} as writer ${storyWriterId}`, { show: true, guildName: interaction?.guild?.name });
    } else {
      const [writerResult] = await connection.execute(
        `INSERT INTO story_writer (story_id, discord_user_id, discord_display_name, pen_name, turn_privacy, notification_prefs, writer_order)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [storyId, userId, displayName, penName, turnPrivacy, notificationPrefs, writerOrder]
      );
      storyWriterId = writerResult.insertId;
    }

    // Check story delay status
    const delayResult = await checkStoryDelay(connection, storyId);

    let confirmationMessage = '';
    let shouldStartTurn = false;

    if (delayResult.madeActive) {
      // Story became active, start turn
      shouldStartTurn = true;
      const txtStoryActive = await getConfigValue(connection, 'txtStoryActive', guild_id);
      confirmationMessage += `\n${txtStoryActive}`;

      // Post story activation announcement to feed channel
      const [storyInfo] = await connection.execute(`SELECT title FROM story WHERE story_id = ?`, [storyId]);
      if (storyInfo.length > 0) {
        await postStoryFeedActivationAnnouncement(connection, storyId, interaction, storyInfo[0].title);
      }
    } else if (delayResult.writerDelayMessage) {
      confirmationMessage += `\n${delayResult.writerDelayMessage}`;
    } else if (delayResult.hourDelayMessage) {
      confirmationMessage += `\n${delayResult.hourDelayMessage}`;
    }

    // The guided starter story waits for its first joiner: they become the stranger's partner. Their
    // turn's announcement is held so handleJoinConfirm can post the join line first, then the turn
    // line, then the stranger's sign-up sheet and tips (postStrangerStays).
    let starterStart = null;
    if (shouldStartTurn) {
      const tutorial = await getStarterTutorial(connection, storyId);
      const isTutorialStart = tutorial?.adminWriterId === storyWriterId;
      if (isTutorialStart) {
        // The stranger pins itself as Next Writer, so the status post shows the pen coming back
        await connection.execute(`UPDATE story SET next_writer_id = ? WHERE story_id = ?`, [tutorial.strangerWriterId, storyId]);
        log(`StoryJoin: ${displayName} (${userId}) is the first to join starter story ${storyId}, the tutorial starts`, { show: true, guildName: interaction?.guild?.name });
      }
      const turnResult = await NextTurn(connection, interaction, storyWriterId, { deferAnnouncement: isTutorialStart });
      if (!turnResult.success) {
        log(`StoryJoin: NextTurn failed activating story ${storyId} — story has no active turn: ${turnResult.error}`, { show: true, guildName: interaction?.guild?.name, hub: true });
      } else if (isTutorialStart) {
        starterStart = { announce: turnResult.announce, turnThreadId: turnResult.threadId, strangerName: tutorial.strangerName, adminName: displayName };
      }
    }

    return {
      success: true,
      confirmationMessage,
      storyWriterId,
      displayName,
      starterStart
    };

  } catch (error) {
    log(`StoryJoin failed: ${error}`, { show: true, guildName: interaction?.guild?.name });
    const txtStoryJoinFail = await getConfigValue(connection, 'txtStoryJoinFail', interaction.guild.id);
    return {
      success: false,
      error: txtStoryJoinFail
    };
  }
}
