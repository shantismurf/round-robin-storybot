import { SlashCommandBuilder, MessageFlags, InteractionContextType } from 'discord.js';
import { getConfigValue, log, checkIsAdmin, replyValidationError, replyActionFailed } from '../utilities.js';
import {
  BUNNY_CONFIG_KEYS, buildBunnyPanel, buildBunnyModal, buildDeleteConfirm, buildBunnySummary, bunnyPreview,
  validateBunnyInput, canEditBunny, listOpenBunnies, getOpenBunny, insertBunny, updateBunny, deleteBunny,
} from '../story/_plotBunny.js';
import { handleAddStory } from '../story/add.js';

// The description is registered with Discord before any config is read, so it is written here
// like every other command's (approved in the plot bunny wording doc, 2026-12-12).
const data = new SlashCommandBuilder()
  .setName('bunny')
  .setDescription('Browse and save plot bunnies for future stories')
  .setContexts(InteractionContextType.Guild);

const who = interaction => `${interaction.user.username} (${interaction.user.id})`;
const guildName = interaction => ({ guildName: interaction.guild?.name });
const loadCfg = (connection, interaction) => getConfigValue(connection, BUNNY_CONFIG_KEYS, interaction.guild.id);

/** The panel for this user, freshly read from the table. */
async function panelPayload(connection, interaction, cfg, page, notice = null) {
  const [bunnies, isAdmin] = await Promise.all([
    listOpenBunnies(connection, interaction.guild.id),
    checkIsAdmin(connection, interaction, interaction.guild.id),
  ]);
  return buildBunnyPanel(cfg, bunnies, { page, userId: interaction.user.id, isAdmin, notice });
}

/** The display name stored with a new bunny, so the list keeps a name after someone leaves. */
const displayName = interaction => interaction.member?.displayName || interaction.user.globalName || interaction.user.username;

async function execute(connection, interaction) {
  log(`/bunny entry: user ${who(interaction)}`, { show: false, ...guildName(interaction) });
  const cfg = await loadCfg(connection, interaction);
  const payload = await panelPayload(connection, interaction, cfg, 0);
  await interaction.reply({ ...payload, flags: payload.flags | MessageFlags.Ephemeral });
}

/** The right-click "Save as plot bunny" item lands here (commands/bunnySave.js). */
export async function showSaveFromMessageModal(connection, interaction) {
  const link = interaction.targetMessage?.url ?? null;
  log(`Save as plot bunny entry: user ${who(interaction)} message ${interaction.targetMessage?.id}`, { show: false, ...guildName(interaction) });
  const cfg = await loadCfg(connection, interaction);
  await interaction.showModal(buildBunnyModal(cfg, { customId: 'bunny_save_modal', link }));
}

/** Validates the modal's two boxes. Shows the problem and returns null when they don't pass. */
async function readModalInput(connection, interaction, cfg) {
  const idea = interaction.fields.getTextInputValue('bunny_idea');
  const link = interaction.fields.getTextInputValue('bunny_link');
  const result = validateBunnyInput(idea, link, interaction.guild.id);
  if (!result.ok) {
    await replyValidationError(connection, interaction, cfg[result.errorKey], `field=bunny reason=${result.errorKey} link="${link}"`);
    return null;
  }
  return result;
}

async function handleAddSubmit(connection, interaction, cfg, { page, fromPanel }) {
  const input = await readModalInput(connection, interaction, cfg);
  if (!input) return;
  const bunnyId = await insertBunny(connection, {
    guildId: interaction.guild.id, ideaText: input.ideaText, messageUrl: input.messageUrl,
    addedBy: interaction.user.id, addedByName: displayName(interaction),
  });
  log(`Plot bunny ${bunnyId} added by ${who(interaction)}${fromPanel ? '' : ' from a message'}${input.messageUrl ? ' with a link' : ''}`, { show: true, ...guildName(interaction) });
  // Newest bunnies sit at the top, so page 0 shows the one just saved.
  const payload = await panelPayload(connection, interaction, cfg, 0, cfg.txtBunnyAdded);
  if (fromPanel && interaction.isFromMessage()) await interaction.update(payload);
  else await interaction.reply({ ...payload, flags: payload.flags | MessageFlags.Ephemeral });
  if (fromPanel) log(`bunny add: panel refreshed at page 0 (was ${page})`, { show: false, ...guildName(interaction) });
}

