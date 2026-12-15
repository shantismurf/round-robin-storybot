/**
 * The one welcome message the bot posts when it is added to a server, so an install isn't
 * silent (LeeAnn, 2026-12-15). Text is config (txtWelcomeOnInstall, config_onboarding.sql).
 *
 * Where it goes, first that works:
 *   1. the server's System Messages Channel (where Discord posts its own join welcomes),
 *   2. the first text channel in the server's channel list the bot can post in,
 *   3. a DM to the server owner, as the Day 1 reminder does.
 * Skipped for a server that is already set up (a reinstall), since it tells them to run setup.
 */
import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { getConfigValue, log, isGuildConfigured } from '../utilities.js';

const POST_PERMS = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];

function canPost(channel, me) {
  return !!me && !!channel?.permissionsFor(me)?.has(POST_PERMS);
}

/**
 * Picks the channel for the welcome, or null for "DM the owner". Returns { channel, via }.
 * Channel-list order: category position first, then the channel's own position.
 */
export function pickWelcomeChannel(guild) {
  const me = guild.members?.me;
  if (canPost(guild.systemChannel, me)) return { channel: guild.systemChannel, via: 'system channel' };
  const textChannels = [...guild.channels.cache.values()]
    .filter((c) => c.type === ChannelType.GuildText && canPost(c, me))
    .sort((a, b) => ((a.parent?.rawPosition ?? -1) - (b.parent?.rawPosition ?? -1)) || (a.rawPosition - b.rawPosition));
  if (textChannels.length) return { channel: textChannels[0], via: 'first postable text channel' };
  return { channel: null, via: 'owner DM' };
}

/** Called from index.js on GuildCreate. Never throws. */
export async function postInstallWelcome(connection, guild) {
  try {
    if (await isGuildConfigured(connection, guild.id)) {
      log(`postInstallWelcome: guild ${guild.name} (${guild.id}) is already set up (reinstall), no welcome posted`, { show: true });
      return;
    }
    const text = await getConfigValue(connection, 'txtWelcomeOnInstall');
    if (text === 'txtWelcomeOnInstall') {
      log(`postInstallWelcome failed for guild ${guild.name} (${guild.id}): config not found: txtWelcomeOnInstall`, { show: true });
      return;
    }
    const { channel, via } = pickWelcomeChannel(guild);
    if (channel) {
      await channel.send(text);
      log(`postInstallWelcome: welcome posted in guild ${guild.name} (${guild.id}) channel #${channel.name} (${channel.id}) via ${via}`, { show: true, hub: true });
      return;
    }
    const owner = await guild.fetchOwner({ force: true });
    await owner.send(text);
    log(`postInstallWelcome: no channel the bot can post in for guild ${guild.name} (${guild.id}), welcome DMed to owner ${owner.user.tag}`, { show: true, hub: true });
  } catch (error) {
    log(`postInstallWelcome failed for guild ${guild?.name} (${guild?.id}): ${error?.stack ?? error}`, { show: true });
  }
}
