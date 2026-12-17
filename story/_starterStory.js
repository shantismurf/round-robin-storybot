/**
 * The starter story: one story the bot creates on a server's first /storyadmin setup save, so a
 * new admin sees a real story in motion instead of having to make a dummy one.
 *
 * A made-up stranger creates it and writes Turn 1, and the admin who ran setup joins and gets
 * Turn 2. Since 3.16.1 the stranger stays and walks the admin through Turns 3 to 5 before it
 * leaves (story/_starterTutorial.js, story/_strangerTurn.js). Slow mode with reminders off, so
 * nothing nags the admin. All the text is config, written by LeeAnn (config_onboarding.sql).
 * See docs/plans/PLAN-starter-story.md and docs/plans/PLAN-guided-starter-story.md.
 *
 * Never duplicated: a per-server config row, cfgStarterStoryId, is claimed before anything is
 * created. It holds the story id once made, or 'pending' when a first attempt could not run, so
 * the next setup save tries again. An admin who deletes the story never gets it back, and
 * servers set up before this shipped have no row and are never given one.
 */
import { getConfigValue, log } from '../utilities.js';
import { CreateStory, STARTER_OPENING_KEYS } from '../storybot.js';
import { STORY_MODE } from '../constants.js';
import { STORY_DEFAULTS } from './_storyDefaults.js';
import { parseGroundRulesText, effectiveGroundRulesText, slugifyGroundRuleLabel } from './_groundRules.js';

export const STARTER_STORY_CONFIG_KEYS = [
  'txtStarterStoryTitle', 'txtStarterStorySummary', 'txtStarterStoryAuthor', 'txtStarterStoryEntry',
  'cfgStarterStoryGroundRules', 'txtGroundRulesDefaultVocabulary', 'cfgStarterStoryDivider',
  ...STARTER_OPENING_KEYS,
];

const MARKER_KEY = 'cfgStarterStoryId';
// Internal states of the marker row, never shown to anyone.
export const STARTER_MARKER = Object.freeze({ PENDING: 'pending', CREATING: 'creating' });

/**
 * Which Ground Rules the starter story gets. cfgStarterStoryGroundRules is either 'all', every
 * rule the server has (LeeAnn, 2026-11-19: the rules show prominently in the thread, so they
 * should match the server's), or comma-separated slugs. An admin can rename or remove rules in
 * setup, so a wanted slug that is gone is skipped rather than stored as one that resolves to
 * nothing.
 */
