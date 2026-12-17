/**
 * The guided starter story's stranger, the Discord side: its turns, the Continue button, and its
 * goodbye. The state it reads lives in story/_starterTutorial.js.
 *
 * The stranger writes under the bot's own user id, so NextTurn hands any turn meant for it to
 * playStrangerTurn instead of opening a turn thread and DMing the bot. What happens depends on
 * how far the tutorial has got (strangerStage):
 *   - 'pass': the admin passed before writing anything. The stranger takes no turn, posts a
 *     nudge and hands the pen straight back.
 *   - 'turn3' / 'turn5': a stranger turn starts (no thread, no timer). The feed channel gets a
 *     link back to the story thread, and the story thread gets a Continue button. Only the
 *     admin who ran setup can press it.
 *   - Continue on Turn 3: the sleight of hand (a Scene Break Divider edited into the admin's
 *     entry), then a starterStrangerTurn job finishes the turn a moment later.
 *   - Continue on Turn 5: the turn finishes at once and the stranger leaves the story.
 *
 * All text is config (config_onboarding.sql), written by LeeAnn. See
 * docs/plans/PLAN-guided-starter-story.md.
 */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags } from 'discord.js';
import { getConfigValue, getTurnNumber, log, replaceTemplateVariables } from '../utilities.js';
import { TURN_STATUS, JOB_STATUS, WRITER_STATUS, ENTRY_STATUS } from '../constants.js';
import { getActiveThreadId } from '../storybot.js';
import { resolveFeedChannelId } from './_metadata.js';
import { updateStoryStatusMessage } from './_storyStatus.js';
import { NextTurn, PickNextWriter, endTurnGuarded, postStoryThreadActivity, buildSyntheticContext } from './_turn.js';
import { postEntryToThread } from './_entryRenderer.js';
import { insertEntry, updateEntryContent } from './_entryContent.js';
import { nextEntryOrder } from './_entryOrder.js';
import {
  readStarterTutorial, getStarterTutorial, countConfirmedEntries, countEndedTurns, strangerStage,
} from './_starterTutorial.js';

export const CONTINUE_BUTTON_PREFIX = 'story_starter_continue_';
export const STRANGER_TURN_JOB = 'starterStrangerTurn';
// The pause between the sleight of hand and the stranger's Turn 3 entry (LeeAnn: 20 to 30
// seconds). An in-process timer keeps it exact. The job is only a backup for a restart during the
// pause, since the job runner polls once a minute. Whichever runs second finds the turn ended
// (endTurnGuarded) and does nothing.
const STRANGER_TURN_DELAY_MS = 25 * 1000;
const STRANGER_TURN_BACKUP_MS = 2 * 60 * 1000;
const SCENE_BREAK_MARKER = '[[break]]';

/**
 * Reads config keys and logs any that are missing as an error. getConfigValue hands back the key
 * name itself for a missing key, so the text still posts (as the key) rather than failing silently.
 */
async function loadConfig(connection, keys, guildId, where, guildName) {
  const cfg = await getConfigValue(connection, keys, guildId);
  const missing = keys.filter((k) => cfg[k] === k);
  if (missing.length) log(`${where} failed: config not found: ${missing.join(', ')}`, { show: true, guildName });
  return cfg;
}

/** The purple embed every stranger action uses (cfgStarterStoryLeavesColor, '#RRGGBB'). */
export function starterActionEmbed(text, color, guildName) {
  const embed = new EmbedBuilder().setDescription(text);
  if (/^#[0-9a-f]{6}$/i.test(color ?? '')) {
    embed.setColor(color);
  } else {
    log(`starterActionEmbed: cfgStarterStoryLeavesColor missing or unparseable (got ${JSON.stringify(color)}), embed sent with no border colour`, { show: true, guildName });
  }
  return embed;
}

/** The sign-up sheet the stranger pins to the wall: its turn, the admin's turn, and itself as Next Writer. */
export function buildSignUpSheet(cfg, { strangerName, adminName, strangerTurn, adminTurn }) {
  return replaceTemplateVariables(cfg.txtStarterStorySignUpSheet, {
    stranger_turn: String(strangerTurn), admin_turn: String(adminTurn),
    stranger_name: strangerName, admin_name: adminName, next_writer_label: cfg.lblStatusNextWriter,
  });
}

