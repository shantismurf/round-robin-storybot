import { Collection } from 'discord.js';
import { log } from '../utilities.js';

// Discord returns at most 100 messages per request.
const PAGE_SIZE = 100;

/** Yields a thread's messages in batches, newest batch first, until the whole thread is read. */
async function* messagePages(thread) {
  let before;
  while (true) {
    const page = await thread.messages.fetch({ limit: PAGE_SIZE, ...(before && { before }) });
    if (page.size > 0) yield page;
    if (page.size < PAGE_SIZE) return;
    before = page.lastKey();
  }
}

/**
 * Every message a writer posted in a thread, oldest first, as a Collection keyed by message ID.
 * A failed request throws, so a partial read is never mistaken for the whole entry.
 */
export async function fetchWriterMessages(thread, writerId) {
  const found = new Collection();
  let pages = 0;
  let total = 0;
  for await (const page of messagePages(thread)) {
    pages++;
    total += page.size;
    for (const [id, msg] of page) {
      if (msg.author.id === String(writerId)) found.set(id, msg);
    }
  }
  log(`fetchWriterMessages: thread ${thread.id} writer ${writerId}: ${found.size} of ${total} message(s), ${pages} batch(es)`, { show: false, guildName: thread.guild?.name });
  return found.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
}

/**
 * Whether a writer has posted anything in a thread. Stops reading at the first match.
 * Bot posts never count: the starter story's stranger writes under the bot's own user ID, so the
 * welcome post would otherwise pass for its draft.
 */
export async function hasWriterMessages(thread, writerId) {
  let pages = 0;
  for await (const page of messagePages(thread)) {
    pages++;
    if (page.some(msg => !msg.author.bot && msg.author.id === String(writerId))) {
      log(`hasWriterMessages: thread ${thread.id} writer ${writerId}: found in batch ${pages}`, { show: false, guildName: thread.guild?.name });
      return true;
    }
  }
  log(`hasWriterMessages: thread ${thread.id} writer ${writerId}: none in ${pages} batch(es)`, { show: false, guildName: thread.guild?.name });
  return false;
}
