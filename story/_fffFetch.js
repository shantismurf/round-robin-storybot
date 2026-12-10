/**
 * story/_fffFetch.js — the weekly Flash Fiction Friday fetch and its Hub approval buttons.
 *
 * Once a week job-runner.js calls runFffPromptFetch. It pages back through FFF's newest posts on
 * the Tumblr API (20 a page) until it reaches a prompt already in prompt_library, at most
 * FFF_MAX_PAGES pages, finds the prompt posts with the same rules as LeeAnn's fetch-fff-clean.mjs (ported
 * here, not rewritten, so the bot reads posts exactly the way fff.json was built), and adds any
 * prompt number not already in prompt_library as a HIDDEN row. Each new prompt is then posted to
 * Hub #logs, shown the way /prompt would show it, with Approve and Reject buttons. Only the Hub
 * server's owner can click them. Approve unhides the prompt, Reject leaves it hidden, and either
 * way the post is edited to say who decided and when.
 *
 * The API key is tumblrApiKey in config.json (a Coolify File Mount). With no key the job logs
 * once and does nothing.
 */

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags } from 'discord.js';
import { getConfigValue, log, loadConfig, replaceTemplateVariables } from '../utilities.js';
import { buildPromptEmbed, PROMPT_CONFIG_KEYS } from './_prompt.js';
import { kindFromWordCount } from '../sync-prompts.js';
import { JOB_STATUS } from '../constants.js';

export const FFF_BLOG = 'flashfictionfridayofficial';
export const FFF_DEFAULT_AUTHOR = 'The FFF Collective';
export const FFF_FETCH_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
// The first fetch after a fresh install runs soon, so a deploy shows within minutes whether it works.
const FFF_FIRST_RUN_DELAY_MS = 10 * 60 * 1000;
// FFF reblogs many writers' entries a week, and reblogs are skipped, so one page of 20 often holds
// no prompt post at all. Paging stops at the first prompt already in the table. Five pages is
// five API calls a week at most.
export const FFF_MAX_PAGES = 5;
const FFF_PAGE_SIZE = 20;

// ---------------------------------------------------------------------------
// Parsing, ported from fetch-fff-clean.mjs
// ---------------------------------------------------------------------------

const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const IGNORE_TAGS = new Set([
  'fff', 'flashfictionfriday', 'flash fiction friday', 'flash fic friday', 'flash fiction',
  'writeblr', 'writblr', 'writebler event', 'writeblr event', 'writeblr community',
  'writing', 'writing prompt', 'writing prompts', 'writing community', 'writing event', 'writing help',
  'writer', 'writers', 'writers on tumblr', 'flash fic', 'get ready to write', 'prompt', 'prompts',
  'steal the banner', 'creative writing', 'fiction', 'short story', 'drabble', 'event',
].map(norm));
const PROMPT_HEADER = /new prompt!|week's prompt!|week’s prompt!|FFF is/i;

/**
 * An FFF prompt number as text, kept exactly as FFF wrote it ("384", "50(1)", "100.3"). The table
 * stores it as text so the specials keep their own label.
 */
const FFF_NUMBER = String.raw`\d+(?:\.\d+|\(\d+\))?`;

/** The whole-number part of an FFF number ("50(1)" -> 50, "100.3" -> 100), for ordering and paging. */
export function fffNumberValue(number) {
  return parseInt(String(number ?? ''), 10) || 0;
}

/** Orders FFF numbers: 50, 50(1), 50(2), 51 and 100.1 ... 100.5, 101. */
export function compareFffNumbers(a, b) {
  const sub = n => Number((String(n).match(/[.(](\d+)/) || [])[1] || 0);
  return fffNumberValue(a) - fffNumberValue(b) || sub(a) - sub(b);
}

/** Capitalizes the first letter after a space only, so "you're" stays "You're", not "You'Re". */
export const titleCase = s => s.replace(/(^|\s)(\w)/g, (m, sp, c) => sp + c.toUpperCase());

/** Strips stray brackets and quotes a banner's alt text can leave on a title ("Golden Decay]"). */
export function cleanTitle(title) {
  return String(title ?? '').replace(/^[\s"“\[]+|[\s"”\]]+$/g, '').replace(/\s{2,}/g, ' ');
}

