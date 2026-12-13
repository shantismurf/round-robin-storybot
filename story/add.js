import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder, LabelBuilder, SeparatorBuilder, ContainerBuilder, TextDisplayBuilder, MessageFlags } from 'discord.js';
import { getConfigValue, log, sanitizeModalInput, replaceTemplateVariables, parseDuration, formatDuration, replyValidationError, replyActionFailed } from '../utilities.js';
import { CreateStory } from '../storybot.js';
import { getMetaCfg, buildStoryPanel, buildPanelTabRow, buildMetadataModal, buildTagsModal, buildStoryInfoModal } from './_metadataModals.js';
import { parseGroundRulesText, effectiveGroundRulesText } from './_groundRules.js';
import { STORY_MODE } from '../constants.js';
import { STORY_DEFAULTS } from './_storyDefaults.js';
import { markBunnyUsed } from './_plotBunny.js';

// Temporary storage for story add session state
export const pendingStoryData = new Map();

// Terminal-state messages (create success/error, session end) — kept as Components V2 rather
// than plain `content`, since the panel that precedes them already uses IsComponentsV2 and
// whether that flag can be removed on a later edit is unconfirmed against Discord's docs.
// A one-block Container sidesteps the question entirely.
function finalMessage(text) {
  return {
    components: [new ContainerBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(text))],
    flags: MessageFlags.IsComponentsV2,
  };
}

async function getPreviousPenName(connection, userId) {
  try {
    const [rows] = await connection.execute(
      `SELECT pen_name FROM story_writer WHERE discord_user_id = ? AND pen_name IS NOT NULL AND pen_name != '' ORDER BY joined_at DESC LIMIT 1`,
      [userId]
    );
    return rows[0]?.pen_name ?? null;
  } catch { return null; }
}

/**
 * Opens the /story add panel. `prefill` comes from the /bunny panel's Start a story menu: the
 * bunny's idea and link go in the Summary, and its id rides in the session state so Create can
 * take it off the list once the story exists.
 */
export async function handleAddStory(connection, interaction, prefill = null) {
  log(`handleAddStory() - initializing ephemeral story form${prefill?.bunnyId ? ` from plot bunny ${prefill.bunnyId}` : ''}`, { show: false, guildName: interaction?.guild?.name });

  try {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const cfg = await getMetaCfg(connection, interaction.guild.id);

    const extraCfg = await getConfigValue(connection, [
      'txtAddValidationTitleEmpty', 'txtAddValidationTitleRequired',
      'txtMustBeNo', 'txtManageValidationTurnLength', 'txtAddValidationDelayHours', 'txtTimeoutReminderValidation', 'txtManageValidationSlowReminder',
      'txtTimeoutReminderSlowPlaceholder', 'txtTurnLengthPlaceholder',
      'txtDelayHoursPlaceholder', 'txtDelayWritersPlaceholder', 'txtManageMaxWritersPlaceholder',
      'lblNoHours', 'lblNoWriters',
      'txtStoryCreationError', 'txtFormOpenError', 'txtActionFailed',
    ], interaction.guild.id);

    Object.assign(cfg, extraCfg);

    const [groundRulesText, ratingsFilter] = await Promise.all([
      getConfigValue(connection, 'cfgGroundRules', interaction.guild.id),
      getConfigValue(connection, 'cfgRatingsFilter', interaction.guild.id),
    ]);

    const state = {
      cfg,
      groundRulesVocabulary: parseGroundRulesText(effectiveGroundRulesText(groundRulesText, cfg.txtGroundRulesDefaultVocabulary)),
      groundRules: [],
      ratingsFilter: ratingsFilter === '1',
      storyTitle: null,
      ...STORY_DEFAULTS,
      displayName: interaction.member?.displayName || interaction.user.displayName,
      penName: (await getPreviousPenName(connection, interaction.user.id)) || interaction.member?.displayName || interaction.user.displayName,
      warnings: [],
      mainPairing: '',
      otherRelationships: '',
      characters: '',
      dynamic: '',
      tags: '',
      summary: prefill?.summary ?? '',
      bunnyId: prefill?.bunnyId ?? null,
      sceneBreakDivider: '',
      activeGroup: 'storyinfo',
    };

    pendingStoryData.set(interaction.user.id, {
      ...state,
      originalInteraction: interaction
    });

    await interaction.editReply(buildStoryAddMessage(cfg, state));

    log('handleAddStory() - ephemeral form sent', { show: false, guildName: interaction?.guild?.name });
  } catch (error) {
    log(`Error in handleAddStory: ${error?.stack ?? error}`, { show: true, guildName: interaction?.guild?.name });
    if (!interaction.replied && !interaction.deferred) {
      await interaction.reply({
        content: await getConfigValue(connection, 'txtFormOpenError', interaction.guild.id),
        flags: MessageFlags.Ephemeral
      });
    }
  }
}