async function handleEditSubmit(connection, interaction, cfg, bunnyId, page) {
  const bunny = await getOpenBunny(connection, interaction.guild.id, bunnyId);
  if (!bunny) {
    log(`Plot bunny ${bunnyId} edit by ${who(interaction)}: already gone (deleted or used meanwhile)`, { show: true, ...guildName(interaction) });
    return interaction.update(await panelPayload(connection, interaction, cfg, page, cfg.txtBunnyNotFound));
  }
  const isAdmin = await checkIsAdmin(connection, interaction, interaction.guild.id);
  if (!canEditBunny(bunny, interaction.user.id, isAdmin)) {
    log(`Plot bunny ${bunnyId} edit rejected: ${who(interaction)} is not its adder or a Story Admin`, { show: true, ...guildName(interaction) });
    return replyActionFailed(interaction, cfg.txtActionFailed);
  }
  if (interaction.fields.getCheckbox('bunny_delete')) {
    log(`Plot bunny ${bunnyId} delete asked by ${who(interaction)}, awaiting confirmation`, { show: false, ...guildName(interaction) });
    return interaction.update(buildDeleteConfirm(cfg, bunny, page));
  }
  const input = await readModalInput(connection, interaction, cfg);
  if (!input) return;
  const changed = await updateBunny(connection, {
    guildId: interaction.guild.id, bunnyId, ideaText: input.ideaText, messageUrl: input.messageUrl, updatedBy: interaction.user.id,
  });
  const byAdmin = String(bunny.added_by) !== String(interaction.user.id);
  log(`Plot bunny ${bunnyId} edited by ${who(interaction)}${byAdmin ? ' as Story Admin' : ''} (rows ${changed})`, { show: true, ...guildName(interaction) });
  await interaction.update(await panelPayload(connection, interaction, cfg, page, changed ? cfg.txtBunnyUpdated : cfg.txtBunnyNotFound));
}

async function handleModalSubmit(connection, interaction) {
  const id = interaction.customId;
  const cfg = await loadCfg(connection, interaction);
  try {
    if (id === 'bunny_save_modal') return await handleAddSubmit(connection, interaction, cfg, { page: 0, fromPanel: false });
    let m = /^bunny_add_modal_(\d+)$/.exec(id);
    if (m) return await handleAddSubmit(connection, interaction, cfg, { page: Number(m[1]), fromPanel: true });
    m = /^bunny_edit_modal_(\d+)_(\d+)$/.exec(id);
    if (m) return await handleEditSubmit(connection, interaction, cfg, Number(m[1]), Number(m[2]));
    log(`Unhandled interaction: bunny modal ${id}`, { show: true, ...guildName(interaction) });
  } catch (error) {
    log(`bunny handleModalSubmit failed for ${id} user ${who(interaction)}: ${error?.stack ?? error}`, { show: true, ...guildName(interaction) });
    await replyActionFailed(interaction, cfg.txtActionFailed);
  }
}