/**
 * Reads one Tumblr post (npf=true, reblog_info=true). Returns { number, title, description, url }
 * for a prompt post, or null for a reblog or anything that isn't a prompt post.
 */
export function parsePromptPost(post) {
  if (!post) return null;
  if (post.reblogged_from_name || post.parent_post_url || (post.trail && post.trail.length)) return null;
  const tags = (post.tags || []).map(t => t.trim());

  const textBlocks = [];
  for (const b of post.content || []) {
    if (b.text) textBlocks.push(b.text.trim());
    if (b.alt_text && b.alt_text.trim().toLowerCase() !== 'image') textBlocks.push(b.alt_text.trim());
  }
  const legacyText = (post.body || post.caption || '')
    .replace(/alt="([^"]*)"/gi, (_, alt) => (alt.toLowerCase() === 'image' ? '' : ` ${alt} `))
    .replace(/<[^>]*>/g, ' ');
  const combined = `${textBlocks.join('\n')}\n${legacyText}`;

  // Writers tag their own stories "fff 123" too, so the number tag alone isn't enough: a prompt
  // post announces itself or carries the "writing prompt" tag beside its number tag.
  const fffTagIndex = tags.findIndex(t => /^#?fff\s*\d+$/i.test(t));
  const hasPromptTag = tags.some(t => norm(t) === 'writingprompt');
  if (!(PROMPT_HEADER.test(combined) || (fffTagIndex !== -1 && hasPromptTag))) return null;

  let number = null;
  let title = null;
  const bracketMatch = combined.match(new RegExp(`\\[\\s*(?:ID:\\s*)?#(?:FFF)?\\s*(${FFF_NUMBER})\\s*[:\\-]?\\s*([^\\]]+)\\]`, 'i'));
  if (bracketMatch) {
    number = bracketMatch[1];
    title = bracketMatch[2].trim();
  } else {
    const bannerMatch = combined.match(new RegExp(`#?FFF\\s*(${FFF_NUMBER})\\s*[:\\-]?\\s+([^,\\n.!?]{2,60}?)(?=[,\\n.!?]|$)`, 'i'));
    if (bannerMatch) {
      number = bannerMatch[1];
      title = titleCase(bannerMatch[2].trim());
    }
  }
  if (fffTagIndex !== -1) {
    if (!number) number = tags[fffTagIndex].replace(/\D/g, '');
    if (!title) {
      const promptTag = tags.slice(fffTagIndex + 1).find(t => !IGNORE_TAGS.has(norm(t)) && !/^#?fff/i.test(t));
      if (promptTag) title = titleCase(promptTag);
    }
  }

  const promptIdx = textBlocks.findIndex(b => PROMPT_HEADER.test(b));
  let description = '';
  if (promptIdx !== -1) {
    const descParts = [];
    for (const block of textBlocks.slice(promptIdx + 1)) {
      if (/^\s*\.+\s*$|The Collective/i.test(block)) break;
      const clean = block.trim();
      if (/^\[.*\]$/.test(clean)) continue;
      if (!title && descParts.length === 0 && clean.length < 50 && /!+$/.test(clean)) {
        title = titleCase(clean.replace(/!+$/, '').trim().toLowerCase());
        continue;
      }
      descParts.push(clean);
    }
    description = descParts.join(' ').trim();
  }

  if (title) title = cleanTitle(title);
  return { number, title: title || null, description, url: post.post_url };
}

/** The author from a description's first sentence: an @handle, Anonymous, Collective Mod, or the default. */
export function authorFromDescription(description) {
  const firstSentence = (description || '').split(/[.!]/)[0] || '';
  if (/prompt|brought|gift|submit|suggest|idea|courtesy|anon|mod|@/i.test(firstSentence)) {
    const handle = firstSentence.match(/@[a-z0-9-]+/i);
    if (handle) return handle[0];
    if (/\banon(?:ymous)?\b/i.test(firstSentence)) return 'Anonymous';
    if (/\bmod(?:erator)?s?\b/i.test(firstSentence)) return 'Collective Mod';
  }
  return FFF_DEFAULT_AUTHOR;
}

/**
 * Turns a page of posts into prompt entries, one per number (the longest description wins, as in
 * the script). Entries with no number are dropped. Returns { prompts, promptPosts }.
 */
export function extractPrompts(posts) {
  const byNumber = new Map();
  let promptPosts = 0;
  for (const post of posts ?? []) {
    const parsed = parsePromptPost(post);
    if (!parsed) continue;
    promptPosts++;
    if (!parsed.number) continue;
    const existing = byNumber.get(parsed.number);
    if (!existing || (parsed.description?.length || 0) > (existing.description?.length || 0)) {
      byNumber.set(parsed.number, parsed);
    }
  }
  const prompts = [...byNumber.values()].map(p => ({
    number: p.number,
    prompt_text: p.title,
    author: authorFromDescription(p.description),
    url: p.url,
    description: p.description,
  }));
  return { prompts, promptPosts };
}

// ---------------------------------------------------------------------------
// The weekly job
// ---------------------------------------------------------------------------

function insertFffJob(connection, delayMs) {
  return connection.execute(
    `INSERT INTO job (job_type, payload, run_at, job_status) VALUES (?, ?, ?, ?)`,
    ['fffPromptFetch', JSON.stringify({}), new Date(Date.now() + delayMs), JOB_STATUS.PENDING]
  );
}

/**
 * Called on every startup: queues the first fffPromptFetch if none is pending or in progress,
 * the same way scheduleDepartedWriterAudit does, so restarts never stack duplicates.
 */
export async function scheduleFffPromptFetch(connection) {
  const [existing] = await connection.execute(
    `SELECT job_id FROM job WHERE job_type = 'fffPromptFetch' AND job_status IN (?, ?) LIMIT 1`,
    [JOB_STATUS.PENDING, JOB_STATUS.IN_PROGRESS]
  );
  if (existing.length > 0) return;
  await insertFffJob(connection, FFF_FIRST_RUN_DELAY_MS);
  log('Scheduled first fffPromptFetch job', { show: true });
}

/**
 * Queues next week's run. job-runner calls this BEFORE runFffPromptFetch, and runFffPromptFetch
 * never throws, so a bad week (Tumblr down, no key) can't end the weekly cycle. The running job's
 * own row is still in progress at that point, which is why this inserts directly instead of going
 * through scheduleFffPromptFetch's check.
 */
export async function queueNextFffPromptFetch(connection) {
  await insertFffJob(connection, FFF_FETCH_INTERVAL_MS);
}

async function fetchPostPage(apiKey, offset) {
  const url = `https://api.tumblr.com/v2/blog/${FFF_BLOG}/posts?api_key=${encodeURIComponent(apiKey)}&npf=true&reblog_info=true&limit=${FFF_PAGE_SIZE}&offset=${offset}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Tumblr API returned ${res.status} ${res.statusText}`);
  const data = await res.json();
  return data.response?.posts ?? [];
}

