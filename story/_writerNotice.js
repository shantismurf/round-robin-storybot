import { log } from '../utilities.js';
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