export function buildStoryAddMessage(cfg, state) {
  const activeGroup = state.activeGroup ?? 'storyinfo';
  const container = buildStoryPanel(cfg, state, cfg.txtCreateStoryTitle, {
    isManage: false,
    activeGroup,
    namespace: 'story_add',
  });

  // Tab row repeated at the bottom (LeeAnn, 2026-09-24) so switching tabs never requires
  // scrolling back to the top of a long panel.
  container.addSeparatorComponents(new SeparatorBuilder());
  container.addActionRowComponents(buildPanelTabRow(cfg, 'story_add', activeGroup, 'bottom'));
  container.addSeparatorComponents(new SeparatorBuilder());

  container.addActionRowComponents(new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('story_add_create')
      .setLabel(cfg.btnCreateStory)
      .setStyle(ButtonStyle.Success)
  ));

  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

export async function handleAddStoryModalSubmit(connection, interaction) {
  const userId = interaction.user.id;
  const state = pendingStoryData.get(userId);
  log(`handleAddStoryModalSubmit: entry customId=${interaction.customId} user=${interaction.user.username} hasState=${!!state}`, { show: false, guildName: interaction?.guild?.name });

  if (!state) {
    log(`handleAddStoryModalSubmit: no pending story state, session expired: customId=${interaction.customId} user=${interaction.user.username}`, { show: true, guildName: interaction?.guild?.name });
    await interaction.reply({
      content: await getConfigValue(connection, 'txtStoryAddSessionExpired', interaction.guild.id),
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  const customId = interaction.customId;
  try {
    if (customId === 'story_add_title_modal') {
      const value = sanitizeModalInput(interaction.fields.getTextInputValue('story_title'), 500);
      if (!value) {
        await interaction.reply({ content: await getConfigValue(connection, 'txtAddValidationTitleEmpty', interaction.guild.id), flags: MessageFlags.Ephemeral });
        return;
      }
      state.storyTitle = value;
      // Capped at 1024, not the modal's usual generous limits: the embed renders this in a field, and Discord field values max out at 1024 chars.
      state.summary = sanitizeModalInput(interaction.fields.getTextInputValue('story_summary'), 1024, true) || '';

    } else if (customId === 'story_add_settings_modal') {
      const cfg = state.cfg;
      const isSlowMode = state.storyMode === STORY_MODE.SLOW;

      const rawTurnLength = sanitizeModalInput(interaction.fields.getTextInputValue('turn_length'), 20);
      const parsedTurnLength = parseDuration(rawTurnLength);
      if (!isSlowMode) {
        if (isNaN(parsedTurnLength) || parsedTurnLength < 1) {
          await replyValidationError(connection, interaction, await getConfigValue(connection, 'txtManageValidationTurnLength', interaction.guild.id), `field=turn_length input="${rawTurnLength}"`);
          return;
        }
        state.turnLength = parsedTurnLength;
      }

      const rawReminder = sanitizeModalInput(interaction.fields.getTextInputValue('timeout_reminder'), 10);
      if (rawReminder) {
        const val = parseInt(rawReminder);
        if (isSlowMode) {
          if (isNaN(val) || val < 0) {
            await replyValidationError(connection, interaction, await getConfigValue(connection, 'txtManageValidationSlowReminder', interaction.guild.id), `field=timeout_reminder(slow) input="${rawReminder}"`);
            return;
          }
        } else {
          if (isNaN(val) || val < 0 || val > 100) {
            await replyValidationError(connection, interaction, await getConfigValue(connection, 'txtTimeoutReminderValidation', interaction.guild.id), `field=timeout_reminder input="${rawReminder}"`);
            return;
          }
        }
        state.timeoutReminder = val;
      }

      const rawDelayHours = sanitizeModalInput(interaction.fields.getTextInputValue('delay_hours'), 20);
      if (rawDelayHours) {
        const parsedDelay = parseDuration(rawDelayHours);
        if (isNaN(parsedDelay) || parsedDelay < 0) {
          await replyValidationError(connection, interaction, await getConfigValue(connection, 'txtAddValidationDelayHours', interaction.guild.id), `field=delay_hours input="${rawDelayHours}"`);
          return;
        }
        state.delayHours = parsedDelay || null;
      } else {
        state.delayHours = null;
      }

      const rawDelayWriters = sanitizeModalInput(interaction.fields.getTextInputValue('delay_writers'), 10);
      if (rawDelayWriters) {
        const val = parseInt(rawDelayWriters);
        if (isNaN(val) || val < 0) {
          await replyValidationError(connection, interaction, replaceTemplateVariables(await getConfigValue(connection, 'txtMustBeNo', interaction.guild.id), { 'Field label text': cfg.lblNoWriters }), `field=delay_writers input="${rawDelayWriters}"`);
          return;
        }
        state.delayWriters = val || null;
      } else {
        state.delayWriters = null;
      }

      const rawMaxWriters = sanitizeModalInput(interaction.fields.getTextInputValue('max_writers'), 10);
      if (rawMaxWriters) {
        const val = parseInt(rawMaxWriters);
        if (isNaN(val) || val < 1) {
          await replyValidationError(connection, interaction, replaceTemplateVariables(await getConfigValue(connection, 'txtMustBeNo', interaction.guild.id), { 'Field label text': cfg.lblMaxWriters }), `field=max_writers input="${rawMaxWriters}"`);
          return;
        }
        state.maxWriters = val;
      } else {
        state.maxWriters = null;
      }

      log(`handleAddStoryModalSubmit: settings staged user=${interaction.user.username} mode=${isSlowMode ? 'slow' : 'quick'} turnLength=${state.turnLength} timeoutReminder=${state.timeoutReminder} delayHours=${state.delayHours} delayWriters=${state.delayWriters} maxWriters=${state.maxWriters}`, { show: false, guildName: interaction?.guild?.name });

    } else if (customId === 'story_add_metadata_modal') {
      const dynamic = interaction.fields.getStringSelectValues('story_add_metadata_dynamic')?.[0];
      const rating = interaction.fields.getStringSelectValues('story_add_metadata_rating')?.[0];
      const warningsRaw = interaction.fields.getCheckboxGroup('story_add_metadata_warnings') ?? [];

      if (dynamic) state.dynamic = dynamic;
      if (rating) state.rating = rating;
      state.warnings = warningsRaw ?? [];
      // Ground Rules checkbox group is omitted from the modal entirely when the guild has no
      // vocabulary configured (buildMetadataModal) — reading a customId Discord never sent back
      // throws, so this field is optional to read, not just optional to fill in.
      try {
        state.groundRules = interaction.fields.getCheckboxGroup('story_add_metadata_groundrules') ?? [];
      } catch { /* group wasn't in this submission — vocabulary is empty, leave state.groundRules as-is */ }

    } else if (customId === 'story_add_storyinfo_modal') {
      const modeVal = interaction.fields.getRadioGroup('story_add_storyinfo_mode');
      if (modeVal !== null) state.storyMode = parseInt(modeVal);
      const orderVal = interaction.fields.getRadioGroup('story_add_storyinfo_order');
      if (orderVal !== null) state.orderType = parseInt(orderVal);
      const showVal = interaction.fields.getRadioGroup('story_add_storyinfo_showauthors');
      if (showVal !== null) state.showAuthors = parseInt(showVal);
      const privacyVal = interaction.fields.getRadioGroup('story_add_storyinfo_turnprivacy');
      if (privacyVal !== null) state.storyTurnPrivacy = parseInt(privacyVal);
      state.sceneBreakDivider = sanitizeModalInput(interaction.fields.getTextInputValue('scene_break_divider'), 200) || '';

    } else if (customId === 'story_add_tags_modal') {
      state.mainPairing = sanitizeModalInput(interaction.fields.getTextInputValue('main_pairing'), 200) || '';
      state.otherRelationships = sanitizeModalInput(interaction.fields.getTextInputValue('other_relationships'), 1000, true) || '';
      state.characters = sanitizeModalInput(interaction.fields.getTextInputValue('characters'), 500) || '';
      state.tags = sanitizeModalInput(interaction.fields.getTextInputValue('tags'), 1000, true) || '';

    } else if (customId === 'story_add_mysettings_modal') {
      const rawPenName = sanitizeModalInput(interaction.fields.getTextInputValue('pen_name'), 255);
      state.penName = rawPenName || null;

      const privacyVal = interaction.fields.getStringSelectValues('story_add_mysettings_privacy')?.[0];
      if (privacyVal === 'private') state.keepPrivate = 1;
      else if (privacyVal === 'public') state.keepPrivate = 0;

      const notifVal = interaction.fields.getStringSelectValues('story_add_mysettings_notifications')?.[0];
      if (notifVal === 'dm') state.notifications = 1;
      else if (notifVal === 'mention') state.notifications = 0;
    }

    // interaction.update() edits the panel message this modal was opened from (every story_add
    // modal opens from a panel button), using this submission's own fresh token. Never
    // state.originalInteraction.editReply(): that is the /story add command's token, which
    // Discord kills 15 minutes after the command ran (Invalid Webhook Token, 50027).
    await interaction.update(buildStoryAddMessage(state.cfg, state));

  } catch (error) {
    log(`Error in handleAddStoryModalSubmit: customId=${customId} user=${interaction.user.username}: ${error?.stack ?? error}`, { show: true, guildName: interaction?.guild?.name });
    await replyActionFailed(interaction, await getConfigValue(connection, 'txtActionFailed', interaction.guild.id));
  }
}

export async function handleAddStoryButton(connection, interaction) {
  const userId = interaction.user.id;
  const state = pendingStoryData.get(userId);

  if (!state) {
    log(`handleAddStoryButton: no pending story state, session expired: customId=${interaction.customId} user=${interaction.user.username}`, { show: true, guildName: interaction?.guild?.name });
    await interaction.reply({
      content: await getConfigValue(connection, 'txtStoryAddSessionExpired', interaction.guild.id),
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  const customId = interaction.customId;
  log(`handleAddStoryButton: customId=${customId} user=${interaction.user.username}`, { show: false, guildName: interaction?.guild?.name });

  try {
    if (customId.startsWith('story_add_tab_storyinfo') || customId.startsWith('story_add_tab_settings') || customId.startsWith('story_add_tab_metadata')) {
      state.activeGroup = customId.startsWith('story_add_tab_storyinfo') ? 'storyinfo' : customId.startsWith('story_add_tab_settings') ? 'settings' : 'metadata';
      // interaction.update(), not deferUpdate() + state.originalInteraction.editReply() — the
      // latter edits via the ORIGINAL /story add command's webhook token, which goes stale 15
      // minutes after that command ran. See docs/reference/discordjs_reference.md.
      await interaction.update(buildStoryAddMessage(state.cfg, state));

    } else if (customId === 'story_add_open_storyinfo') {
      await interaction.showModal(buildStoryInfoModal(state.cfg, state, 'story_add'));

    } else if (customId === 'story_add_open_titlesummary') {
      const cfg = state.cfg;
      await interaction.showModal(
        new ModalBuilder()
          .setCustomId('story_add_title_modal')
          .setTitle(cfg.btnAddTitleAndSummary)
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('story_title')
                .setLabel(cfg.lblStoryTitle)
                .setStyle(TextInputStyle.Short)
                .setRequired(true)
                .setMaxLength(500)
                .setValue(state.storyTitle || '')
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('story_summary')
                .setLabel(cfg.lblMetaSummary)
                .setStyle(TextInputStyle.Paragraph)
                .setRequired(false)
                .setMaxLength(1024) // matches the embed field value limit this gets rendered into
                .setValue(state.summary || '')
            ),
          )
      );

    } else if (customId === 'story_add_open_settings') {
      const cfg = state.cfg;
      const isSlowMode = state.storyMode === STORY_MODE.SLOW;
      const turnLengthLabel = isSlowMode ? cfg.txtNA : cfg.lblTurnLength;
      const reminderLabel = isSlowMode ? cfg.lblTimeoutReminderSlow : cfg.lblTimeoutReminder;
      const reminderPlaceholder = isSlowMode ? cfg.txtTimeoutReminderSlowPlaceholder : 'Enter 0–100 (0 = no reminder)';

      await interaction.showModal(
        new ModalBuilder()
          .setCustomId('story_add_settings_modal')
          .setTitle(cfg.btnAddSettings)
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('turn_length')
                .setLabel(turnLengthLabel)
                .setStyle(TextInputStyle.Short)
                .setRequired(!isSlowMode)
                .setMaxLength(20)
                .setValue(isSlowMode ? '' : (state.turnLength ? formatDuration(state.turnLength) : ''))
                .setPlaceholder(cfg.txtTurnLengthPlaceholder ?? 'e.g. 24h, 2d, 1d12h')
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('timeout_reminder')
                .setLabel(reminderLabel)
                .setStyle(TextInputStyle.Short)
                .setRequired(false)
                .setMaxLength(10)
                .setValue(state.timeoutReminder > 0 ? String(state.timeoutReminder) : '')
                .setPlaceholder(reminderPlaceholder)
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('delay_hours')
                .setLabel(cfg.lblNoHours)
                .setStyle(TextInputStyle.Short)
                .setRequired(false)
                .setMaxLength(20)
                .setValue(state.delayHours != null ? formatDuration(state.delayHours) : '')
                .setPlaceholder(cfg.txtDelayHoursPlaceholder ?? 'Enter number of hours (optional)')
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('delay_writers')
                .setLabel(cfg.lblNoWriters)
                .setStyle(TextInputStyle.Short)
                .setRequired(false)
                .setMaxLength(10)
                .setValue(state.delayWriters != null ? String(state.delayWriters) : '')
                .setPlaceholder(cfg.txtDelayWritersPlaceholder ?? 'Enter number of writers (optional)')
            ),
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('max_writers')
                .setLabel(cfg.lblMaxWriters)
                .setStyle(TextInputStyle.Short)
                .setRequired(false)
                .setMaxLength(10)
                .setValue(state.maxWriters != null ? String(state.maxWriters) : '')
                .setPlaceholder(cfg.txtManageMaxWritersPlaceholder ?? 'Enter a number, or leave blank for no limit')
            ),
          )
      );

    } else if (customId === 'story_add_open_metadata') {
      await interaction.showModal(buildMetadataModal(state.cfg, state, 'story_add'));

    } else if (customId === 'story_add_open_tags') {
      await interaction.showModal(buildTagsModal(state.cfg, state, 'story_add'));

    } else if (customId === 'story_add_open_mysettings') {
      const cfg = state.cfg;
      await interaction.showModal(
        new ModalBuilder()
          .setCustomId('story_add_mysettings_modal')
          .setTitle(cfg.btnAddMySettings)
          .addComponents(
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId('pen_name')
                .setLabel(cfg.lblYourPenName)
                .setStyle(TextInputStyle.Short)
                .setRequired(false)
                .setMaxLength(255)
                .setValue(state.penName || '')
                .setPlaceholder(cfg.txtJoinPenNamePlaceholder ?? 'Leave blank to use Discord display name')
            ),
          )
          .addLabelComponents(
            new LabelBuilder()
              .setLabel(cfg.lblJoinPrivacy)
              .setStringSelectMenuComponent(
                new StringSelectMenuBuilder()
                  .setCustomId('story_add_mysettings_privacy')
                  .setRequired(false)
                  .setMinValues(0)
                  .setMaxValues(1)
                  .addOptions([
                    { label: cfg.txtPublic, value: 'public', default: !state.keepPrivate },
                    { label: cfg.txtPrivate, value: 'private', default: !!state.keepPrivate },
                  ])
              ),
            new LabelBuilder()
              .setLabel(cfg.lblJoinNotifications)
              .setStringSelectMenuComponent(
                new StringSelectMenuBuilder()
                  .setCustomId('story_add_mysettings_notifications')
                  .setRequired(false)
                  .setMinValues(0)
                  .setMaxValues(1)
                  .addOptions([
                    { label: cfg.txtNotifDM, value: 'dm', default: !!state.notifications },
                    { label: cfg.txtNotifMention, value: 'mention', default: !state.notifications },
                  ])
              ),
          )
      );

    } else if (customId === 'story_add_create') {
      await handleCreateStorySubmit(connection, interaction, state);
    }
  } catch (error) {
    log(`handleAddStoryButton failed: customId=${customId} user=${interaction.user.username}: ${error?.stack ?? error}`, { show: true, guildName: interaction?.guild?.name });
    await replyActionFailed(interaction, await getConfigValue(connection, 'txtActionFailed', interaction.guild.id));
  }
}

