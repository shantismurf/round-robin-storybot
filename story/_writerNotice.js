import { log, getConfigValue, replaceTemplateVariables, discordTimestamp } from '../utilities.js';
import { resolveFeedChannelId } from './_metadata.js';

/**
 * Send a turn notice to the current writer the way they asked to hear about turns:
 * a feed mention when notification_prefs is 'mention', otherwise a DM that falls back
 * to a feed mention when the DM can't be delivered (DMs closed, bot blocked).
 *
 * Shared by Resume (txtTurnResumed) and admin Extend (txtTurnExtended) so the two can't
 * drift apart. Throws only if the feed fallback itself fails, so callers wrap it.
 *
 * @param {object} writer - { discord_user_id, notification_prefs, rating }
 * @param {string} text - the finished message, tokens already substituted
 */
export async function notifyTurnWriter(connection, guild, client, guildId, writer, text) {
  const sendMention = async () => {
    const feedChannelId = await resolveFeedChannelId(connection, guildId, writer.rating ?? 'NR');
    const channel = await guild.channels.fetch(feedChannelId);
    await channel.send(`<@${writer.discord_user_id}> ${text}`);
  };

  if (writer.notification_prefs === 'mention') {
    log(`notifyTurnWriter: mention in feed for user ${writer.discord_user_id}`, { show: false, guildName: guild?.name });
    return sendMention();
  }

  try {
    const user = await client.users.fetch(writer.discord_user_id);
    await user.send(text);
    log(`notifyTurnWriter: DM sent to user ${writer.discord_user_id}`, { show: false, guildName: guild?.name });
  } catch (dmError) {
    log(`notifyTurnWriter: DM failed for user ${writer.discord_user_id}, falling back to mention: ${dmError?.message ?? dmError}`, { show: true, guildName: guild?.name });
    await sendMention();
  }
}

/**
 * Tell a writer their turn was closed by someone else: an admin Skip, Reassign, writer pause or
 * removal, or the story being closed. When their turn thread was kept 24 hours for a draft,
 * a second line links it and gives the delete time. Never throws: the action has already landed.
 *
 * @param {Date|null} threadDeleteAt - endTurnThread's return value
 * @param {object} opts - actorId: who did it. No notice when it was the writer themselves.
 */
export async function notifyTurnClosed(connection, guild, client, storyId, discordUserId, threadId, threadDeleteAt, { actorId = null } = {}) {
  // Someone closing their own turn (a creator closing the story mid-turn) needs no notice.
  if (actorId && String(actorId) === String(discordUserId)) return;
  try {
    const [rows] = await connection.execute(
      `SELECT sw.notification_prefs, s.title, s.rating, s.guild_id
       FROM story_writer sw
       JOIN story s ON s.story_id = sw.story_id
       WHERE sw.story_id = ? AND sw.discord_user_id = ?
       ORDER BY sw.story_writer_id DESC LIMIT 1`,
      [storyId, discordUserId]
    );
    if (!rows[0]) {
      log(`notifyTurnClosed: no writer row for user ${discordUserId} on story ${storyId}, notice not sent`, { show: true, guildName: guild?.name });
      return;
    }
    const writer = rows[0];
    const guildId = guild.id;
    const cfg = await getConfigValue(connection, ['txtTurnClosed', 'txtTurnClosedUnsavedContent'], guildId);
    // Two keys rather than one {?...?} block: the optional-block check treats any [..] left in
    // the text as a missing token, and the markdown link's [Click here] would always trip it.
    let text = replaceTemplateVariables(cfg.txtTurnClosed, { story_title: writer.title });
    if (threadDeleteAt && threadId) {
      text += ' ' + replaceTemplateVariables(cfg.txtTurnClosedUnsavedContent, {
        turn_thread_link: `https://discord.com/channels/${guildId}/${threadId}`,
        delete_time: discordTimestamp(new Date(threadDeleteAt).getTime(), 'R'),
      });
    }
    await notifyTurnWriter(connection, guild, client, guildId, { discord_user_id: discordUserId, notification_prefs: writer.notification_prefs, rating: writer.rating }, text);
    log(`Writer told their turn was closed: user ${discordUserId}, story ${writer.title} (${storyId})${threadDeleteAt ? `, thread ${threadId} kept until ${new Date(threadDeleteAt).toISOString()}` : ''}`, { show: true, guildName: guild?.name });
  } catch (err) {
    log(`notifyTurnClosed failed for user ${discordUserId}, story ${storyId}: ${err?.stack ?? err}`, { show: true, guildName: guild?.name });
  }
}
