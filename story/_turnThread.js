// Turn thread lifecycle at the start of a turn and while it runs: opening the thread, building
// its welcome post and editing that post in place when the turn changes under it (story mode
// change, Extend, Resume). Split out of story/_turn.js, which keeps turn selection, creation
// and ending. See docs/plans/PLAN-turn-sync-on-mode-change.md.
import { ChannelType, ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { getConfigValue, log, replaceTemplateVariables } from '../utilities.js';
import { resolveFeedChannelId } from './_metadata.js';
import { getActiveThreadId } from '../storybot.js';
import { STORY_MODE, ENTRY_STATUS, WRITER_STATUS } from '../constants.js';

// Columns every caller below needs, in the shape NextTurn's own writer query returns, so the
// same object can be passed to either path.
const TURN_CONTEXT_COLUMNS = `
  t.turn_id, t.thread_id, t.welcome_message_id, t.turn_ends_at, t.turn_status,
  sw.story_writer_id, sw.story_id, sw.discord_user_id, sw.discord_display_name, sw.turn_privacy, sw.notification_prefs,
  s.mode, s.turn_length_hours, s.story_thread_id, s.restricted_thread_id, s.story_turn_privacy, s.title,
  s.reminder_timing, s.guild_id, s.guild_story_id, s.show_authors, s.rating, s.story_status`;

/**
 * Unarchive a thread if Discord has archived it. Discord archives quiet threads on its own and then
 * refuses to rename, lock or unlock them (error 50083), so call this before any of those. Errors
 * are left to the caller, whose own edit would fail for the same reason.
 */
export async function wakeThread(thread) {
  if (!thread.archived) return;
  await thread.setArchived(false);
  log(`wakeThread: archived thread ${thread.id} reopened`, { show: false, guildName: thread.guild?.name });
}

/**
 * The live turn of a story with its writer and story fields, or null when no turn is running.
 */
export async function loadActiveTurnContext(connection, storyId, activeStatus) {
  const [rows] = await connection.execute(
    `SELECT ${TURN_CONTEXT_COLUMNS}
     FROM turn t
     JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
     JOIN story s ON sw.story_id = s.story_id
     WHERE sw.story_id = ? AND t.turn_status = ?
     LIMIT 1`,
    [storyId, activeStatus]
  );
  return rows[0] ?? null;
}

/**
 * Builds the welcome post for a turn thread from the story's CURRENT mode and the turn's
 * deadline, so the same code serves the first send and every later edit.
 * Quick mode only reaches here when a story switched to Quick mid-turn: the thread stays open
 * for the writer's draft, the text points to /story write, and Finalize is left off.
 */
export async function buildWelcomePost(connection, writer, guildId, turnEndsAt) {
  const isSlowMode = writer.mode === STORY_MODE.SLOW;
  const isQuickMode = writer.mode === STORY_MODE.QUICK;
  const mediaChannelId = await getConfigValue(connection, 'cfgMediaChannelId', guildId);
  const mediaConfigured = mediaChannelId && mediaChannelId !== 'cfgMediaChannelId';

  let welcomeKey;
  if (isQuickMode) {
    welcomeKey = ['txtQuickModeWelcomeSwitched'];
  } else if (isSlowMode) {
    welcomeKey = mediaConfigured ? ['txtSlowModeWelcome', 'txtNormalModeImageHelp'] : ['txtSlowModeWelcomeNoMedia'];
  } else {
    welcomeKey = mediaConfigured ? ['txtNormalModeWelcome', 'txtNormalModeImageHelp'] : ['txtNormalModeWelcomeNoMedia'];
  }

  const cfgKeys = [...welcomeKey, 'btnFinalizeEntry', 'btnSkipTurn', 'btnViewLastEntry'];
  const cfg = await getConfigValue(connection, cfgKeys, guildId);
  const welcomeMsg = welcomeKey.map(key => cfg[key]).join('\n\n');

  const storyThreadLink = `https://discord.com/channels/${guildId}/${getActiveThreadId(writer)}`;
  const welcomeTokens = {
    story_title: writer.title,
    story_id: writer.guild_story_id,
    story_thread_link: storyThreadLink,
    writer_name: writer.discord_display_name,
  };
  if (!isSlowMode && turnEndsAt) {
    const unixTs = Math.floor(new Date(turnEndsAt).getTime() / 1000);
    welcomeTokens.turn_end_full = `<t:${unixTs}:F>`;
    welcomeTokens.turn_end_relative = `<t:${unixTs}:R>`;
  }
  const welcomeContent = replaceTemplateVariables(welcomeMsg, welcomeTokens);

  // Check whether there is a previous confirmed entry to offer
  const [lastEntryRows] = await connection.execute(
    `SELECT se.content, sw.discord_display_name
     FROM story_entry se
     JOIN turn t ON se.turn_id = t.turn_id
     JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
     WHERE sw.story_id = ? AND se.entry_status = ?
     ORDER BY t.started_at DESC LIMIT 1`,
    [writer.story_id, ENTRY_STATUS.CONFIRMED]
  );
  const hasPreviousEntry = lastEntryRows.length > 0;

  const buttons = [];
  if (!isQuickMode) {
    buttons.push(new ButtonBuilder()
      .setCustomId(`finalize_entry_${writer.story_id}`)
      .setLabel(cfg.btnFinalizeEntry)
      .setStyle(ButtonStyle.Success));
  }
  buttons.push(new ButtonBuilder()
    .setCustomId(`skip_turn_${writer.story_id}`)
    .setLabel(cfg.btnSkipTurn)
    .setStyle(ButtonStyle.Secondary));
  if (hasPreviousEntry) {
    buttons.push(new ButtonBuilder()
      .setCustomId(`view_last_entry_${writer.story_id}`)
      .setLabel(cfg.btnViewLastEntry)
      .setStyle(ButtonStyle.Secondary));
  }

  // Embed, not plain content (docs/plans/PLAN-panel-rework-and-ground-rules.md Part 2, "Welcome-
  // message embed conversion comes first") — plain `content` parses @everyone/role/user mentions
  // live, and this is the one place admin-authored freeform text could flow into a message a
  // writer can't opt out of seeing. Embeds never parse mentions regardless of what ends up in
  // them. Accent color matches the mode colors already used for the story panel container
  // (story/_metadataModals.js's buildStoryPanel).
  const modeColors = { [STORY_MODE.QUICK]: 0xE040FB, [STORY_MODE.SLOW]: 0x5865F2 };
  const welcomeEmbed = new EmbedBuilder()
    .setDescription(welcomeContent)
    .setColor(modeColors[writer.mode] ?? 0x57F287);

  return { embeds: [welcomeEmbed], components: [new ActionRowBuilder().addComponents(buttons)] };
}

/**
 * Sends the welcome post to a turn thread and stores its message id on the turn, so later
 * changes can edit it in place.
 */
export async function postWelcomeMessage(connection, thread, writer, guildId, turnEndsAt, turnId) {
  log(`postWelcomeMessage: entry storyId=${writer.story_id} (${writer.title}) turn=${turnId} writerId=${writer.discord_user_id} (${writer.discord_display_name}) mode=${writer.mode}`, { show: false });
  const post = await buildWelcomePost(connection, writer, guildId, turnEndsAt);
  const message = await thread.send(post);
  await connection.execute(`UPDATE turn SET welcome_message_id = ? WHERE turn_id = ?`, [message.id, turnId]);
  log(`postWelcomeMessage: welcome post ${message.id} stored on turn ${turnId}`, { show: false });
  return message.id;
}

/** The people to add to a new turn thread: the writer, plus every other active writer when public. */
export async function turnThreadMemberIds(connection, writer, isPrivateThread, botUserId) {
  const ids = [String(writer.discord_user_id)];
  if (!isPrivateThread) {
    const [rows] = await connection.execute(
      `SELECT discord_user_id FROM story_writer WHERE story_id = ? AND sw_status = ?`,
      [writer.story_id, WRITER_STATUS.ACTIVE]
    );
    for (const r of rows) {
      const id = String(r.discord_user_id);
      if (!ids.includes(id)) ids.push(id);
    }
  }
  return ids.filter((id) => id !== botUserId);
}

async function addTurnThreadMembers(connection, thread, writer, isPrivateThread, guild) {
  const ids = await turnThreadMemberIds(connection, writer, isPrivateThread, guild?.client?.user?.id ?? null);
  for (const id of ids) {
    await thread.members.add(id).catch((err) =>
      log(`openTurnThread: could not add ${id} to turn thread ${thread.id}, story ${writer.title} (${writer.story_id}): ${err?.message ?? err}`, { show: true, guildName: guild?.name }));
  }
  log(`openTurnThread: added ${ids.length} member(s) to ${isPrivateThread ? 'private' : 'public'} turn thread ${thread.id}, story ${writer.story_id}`, { show: false, guildName: guild?.name });
}

/**
 * Opens a turn thread on the story's feed channel, adds its members (addTurnThreadMembers), saves
 * the thread id on the turn and posts the welcome. Used when a turn starts in normal or slow
 * mode, and when a quick mode turn switches to one of them mid-turn. Returns the thread.
 */
export async function openTurnThread(connection, guild, writer, turnId, turnNumber, turnEndsAt) {
  const guildId = guild.id;
  const storyFeedChannelId = await resolveFeedChannelId(connection, guildId, writer.rating ?? 'NR');
  const channel = await guild.channels.fetch(storyFeedChannelId);

  const threadTitleTemplate = await getConfigValue(connection, 'txtTurnThreadTitle', guildId);
  const threadTitle = replaceTemplateVariables(threadTitleTemplate, {
    story_id: writer.guild_story_id,
    storyTurnNumber: turnNumber,
    'user display name': writer.discord_display_name
  });

  const isPrivateThread = !!(writer.story_turn_privacy || writer.turn_privacy);
  const thread = await channel.threads.create({
    name: threadTitle,
    type: isPrivateThread ? ChannelType.PrivateThread : ChannelType.PublicThread,
    reason: `Turn thread for story ${writer.story_id}`
  });

  // Discord only lists a thread under its channel for people who have joined it, so the writer
  // is always added, public or private. A public thread (story AND writer both public) also gets
  // every other active writer in the story, so they can see it's there (LeeAnn, 2026-12-16). The
  // bot's own id is skipped (the guided starter story's stranger writes under it).
  await addTurnThreadMembers(connection, thread, writer, isPrivateThread, guild);

  await connection.execute(`UPDATE turn SET thread_id = ? WHERE turn_id = ?`, [thread.id, turnId]);
  log(`Turn thread created: turn ${turnId}, thread ${thread.id} (${isPrivateThread ? 'private' : 'public'}), story ${writer.title} (${writer.story_id}), writer ${writer.discord_display_name} (${writer.discord_user_id})`, { show: true, guildName: guild?.name });

  await postWelcomeMessage(connection, thread, writer, guildId, turnEndsAt, turnId);
  return thread;
}

/**
 * Rebuilds a running turn's welcome post from the current story and turn and edits it in place.
 * Returns true when the post was edited, false when there is nothing to edit (no turn thread,
 * a turn started before welcome ids were stored, or the post was deleted), so the caller can
 * fall back to posting a notice.
 */
export async function refreshWelcomePost(connection, guild, turn) {
  if (!turn?.thread_id || !turn.welcome_message_id) {
    log(`refreshWelcomePost: turn ${turn?.turn_id} has no ${turn?.thread_id ? 'stored welcome post id' : 'turn thread'}, nothing to edit`, { show: false, guildName: guild?.name });
    return false;
  }
  try {
    const thread = await guild.channels.fetch(turn.thread_id).catch(() => null);
    const message = thread ? await thread.messages.fetch(turn.welcome_message_id).catch(() => null) : null;
    if (!message) {
      log(`refreshWelcomePost: welcome post ${turn.welcome_message_id} for turn ${turn.turn_id} not found in thread ${turn.thread_id}`, { show: false, guildName: guild?.name });
      return false;
    }
    await message.edit(await buildWelcomePost(connection, turn, guild.id, turn.turn_ends_at));
    log(`refreshWelcomePost: welcome post ${message.id} edited for turn ${turn.turn_id}, story ${turn.story_id}, mode=${turn.mode}`, { show: false, guildName: guild?.name });
    return true;
  } catch (err) {
    log(`refreshWelcomePost failed for turn ${turn.turn_id}, story ${turn.title} (${turn.story_id}): ${err?.stack ?? err}`, { show: true, guildName: guild?.name });
    return false;
  }
}