/**
 * Reads pages of posts, newest first, until a page holds a prompt numbered at or below
 * newestKnown (the highest FFF number already in the table), the blog runs out, or maxPages is
 * reached. fetchPage(offset) is passed in so this is unit-tested without the network.
 * Returns { posts, pages, reachedKnown }.
 */
export async function readPostsUntilKnown(fetchPage, newestKnown, maxPages = FFF_MAX_PAGES) {
  const posts = [];
  let pages = 0;
  while (pages < maxPages) {
    const page = await fetchPage(pages * FFF_PAGE_SIZE);
    pages++;
    posts.push(...page);
    const { prompts } = extractPrompts(page);
    if (prompts.some(p => fffNumberValue(p.number) <= newestKnown)) return { posts, pages, reachedKnown: true };
    if (page.length < FFF_PAGE_SIZE) break;
  }
  return { posts, pages, reachedKnown: false };
}

/**
 * Adds the prompts whose numbers aren't in prompt_library yet, hidden. Returns the new rows with
 * their prompt_id. A prompt with no title is still added (so the number isn't fetched again) and
 * shows in its approval post with a blank heading, to be rejected and fixed in fff.json.
 */
export async function insertNewFffPrompts(connection, prompts) {
  if (!prompts.length) return [];
  const numbers = prompts.map(p => p.number);
  const placeholders = numbers.map(() => '?').join(',');
  const [existing] = await connection.execute(
    `SELECT source_number FROM prompt_library WHERE source = 'fff' AND source_number IN (${placeholders})`,
    numbers
  );
  const have = new Set(existing.map(r => String(r.source_number)));
  const added = [];
  for (const p of prompts.sort((a, b) => compareFffNumbers(a.number, b.number))) {
    if (have.has(String(p.number))) continue;
    const text = (p.prompt_text ?? '').slice(0, 255);
    const kind = kindFromWordCount(text);
    const [result] = await connection.execute(
      `INSERT IGNORE INTO prompt_library (source, kind, source_number, prompt_text, author, source_url, is_hidden)
       VALUES ('fff', ?, ?, ?, ?, ?, 1)`,
      [kind, p.number, text, p.author, p.url]
    );
    if (result.affectedRows > 0) {
      added.push({ prompt_id: result.insertId, source: 'fff', kind, source_number: p.number, prompt_text: text, author: p.author, source_url: p.url });
    }
  }
  return added;
}