export function threadUrl(guildId, threadId) {
  return `https://discord.com/channels/${guildId}/${threadId}`;
}

/** The "Your turn thread just opened" line, linked to the admin's new turn thread. */
function turnThreadLink(cfg, guildId, threadId) {
  return replaceTemplateVariables(cfg.txtStarterStoryTurnThreadLink, { turn_thread_url: threadUrl(guildId, threadId) });
}

async function readStory(connection, storyId) {
  const [[story]] = await connection.execute(
    `SELECT story_id, guild_id, title, rating, story_thread_id, restricted_thread_id, show_authors, scene_break_divider
     FROM story WHERE story_id = ?`,
    [storyId]
  );
  return story ?? null;
}

async function fetchStoryThread(guild, story) {
  const threadId = getActiveThreadId(story);
  return threadId ? guild.channels.fetch(threadId).catch(() => null) : null;
}

/**
 * NextTurn's hand-off for a turn meant for the stranger. Returns what NextTurn returns
 * ({ success, turnId, threadId, announce }) and honours deferAnnouncement the same way.
 */
export async function playStrangerTurn(connection, interaction, writer, { deferAnnouncement = false } = {}) {
  const guild = interaction.guild;
  const guildName = guild?.name;
  const storyId = writer.story_id;
  try {
    const tutorial = await readStarterTutorial(connection, storyId);
    if (!tutorial) throw new Error(`stranger is not an active writer in story ${storyId}`);
    const strangerEntries = await countConfirmedEntries(connection, tutorial.strangerWriterId);
    const adminEntries = await countConfirmedEntries(connection, tutorial.adminWriterId);
    const stage = strangerStage(strangerEntries, adminEntries);
    log(`playStrangerTurn: story ${storyId} stage=${stage} (stranger entries ${strangerEntries}, admin ${tutorial.adminName} entries ${adminEntries})`, { show: false, guildName });

    if (stage === 'pass') {
      // No stranger turn: the pen goes straight back to the admin, with the stranger pinned as
      // Next Writer so it still comes back once they write.
      await connection.execute(`UPDATE story SET next_writer_id = ? WHERE story_id = ?`, [tutorial.strangerWriterId, storyId]);
      const adminResult = await NextTurn(connection, interaction, tutorial.adminWriterId, { deferAnnouncement: true });
      if (!adminResult.success) return adminResult;
      const announce = async (conn) => {
        await postPassNudge(conn, guild, storyId, tutorial, adminResult.threadId);
        await adminResult.announce(conn);
      };
      log(`Starter story ${storyId}: ${tutorial.adminName} (${tutorial.adminUserId}) passed before writing, the stranger handed the pen back`, { show: true, guildName });
      if (!deferAnnouncement) announce(connection);
      return { ...adminResult, announce: deferAnnouncement ? announce : null };
    }

    if (stage === 'done') {
      // Should not happen (the stranger leaves after Turn 5), but never leave it holding the pen
      await markStrangerLeft(connection, storyId, tutorial);
      const nextWriterId = await PickNextWriter(connection, storyId);
      if (!nextWriterId) return { success: false, error: 'No eligible next writer' };
      return NextTurn(connection, interaction, nextWriterId, { deferAnnouncement });
    }

    // Turn 3 or Turn 5: a real turn for the stranger, with no thread and no timer jobs
    const [turnResult] = await connection.execute(
      `INSERT INTO turn (story_writer_id, started_at, turn_ends_at, turn_status) VALUES (?, NOW(), NULL, ?)`,
      [tutorial.strangerWriterId, TURN_STATUS.ACTIVE]
    );
    const turnId = turnResult.insertId;
    await connection.execute(`UPDATE story SET next_writer_id = NULL WHERE story_id = ?`, [storyId]);
    const turnNumber = await getTurnNumber(connection, storyId);
    log(`Turn started: starter story ${writer.title} (${storyId}), turn ${turnNumber} (id ${turnId}), the stranger, waiting on Continue from ${tutorial.adminName} (${tutorial.adminUserId})`, { show: true, guildName });

    // Turn 5's feed link gets its own wording, so the two in the feed channel don't read the same
    const isLast = strangerEntries >= 2;
    const announce = (conn) => announceStrangerTurn(conn, guild, storyId, turnId, turnNumber, tutorial, isLast)
      .catch((err) => log(`playStrangerTurn: announcement failed for story ${storyId} turn ${turnId}: ${err?.stack ?? err}`, { show: true, guildName }));
    if (!deferAnnouncement) announce(connection);
    return { success: true, turnId, threadId: null, announce: deferAnnouncement ? announce : null };
  } catch (error) {
    log(`playStrangerTurn failed for story ${storyId}: ${error?.stack ?? error}`, { show: true, guildName });
    return { success: false, error: 'Failed to create turn' };
  }
}