async function handleDeleteConfirm(connection, interaction, cfg, bunnyId, page) {
  const bunny = await getOpenBunny(connection, interaction.guild.id, bunnyId);
  if (!bunny) {
    log(`Plot bunny ${bunnyId} delete by ${who(interaction)}: already gone (deleted or used meanwhile)`, { show: true, ...guildName(interaction) });
    return interaction.update(await panelPayload(connection, interaction, cfg, page, cfg.txtBunnyNotFound));
  }
  const isAdmin = await checkIsAdmin(connection, interaction, interaction.guild.id);
  if (!canEditBunny(bunny, interaction.user.id, isAdmin)) {
    log(`Plot bunny ${bunnyId} delete rejected: ${who(interaction)} is not its adder or a Story Admin`, { show: true, ...guildName(interaction) });
    return replyActionFailed(interaction, cfg.txtActionFailed);
  }
  await deleteBunny(connection, interaction.guild.id, bunnyId);
  const byAdmin = String(bunny.added_by) !== String(interaction.user.id);
  log(`Plot bunny ${bunnyId} deleted by ${who(interaction)}${byAdmin ? ' as Story Admin' : ''}: "${bunnyPreview(bunny, cfg)}"`, { show: true, ...guildName(interaction) });
  await interaction.update(await panelPayload(connection, interaction, cfg, page, cfg.txtBunnyDeleted));
}

async function handleButtonInteraction(connection, interaction) {
  const id = interaction.customId;
  const cfg = await loadCfg(connection, interaction);
  try {
    let m = /^bunny_add_(\d+)$/.exec(id);
    if (m) return await interaction.showModal(buildBunnyModal(cfg, { customId: `bunny_add_modal_${m[1]}` }));
    m = /^bunny_page_(\d+)$/.exec(id);
    if (m) return await interaction.update(await panelPayload(connection, interaction, cfg, Number(m[1])));
    m = /^bunny_delete_confirm_(\d+)_(\d+)$/.exec(id);
    if (m) return await handleDeleteConfirm(connection, interaction, cfg, Number(m[1]), Number(m[2]));
    m = /^bunny_delete_cancel_(\d+)$/.exec(id);
    if (m) return await interaction.update(await panelPayload(connection, interaction, cfg, Number(m[1]), cfg.txtActionCancelled));
    log(`Unhandled interaction: bunny button ${id}`, { show: true, ...guildName(interaction) });
  } catch (error) {
    log(`bunny handleButtonInteraction failed for ${id} user ${who(interaction)}: ${error?.stack ?? error}`, { show: true, ...guildName(interaction) });
    await replyActionFailed(interaction, cfg.txtActionFailed);
  }
}

async function handleSelectMenuInteraction(connection, interaction) {
  const id = interaction.customId;
  const bunnyId = Number(interaction.values?.[0]);
  const cfg = await loadCfg(connection, interaction);
  try {
    const m = /^bunny_(edit|start)_select_(\d+)$/.exec(id);
    if (!m) return log(`Unhandled interaction: bunny select ${id}`, { show: true, ...guildName(interaction) });
    const page = Number(m[2]);
    const bunny = await getOpenBunny(connection, interaction.guild.id, bunnyId);
    if (!bunny) {
      log(`Plot bunny ${bunnyId} ${m[1]} by ${who(interaction)}: already gone (deleted or used meanwhile)`, { show: true, ...guildName(interaction) });
      return await interaction.update(await panelPayload(connection, interaction, cfg, page, cfg.txtBunnyNotFound));
    }
    if (m[1] === 'edit') {
      log(`bunny edit select: user ${who(interaction)} bunny ${bunnyId}`, { show: false, ...guildName(interaction) });
      return await interaction.showModal(buildBunnyModal(cfg, { customId: `bunny_edit_modal_${bunnyId}_${page}`, bunny }));
    }
    log(`Plot bunny ${bunnyId}: ${who(interaction)} opened /story add from it`, { show: true, ...guildName(interaction) });
    await handleAddStory(connection, interaction, { summary: buildBunnySummary(bunny, cfg), bunnyId });
  } catch (error) {
    log(`bunny handleSelectMenuInteraction failed for ${id} bunny ${bunnyId} user ${who(interaction)}: ${error?.stack ?? error}`, { show: true, ...guildName(interaction) });
    await replyActionFailed(interaction, cfg.txtActionFailed);
  }
}

export default { data, execute, handleModalSubmit, handleButtonInteraction, handleSelectMenuInteraction };