function approvalButtons(cfg, promptId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`prompt_fff_approve_${promptId}`).setLabel(cfg.btnApprove).setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`prompt_fff_reject_${promptId}`).setLabel(cfg.btnReject).setStyle(ButtonStyle.Danger)
  );
}

/** Posts one new prompt to Hub #logs with Approve and Reject. This post is the Hub log for it. */
async function postApprovalRequest(connection, client, row) {
  const channelId = await getConfigValue(connection, 'cfgHubLogChannelId');
  const cfg = await getConfigValue(connection, [...PROMPT_CONFIG_KEYS, 'btnApprove', 'btnReject']);
  const channel = await client.channels.fetch(channelId);
  // The header is a log line for the Hub owner, not user-facing copy.
  await channel.send({
    content: `📝 New Flash Fiction Friday prompt #${row.source_number} found. It stays hidden from /prompt until approved.`,
    embeds: [buildPromptEmbed(cfg, row)],
    components: [approvalButtons(cfg, row.prompt_id)],
  });
}

/**
 * The weekly job body. Never throws: every failure is logged (to Hub #logs where it matters), so
 * job-runner always reschedules it for next week.
 */
export async function runFffPromptFetch(connection, client) {
  log('runFffPromptFetch entry', { show: false });
  const apiKey = loadConfig().tumblrApiKey;
  if (!apiKey) {
    log('fffPromptFetch skipped: no tumblrApiKey in config.json', { show: true, hub: true });
    return;
  }
  let posts, pages;
  try {
    const [maxRows] = await connection.execute(`SELECT MAX(CAST(source_number AS UNSIGNED)) AS newest FROM prompt_library WHERE source = 'fff'`);
    const newestKnown = Number(maxRows[0]?.newest ?? 0);
    ({ posts, pages } = await readPostsUntilKnown(offset => fetchPostPage(apiKey, offset), newestKnown));
  } catch (err) {
    log(`fffPromptFetch failed: Tumblr call failed: ${err?.message ?? err}`, { show: true });
    return;
  }
  const { prompts, promptPosts } = extractPrompts(posts);
  if (posts.length > 0 && promptPosts === 0) {
    log(`fffPromptFetch found ${posts.length} posts (${pages} pages) but no prompts in them. FFF may have changed its post format. Newest post: ${posts[0]?.post_url}`, { show: true, hub: true });
  }
  let added = [];
  try {
    added = await insertNewFffPrompts(connection, prompts);
  } catch (err) {
    log(`fffPromptFetch failed: could not add prompts: ${err?.stack ?? err}`, { show: true });
    return;
  }
  log(`fffPromptFetch ran: ${posts.length} posts read over ${pages} page(s), ${prompts.length} prompts found, ${added.length} new`, { show: false });
  for (const row of added) {
    // The approval post is the Hub log, so the container line is not copied there.
    log(`fffPromptFetch added FFF #${row.source_number} hidden, awaiting approval: ${row.prompt_text || '(no title)'} by ${row.author} ${row.source_url}`, { show: true });
    try {
      await postApprovalRequest(connection, client, row);
    } catch (err) {
      log(`fffPromptFetch failed to post the approval request for FFF #${row.source_number} (prompt_id ${row.prompt_id}): ${err?.stack ?? err}`, { show: true });
    }
  }
}