/**
 * The tutorial's start, on the starter story's first join: the stranger stays, pins up its
 * sign-up sheet with the joiner's name (their turn 2), and the tips link their new turn thread.
 * Called by handleJoinConfirm after the join line and the turn line.
 */
export async function postStrangerStays(connection, guild, storyId, { strangerName, adminName, turnThreadId }) {
  const cfg = await loadConfig(connection, [
    'txtStarterStoryStays', 'txtStarterStoryStaysTips', 'txtStarterStorySignUpSheet', 'lblStatusNextWriter', 'cfgStarterStoryLeavesColor',
  ], guild.id, 'postStrangerStays', guild.name);
  const story = await readStory(connection, storyId);
  const thread = story && await fetchStoryThread(guild, story);
  if (!thread) {
    log(`postStrangerStays failed for story ${storyId}: story thread not found`, { show: true, guildName: guild.name });
    return;
  }
  const sheet = buildSignUpSheet(cfg, { strangerName, adminName, strangerTurn: 1, adminTurn: 2 });
  await thread.send({ embeds: [starterActionEmbed(replaceTemplateVariables(cfg.txtStarterStoryStays, { sign_up_sheet: sheet }), cfg.cfgStarterStoryLeavesColor, guild.name)] });
  if (turnThreadId) {
    await thread.send(replaceTemplateVariables(cfg.txtStarterStoryStaysTips, { turn_thread_url: threadUrl(guild.id, turnThreadId) }));
  } else {
    log(`postStrangerStays failed for starter story ${storyId}: no turn thread for ${adminName}'s turn, tips not posted`, { show: true, guildName: guild.name });
  }
  log(`postStrangerStays: starter story ${storyId}, sign-up sheet and tips posted for ${adminName}`, { show: false, guildName: guild.name });
}

/**
 * The stranger's nudge after a pass: the long one the first time, the short one after that.
 * Posted in the feed channel, not the story thread, because that is where the admin lands after
 * Pass deletes their turn thread (LeeAnn, 2026-12-16).
 */
async function postPassNudge(connection, guild, storyId, tutorial, turnThreadId) {
  const cfg = await loadConfig(connection, ['txtStarterStoryPassFirst', 'txtStarterStoryPassAgain', 'txtStarterStoryTurnThreadLink', 'cfgStarterStoryLeavesColor'], guild.id, 'postPassNudge', guild.name);
  const passes = await countEndedTurns(connection, tutorial.adminWriterId);
  const story = await readStory(connection, storyId);
  const feedChannelId = story && await resolveFeedChannelId(connection, guild.id, story.rating);
  const feedChannel = feedChannelId ? await guild.channels.fetch(feedChannelId).catch(() => null) : null;
  if (!feedChannel) {
    log(`postPassNudge failed for story ${storyId}: feed channel ${feedChannelId} not found`, { show: true, guildName: guild.name });
    return;
  }
  const text = passes <= 1 ? cfg.txtStarterStoryPassFirst : cfg.txtStarterStoryPassAgain;
  await feedChannel.send({ embeds: [starterActionEmbed(text, cfg.cfgStarterStoryLeavesColor, guild.name)] });
  // Always link the turn thread when sending the admin back to it (LeeAnn, 2026-12-16)
  if (turnThreadId) {
    await feedChannel.send(turnThreadLink(cfg, guild.id, turnThreadId));
  } else {
    log(`postPassNudge failed for story ${storyId}: no turn thread id for ${tutorial.adminName}'s new turn, link not posted`, { show: true, guildName: guild.name });
  }
  log(`postPassNudge: story ${storyId}, pass ${passes} by ${tutorial.adminName}, nudge posted in feed channel ${feedChannelId}`, { show: false, guildName: guild.name });
}