export function pickStarterGroundRules(wantedCsv, vocabularyRules) {
  const haveSlugs = vocabularyRules.map((r) => slugifyGroundRuleLabel(r.label));
  if ((wantedCsv ?? '').trim().toLowerCase() === 'all') return { picked: haveSlugs, missing: [] };
  const wanted = (wantedCsv ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const have = new Set(haveSlugs);
  return {
    picked: wanted.filter((slug) => have.has(slug)),
    missing: wanted.filter((slug) => !have.has(slug)),
  };
}

/** The CreateStory input for the starter story: the /story add defaults, slow mode, no reminders, waiting for one joiner. */
export function buildStarterStoryInput(cfg, groundRuleSlugs, penName) {
  return {
    storyTitle: cfg.txtStarterStoryTitle,
    mode: STORY_MODE.SLOW,
    hideTurnThreads: STORY_DEFAULTS.storyTurnPrivacy,
    turnLength: STORY_DEFAULTS.turnLength,
    timeoutReminder: 0,
    penName,
    keepPrivate: STORY_DEFAULTS.keepPrivate,
    notificationPrefs: STORY_DEFAULTS.notifications ? 'dm' : 'mention',
    delayHours: null,
    // The stranger is writer 1, so the story waits for one person to join, and that person starts
    // the guided tutorial (LeeAnn, 2026-12-16)
    delayWriters: 2,
    orderType: STORY_DEFAULTS.orderType,
    showAuthors: STORY_DEFAULTS.showAuthors,
    maxWriters: STORY_DEFAULTS.maxWriters,
    rating: STORY_DEFAULTS.rating,
    summary: cfg.txtStarterStorySummary || null,
    sceneBreakDivider: cfg.cfgStarterStoryDivider || null,
    groundRules: groundRuleSlugs.length ? groundRuleSlugs.join(',') : null,
  };
}

/**
 * Claims the right to create this server's starter story. On a first setup the marker row is
 * inserted. On any later save the only claim is a 'pending' row left by a first attempt that
 * could not run. Either way the claim is one atomic statement, so a double-click cannot create
 * two stories. Returns true when the caller owns the claim.
 */
export async function claimStarterStory(connection, guildId, isFirstSetup) {
  if (isFirstSetup) {
    const [inserted] = await connection.execute(
      `INSERT IGNORE INTO config (config_key, config_value, language_code, guild_id) VALUES (?, ?, 'en', ?)`,
      [MARKER_KEY, STARTER_MARKER.CREATING, guildId]
    );
    if (inserted.affectedRows === 1) return true;
  }
  const [updated] = await connection.execute(
    `UPDATE config SET config_value = ? WHERE config_key = ? AND guild_id = ? AND config_value = ?`,
    [STARTER_MARKER.CREATING, MARKER_KEY, guildId, STARTER_MARKER.PENDING]
  );
  return updated.affectedRows === 1;
}

async function setMarker(connection, guildId, value) {
  await connection.execute(
    `UPDATE config SET config_value = ? WHERE config_key = ? AND guild_id = ?`,
    [String(value), MARKER_KEY, guildId]
  );
}

/**
 * Called from handleSetupSave once the setup summary has been sent. Never throws: setup is
 * already saved, and a starter story that fails is logged (and retried on the next save) rather
 * than turned into a setup error.
 */
export async function createStarterStory(connection, interaction, { isFirstSetup, feedPermsOk }) {
  const guildId = interaction.guild.id;
  const guildName = interaction.guild.name;
  try {
    const claimed = await claimStarterStory(connection, guildId, isFirstSetup);
    if (!claimed) {
      log(`createStarterStory: no starter story for guild ${guildId} (first setup: ${isFirstSetup}, no pending attempt)`, { show: false, guildName });
      return;
    }

    if (!feedPermsOk) {
      await setMarker(connection, guildId, STARTER_MARKER.PENDING);
      log(`createStarterStory: starter story not created for guild ${guildId} by ${interaction.user.tag}: bot is missing permissions on the feed channel. Marked pending for the next setup save.`, { show: true, guildName });
      return;
    }

    const cfg = await getConfigValue(connection, STARTER_STORY_CONFIG_KEYS, guildId);
    const missingKeys = STARTER_STORY_CONFIG_KEYS.filter((k) => cfg[k] === k);
    if (missingKeys.length) {
      await setMarker(connection, guildId, STARTER_MARKER.PENDING);
      log(`createStarterStory failed for guild ${guildId}: config not found: ${missingKeys.join(', ')}. Marked pending.`, { show: true, guildName });
      return;
    }

    const storedRules = await getConfigValue(connection, 'cfgGroundRules', guildId);
    const vocabulary = parseGroundRulesText(effectiveGroundRulesText(storedRules, cfg.txtGroundRulesDefaultVocabulary));
    const { picked, missing } = pickStarterGroundRules(cfg.cfgStarterStoryGroundRules, vocabulary);
    if (missing.length) {
      log(`createStarterStory: Ground Rules not in guild ${guildId}'s rules, skipped: ${missing.join(', ')}`, { show: true, guildName });
    }

    const penName = interaction.member?.displayName || interaction.user.displayName || interaction.user.username;
    const storyInput = buildStarterStoryInput(cfg, picked, penName);
    const result = await CreateStory(connection, interaction, storyInput, {
      starter: { strangerName: cfg.txtStarterStoryAuthor, entryText: cfg.txtStarterStoryEntry, sceneBreakDivider: storyInput.sceneBreakDivider },
    });

    if (!result.success) {
      await setMarker(connection, guildId, STARTER_MARKER.PENDING);
      log(`createStarterStory failed for guild ${guildId} by ${interaction.user.tag}: CreateStory returned an error. Marked pending.`, { show: true, guildName });
      return;
    }

    await setMarker(connection, guildId, result.storyId);
    log(`createStarterStory: starter story ${result.storyId} created for guild ${guildId} by ${interaction.user.tag}'s setup, waiting for its first joiner`, { show: true, guildName });
  } catch (error) {
    await setMarker(connection, guildId, STARTER_MARKER.PENDING).catch(() => {});
    log(`createStarterStory failed for guild ${guildId} by ${interaction.user?.tag}: ${error?.stack ?? error}`, { show: true, guildName });
  }
}