/**
 * A story started from a plot bunny takes the bunny off the /bunny list. The story already
 * exists by now, so a failure here is logged and the creator still gets their story.
 */
async function takeBunnyOffList(connection, interaction, bunnyId, storyId, storyTitle) {
  try {
    const changed = await markBunnyUsed(connection, interaction.guild.id, bunnyId, storyId);
    if (changed) log(`Plot bunny ${bunnyId} became story "${storyTitle}" (${storyId}), created by ${interaction.user.username} (${interaction.user.id}), and left the list`, { show: true, guildName: interaction.guild.name });
    else log(`Plot bunny ${bunnyId} was already off the list when story "${storyTitle}" (${storyId}) was created from it`, { show: true, guildName: interaction.guild.name });
  } catch (error) {
    log(`takeBunnyOffList failed for bunny ${bunnyId} story ${storyId}: ${error?.stack ?? error}`, { show: true, guildName: interaction.guild.name });
  }
}

export async function handleCreateStorySubmit(connection, interaction, state) {
  if (!state.storyTitle) {
    await interaction.reply({
      content: await getConfigValue(connection, 'txtAddValidationTitleRequired', interaction.guild.id),
      flags: MessageFlags.Ephemeral
    });
    return;
  }

  // deferUpdate() + interaction.editReply() edits the panel through this click's own token, not
  // the /story add command's, which is dead once the panel has been open 15 minutes.
  await interaction.deferUpdate();

  try {
    const storyInput = {
      storyTitle: state.storyTitle,
      mode: state.storyMode,
      hideTurnThreads: state.storyTurnPrivacy,
      turnLength: state.turnLength,
      timeoutReminder: state.timeoutReminder,
      penName: state.penName,
      keepPrivate: state.keepPrivate,
      notificationPrefs: (state.notifications ?? 1) ? 'dm' : 'mention',
      delayHours: state.delayHours,
      delayWriters: state.delayWriters,
      orderType: state.orderType,
      showAuthors: state.showAuthors,
      maxWriters: state.maxWriters,
      rating: state.rating ?? 'NR',
      warnings: state.warnings?.length ? state.warnings.join(', ') : null,
      mainPairing: state.mainPairing || null,
      otherRelationships: state.otherRelationships || null,
      characters: state.characters || null,
      dynamic: state.dynamic || null,
      tags: state.tags || null,
      summary: state.summary || null,
      sceneBreakDivider: state.sceneBreakDivider || null,
      groundRules: state.groundRules?.length ? state.groundRules.join(',') : null
    };

    const result = await CreateStory(connection, interaction, storyInput);
    pendingStoryData.delete(interaction.user.id);

    if (result.success) {
      if (state.bunnyId) await takeBunnyOffList(connection, interaction, state.bunnyId, result.storyId, state.storyTitle);
      await interaction.editReply(finalMessage(result.message));
    } else {
      await interaction.editReply(finalMessage(result.error));
    }
  } catch (error) {
    log(`Error creating story: ${error?.stack ?? error}`, { show: true, guildName: interaction?.guild?.name });
    await interaction.editReply(finalMessage(await getConfigValue(connection, 'txtStoryCreationError', interaction.guild.id)));
  }
}