/**
 * The stranger's turn start: status post, the turn line, a link in the feed channel (where the
 * admin just was, in their turn thread) back to the story thread, and the Continue button there.
 */
async function announceStrangerTurn(connection, guild, storyId, turnId, turnNumber, tutorial, isLast) {
  const cfg = await loadConfig(connection, [
    'txtStoryThreadTurnStartSlow', 'txtStarterStoryFeedLink', 'txtStarterStoryFeedLinkLast', 'txtStarterStoryContinue',
    'btnStarterStoryContinue', 'cfgStarterStoryLeavesColor',
  ], guild.id, 'announceStrangerTurn', guild.name);
  await updateStoryStatusMessage(connection, guild, storyId);
  await postStoryThreadActivity(connection, guild, storyId,
    replaceTemplateVariables(cfg.txtStoryThreadTurnStartSlow, { turn_number: String(turnNumber), writer_name: tutorial.strangerName }));

  const story = await readStory(connection, storyId);
  const thread = story && await fetchStoryThread(guild, story);
  if (!thread) {
    log(`announceStrangerTurn failed for story ${storyId}: story thread not found`, { show: true, guildName: guild.name });
    return;
  }

  const feedChannelId = await resolveFeedChannelId(connection, guild.id, story.rating);
  const feedChannel = feedChannelId ? await guild.channels.fetch(feedChannelId).catch(() => null) : null;
  if (feedChannel) {
    const text = replaceTemplateVariables(isLast ? cfg.txtStarterStoryFeedLinkLast : cfg.txtStarterStoryFeedLink, { story_title: story.title, story_thread_url: threadUrl(guild.id, thread.id) });
    await feedChannel.send({ embeds: [starterActionEmbed(text, cfg.cfgStarterStoryLeavesColor, guild.name)] });
  } else {
    log(`announceStrangerTurn failed for story ${storyId}: feed channel ${feedChannelId} not found, no link back posted`, { show: true, guildName: guild.name });
  }

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${CONTINUE_BUTTON_PREFIX}${storyId}`).setLabel(cfg.btnStarterStoryContinue).setStyle(ButtonStyle.Primary)
  );
  await thread.send({ embeds: [starterActionEmbed(cfg.txtStarterStoryContinue, cfg.cfgStarterStoryLeavesColor, guild.name)], components: [row] });
  log(`announceStrangerTurn: story ${storyId} turn ${turnId}, feed link and Continue posted for ${tutorial.adminName}`, { show: false, guildName: guild.name });
}

async function findStrangerActiveTurn(connection, tutorial) {
  const [[turn]] = await connection.execute(
    `SELECT turn_id FROM turn WHERE story_writer_id = ? AND turn_status = ? ORDER BY turn_id DESC LIMIT 1`,
    [tutorial.strangerWriterId, TURN_STATUS.ACTIVE]
  );
  return turn?.turn_id ?? null;
}

/** The Continue button, disabled once pressed so it can't be pressed twice. */
function disabledContinueRow(interaction) {
  const label = interaction.component?.label ?? interaction.message?.components?.[0]?.components?.[0]?.label;
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(interaction.customId).setLabel(label).setStyle(ButtonStyle.Primary).setDisabled(true)
  );
}

/** Continue (story_starter_continue_<storyId>). Only the admin who ran setup can press it. */
export async function handleStarterContinue(connection, interaction) {
  const guild = interaction.guild;
  const guildName = guild?.name;
  const storyId = parseInt(interaction.customId.slice(CONTINUE_BUTTON_PREFIX.length), 10);
  log(`handleStarterContinue: entry story ${storyId} user ${interaction.user.username} (${interaction.user.id})`, { show: false, guildName });
  try {
    const tutorial = await getStarterTutorial(connection, storyId);
    const turnId = tutorial && await findStrangerActiveTurn(connection, tutorial);
    if (!tutorial || !turnId) {
      log(`handleStarterContinue: story ${storyId} has no stranger turn waiting, button disabled`, { show: false, guildName });
      await interaction.update({ components: [disabledContinueRow(interaction)] });
      return;
    }

    if (interaction.user.id !== tutorial.adminUserId) {
      const template = await getConfigValue(connection, 'txtStarterStoryContinueNotYours', guild.id);
      log(`handleStarterContinue: ${interaction.user.username} (${interaction.user.id}) pressed Continue on starter story ${storyId}, but the tutorial belongs to ${tutorial.adminName} (${tutorial.adminUserId})`, { show: true, guildName });
      await interaction.reply({ content: replaceTemplateVariables(template, { admin_name: tutorial.adminName }), flags: MessageFlags.Ephemeral });
      return;
    }

    await interaction.update({ components: [disabledContinueRow(interaction)] });
    // As in finishStrangerTurn: the stranger's own entry count says which turn is waiting
    const stage = (await countConfirmedEntries(connection, tutorial.strangerWriterId)) <= 1 ? 'turn3' : 'turn5';
    log(`Starter story ${storyId}: ${tutorial.adminName} (${tutorial.adminUserId}) pressed Continue, stage ${stage}`, { show: true, guildName });

    if (stage === 'turn3') {
      await playSleightOfHand(connection, interaction, storyId, turnId, tutorial);
    } else {
      await finishStrangerTurn(connection, { guild, client: interaction.client }, storyId, turnId);
    }
  } catch (error) {
    log(`handleStarterContinue failed for story ${storyId} user ${interaction.user.username} (${interaction.user.id}): ${error?.stack ?? error}`, { show: true, guildName });
  }
}

/**
 * Turn 3's sleight of hand: the stranger edits a Scene Break Divider onto the end of the admin's
 * latest entry (saved in its History like any edit, by the stranger), then a job finishes the
 * stranger's turn a moment later. The posted entry in the thread is not changed, which is why the
 * tip points to /story read.
 */
async function playSleightOfHand(connection, interaction, storyId, turnId, tutorial) {
  const guild = interaction.guild;
  const [[pending]] = await connection.execute(
    `SELECT job_id FROM job WHERE job_type = ? AND turn_id = ? AND job_status IN (?, ?) LIMIT 1`,
    [STRANGER_TURN_JOB, turnId, JOB_STATUS.PENDING, JOB_STATUS.IN_PROGRESS]
  );
  if (pending) {
    log(`playSleightOfHand: story ${storyId} turn ${turnId} already has job ${pending.job_id} waiting, nothing to do`, { show: false, guildName: guild.name });
    return;
  }

  const [[entry]] = await connection.execute(
    `SELECT se.story_entry_id, se.content FROM story_entry se JOIN turn t ON se.turn_id = t.turn_id
     WHERE t.story_writer_id = ? AND se.entry_status = ? ORDER BY se.entry_order DESC LIMIT 1`,
    [tutorial.adminWriterId, ENTRY_STATUS.CONFIRMED]
  );
  if (entry && !entry.content.trimEnd().toLowerCase().endsWith(SCENE_BREAK_MARKER)) {
    await updateEntryContent(connection, entry.story_entry_id, `${entry.content.trimEnd()}\n\n${SCENE_BREAK_MARKER}`, {
      editor: { id: guild.client.user.id, name: tutorial.strangerName }, previousContent: entry.content, guildName: guild.name,
    });
    log(`Starter story ${storyId}: the stranger added a Scene Break Divider to ${tutorial.adminName}'s entry ${entry.story_entry_id}`, { show: true, guildName: guild.name });
  } else if (!entry) {
    log(`playSleightOfHand failed for story ${storyId}: no confirmed entry by ${tutorial.adminName} to edit`, { show: true, guildName: guild.name });
  }

  await connection.execute(
    `INSERT INTO job (job_type, payload, run_at, job_status, turn_id) VALUES (?, ?, ?, ?, ?)`,
    [STRANGER_TURN_JOB, JSON.stringify({ storyId, guildId: guild.id, turnId }), new Date(Date.now() + STRANGER_TURN_BACKUP_MS), JOB_STATUS.PENDING, turnId]
  );
  const ctx = { guild, client: interaction.client };
  setTimeout(() => {
    finishStrangerTurn(connection, ctx, storyId, turnId)
      .catch((err) => log(`playSleightOfHand: timed finish failed for story ${storyId} turn ${turnId}, the backup job will retry: ${err?.stack ?? err}`, { show: true, guildName: guild.name }));
  }, STRANGER_TURN_DELAY_MS);

  const cfg = await loadConfig(connection, ['txtStarterStorySleight', 'txtStarterStorySleightTips', 'cfgStarterStoryLeavesColor'], guild.id, 'playSleightOfHand', guild.name);
  await interaction.channel.send({ embeds: [starterActionEmbed(cfg.txtStarterStorySleight, cfg.cfgStarterStoryLeavesColor, guild.name)] });
  await interaction.channel.send(cfg.txtStarterStorySleightTips);
}

