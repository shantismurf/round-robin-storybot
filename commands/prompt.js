import { SlashCommandBuilder, MessageFlags, InteractionContextType } from 'discord.js';
import { getConfigValue, log } from '../utilities.js';
import { buildPromptMessage, parseTryAgainId, describePrompt } from '../story/_prompt.js';
import { handleFffApprovalButton } from '../story/_fffFetch.js';

// The description and choice names are registered with Discord before any config is read, so
// they are written here like every other command's (approved in the /prompt plan, 2026-12-09).
const data = new SlashCommandBuilder()
  .setName('prompt')
  .setDescription('Get a random writing prompt')
  // Guild only, like the other commands: the no-repeat history and the reply are per server.
  .setContexts(InteractionContextType.Guild)
  .addStringOption(o =>
    o.setName('type')
      .setDescription('What kind of prompt')
      .setRequired(false)
      .addChoices(
        { name: 'Short', value: 'short' },
        { name: 'Long', value: 'long' },
        { name: 'Dialog', value: 'dialog' },
        { name: 'FFF', value: 'fff' },
      ));

/** Logs and shows the generic error when a filter has nothing left to offer. */
async function replyNoPrompt(connection, interaction, filter) {
  log(`/prompt failed: no visible prompts for type ${filter} (user ${interaction.user.username} (${interaction.user.id}))`, { show: true, guildName: interaction.guild?.name });
  await interaction.reply({ content: await getConfigValue(connection, 'errProcessingRequest', interaction.guild.id), flags: MessageFlags.Ephemeral });
}

async function execute(connection, interaction) {
  const filter = interaction.options.getString('type') ?? 'all';
  log(`/prompt entry: user ${interaction.user.username} (${interaction.user.id}) type=${filter}`, { show: false, guildName: interaction.guild?.name });
  const result = await buildPromptMessage(connection, interaction.guild.id, filter, interaction.user.id);
  if (!result) return replyNoPrompt(connection, interaction, filter);
  await interaction.reply(result.payload);
  log(`/prompt given to ${interaction.user.username} (${interaction.user.id}), type=${filter}: ${describePrompt(result.row)}`, { show: true, guildName: interaction.guild?.name });
}

/**
 * Try again: the person who asked rerolls in place. Anyone else gets a fresh prompt of their own,
 * with the same filter, in a new message, so nobody's prompt is overwritten from under them.
 */
async function handleTryAgain(connection, interaction, { filter, askerId }) {
  const isAsker = String(interaction.user.id) === String(askerId);
  const result = await buildPromptMessage(connection, interaction.guild.id, filter, interaction.user.id);
  if (!result) return replyNoPrompt(connection, interaction, filter);
  if (isAsker) await interaction.update(result.payload);
  else await interaction.reply(result.payload);
  log(`/prompt Try again by ${interaction.user.username} (${interaction.user.id}), type=${filter}, ${isAsker ? 'rerolled in place' : 'new message'}: ${describePrompt(result.row)}`, { show: true, guildName: interaction.guild?.name });
}

async function handleButtonInteraction(connection, interaction) {
  if (interaction.customId.startsWith('prompt_fff_')) return handleFffApprovalButton(connection, interaction);
  const tryAgain = parseTryAgainId(interaction.customId);
  if (tryAgain) return handleTryAgain(connection, interaction, tryAgain);
  log(`Unhandled interaction: prompt button ${interaction.customId}`, { show: true, guildName: interaction.guild?.name });
}

export default { data, execute, handleButtonInteraction };