// ---------------------------------------------------------------------------
// Approve / Reject buttons in Hub #logs
// ---------------------------------------------------------------------------

/** prompt_fff_approve_12 -> { action: 'approve', promptId: 12 }. */
export function parseApprovalId(customId) {
  const match = /^prompt_fff_(approve|reject)_(\d+)$/.exec(customId ?? '');
  return match ? { action: match[1], promptId: Number(match[2]) } : null;
}

export async function handleFffApprovalButton(connection, interaction) {
  const parsed = parseApprovalId(interaction.customId);
  if (!parsed) return;
  const hubServerId = await getConfigValue(connection, 'cfgHubServerId');
  const isHubOwner = interaction.guild
    && String(interaction.guild.id) === String(hubServerId)
    && String(interaction.user.id) === String(interaction.guild.ownerId);
  if (!isHubOwner) {
    log(`FFF prompt approval refused for ${interaction.user.username} (${interaction.user.id}): not the Hub owner, prompt_id ${parsed.promptId}`, { show: true, guildName: interaction.guild?.name });
    await interaction.reply({ content: await getConfigValue(connection, 'txtPromptApproveNotAllowed'), flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.deferUpdate();
  const isApprove = parsed.action === 'approve';
  await connection.execute(`UPDATE prompt_library SET is_hidden = ? WHERE prompt_id = ? AND source = 'fff'`, [isApprove ? 0 : 1, parsed.promptId]);
  const [rows] = await connection.execute(`SELECT source_number, prompt_text FROM prompt_library WHERE prompt_id = ?`, [parsed.promptId]);
  const row = rows[0];

  const cfg = await getConfigValue(connection, ['txtReviewStatus', 'txtApproved', 'txtRejected']);
  const reviewedAt = Math.floor(Date.now() / 1000);
  const statusLine = replaceTemplateVariables(cfg.txtReviewStatus, {
    emoji_status: isApprove ? `✅ ${cfg.txtApproved}` : `❌ ${cfg.txtRejected}`,
    reviewed_by: interaction.member?.displayName ?? interaction.user.username,
    reviewed_at: `<t:${reviewedAt}:d> <t:${reviewedAt}:T>`,
  });
  const original = interaction.message.embeds[0];
  const embed = original ? EmbedBuilder.from(original) : new EmbedBuilder();
  embed.setDescription(`${original?.description ?? ''}\n${statusLine}`.trim());
  await interaction.editReply({ embeds: [embed], components: [] });
  log(`FFF prompt ${isApprove ? 'approved' : 'rejected'} by ${interaction.user.username} (${interaction.user.id}): FFF #${row?.source_number ?? '?'} (prompt_id ${parsed.promptId}) ${row?.prompt_text ?? ''}`, { show: true, guildName: interaction.guild?.name });
}