/** The job runner's starterStrangerTurn job: Turn 3's entry, after the sleight of hand. */
export async function handleStrangerTurnJob(connection, client, { storyId, guildId, turnId }) {
  const ctx = await buildSyntheticContext(client, guildId);
  await finishStrangerTurn(connection, ctx, storyId, turnId);
}

async function markStrangerLeft(connection, storyId, tutorial) {
  await connection.execute(
    `UPDATE story_writer SET sw_status = ?, left_at = NOW() WHERE story_writer_id = ?`,
    [WRITER_STATUS.LEFT, tutorial.strangerWriterId]
  );
  await connection.execute(`UPDATE story SET next_writer_id = NULL WHERE story_id = ?`, [storyId]);
}

/**
 * Ends the stranger's turn with its entry (Turn 3 or Turn 5) and hands the pen on.
 * Turn 3: the admin gets Turn 4 and the stranger pins itself as Next Writer again (the pen grab).
 * Turn 5: the stranger leaves the story and the next writer is picked the normal way.
 * ctx is an interaction or a synthetic { guild, client } context.
 */
export async function finishStrangerTurn(connection, ctx, storyId, turnId) {
  const guild = ctx.guild;
  const guildName = guild?.name;
  const txn = await connection.getConnection();
  await txn.beginTransaction();
  let tutorial, stage, entryText, strangerTurnNumber, nextTurnResult;
  try {
    tutorial = await readStarterTutorial(txn, storyId);
    if (!tutorial || !(await endTurnGuarded(txn, turnId))) {
      await txn.rollback();
      log(`finishStrangerTurn: story ${storyId} turn ${turnId} already ended or the stranger has left, nothing to do`, { show: false, guildName });
      return;
    }
    // Counted from the stranger's entries alone, so a deleted admin entry can't change which
    // turn this is: one entry (the opening) means Turn 3, more means Turn 5
    stage = (await countConfirmedEntries(txn, tutorial.strangerWriterId)) <= 1 ? 'turn3' : 'turn5';
    const textKey = stage === 'turn3' ? 'txtStarterStoryTurn3' : 'txtStarterStoryTurn5';
    entryText = await getConfigValue(txn, textKey, guild.id);
    if (entryText === textKey) throw new Error(`config not found: ${textKey}`);

    // getTurnNumber can come back as a string from the driver, and "3" + 1 is "31"
    strangerTurnNumber = Number(await getTurnNumber(txn, storyId));
    const entryOrder = await nextEntryOrder(txn, storyId);
    await insertEntry(txn, { turnId, content: entryText, status: ENTRY_STATUS.CONFIRMED, entryOrder, guildName });

    // Turn 5 is the stranger's last: it leaves before the next writer is picked, so the normal
    // pick (not the tutorial's) hands the pen on
    if (stage === 'turn5') await markStrangerLeft(txn, storyId, tutorial);
    const nextWriterId = await PickNextWriter(txn, storyId);
    nextTurnResult = nextWriterId
      ? await NextTurn(txn, ctx, nextWriterId, { deferAnnouncement: true })
      : { success: false, error: 'No eligible next writer' };
    await txn.commit();
    log(`Starter story ${storyId}: the stranger finished turn ${strangerTurnNumber} (id ${turnId}, ${stage})${stage === 'turn5' ? ' and left the story' : ''}, next writer ${nextWriterId}`, { show: true, guildName });
  } catch (error) {
    await txn.rollback();
    log(`finishStrangerTurn failed for story ${storyId} turn ${turnId}: ${error?.stack ?? error}`, { show: true, guildName });
    throw error;
  } finally {
    txn.release();
  }

  if (!nextTurnResult?.success) {
    log(`finishStrangerTurn: NextTurn failed for starter story ${storyId} after the stranger's turn ${turnId}, story has no active turn: ${nextTurnResult?.error}`, { show: true, guildName, hub: true });
  }

  const story = await readStory(connection, storyId);
  const thread = story && await fetchStoryThread(guild, story);
  if (!thread) {
    log(`finishStrangerTurn failed for story ${storyId}: story thread not found, entry not posted`, { show: true, guildName });
    return;
  }
  if (thread.archived) await thread.setArchived(false).catch(() => {});
  await postEntryToThread(connection, thread, {
    content: entryText, storyId, turnNumber: strangerTurnNumber, writerName: tutorial.strangerName,
    showAuthors: !!story.show_authors, sceneBreakDivider: story.scene_break_divider, guildId: guild.id,
  });
  if (nextTurnResult?.announce) await nextTurnResult.announce(connection);

  if (stage === 'turn3') {
    const cfg = await loadConfig(connection, [
      'txtStarterStoryPenGrab', 'txtStarterStoryPenGrabTips', 'txtStarterStoryTurnThreadLink', 'txtStarterStorySignUpSheet', 'lblStatusNextWriter',
      'cfgStarterStoryLeavesColor', 'cfgHubInviteUrl',
    ], guild.id, 'finishStrangerTurn', guildName);
    const sheet = buildSignUpSheet(cfg, {
      strangerName: tutorial.strangerName, adminName: tutorial.adminName,
      strangerTurn: strangerTurnNumber, adminTurn: strangerTurnNumber + 1,
    });
    await thread.send({ embeds: [starterActionEmbed(replaceTemplateVariables(cfg.txtStarterStoryPenGrab, { sign_up_sheet: sheet }), cfg.cfgStarterStoryLeavesColor, guildName)] });
    // The tips open with a link to the admin's new Turn 4 thread (LeeAnn, 2026-12-16)
    const tips = replaceTemplateVariables(cfg.txtStarterStoryPenGrabTips, { hubInviteUrl: cfg.cfgHubInviteUrl });
    const turnThreadId = nextTurnResult?.threadId;
    if (!turnThreadId) log(`finishStrangerTurn failed for story ${storyId}: no turn thread id for ${tutorial.adminName}'s Turn 4, link not posted`, { show: true, guildName });
    await thread.send(turnThreadId ? `${turnThreadLink(cfg, guild.id, turnThreadId)}\n\n${tips}` : tips);
  } else {
    await postStrangerExit(connection, guild, thread);
  }
}

/**
 * The stranger's goodbye: the exit embed, then the help line as plain text. Once posted at the
 * starter story's creation, now after its Turn 5 entry.
 */
export async function postStrangerExit(connection, guild, thread) {
  const cfg = await loadConfig(connection, ['txtStarterStoryStrangerLeaves', 'txtStarterStoryHelpLine', 'cfgStarterStoryLeavesColor'], guild.id, 'postStrangerExit', guild.name);
  await thread.send({ embeds: [starterActionEmbed(cfg.txtStarterStoryStrangerLeaves, cfg.cfgStarterStoryLeavesColor, guild.name)] });
  await thread.send(cfg.txtStarterStoryHelpLine);
  log(`postStrangerExit: the stranger left, goodbye posted in thread ${thread.id}`, { show: false, guildName: guild.name });
}
