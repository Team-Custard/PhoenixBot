const {
  InteractionHandler,
  InteractionHandlerTypes,
} = require("@sapphire/framework");
const {
  ModalBuilder,
  ActionRowBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require("discord.js");

const codes = require("../tools/verificationCodes");

class MenuHandler extends InteractionHandler {
  constructor(ctx, options) {
    super(ctx, {
      ...options,
      interactionHandlerType: InteractionHandlerTypes.Button,
    });
  }

  parse(interaction) {
    if (interaction.customId !== "verify") return this.none();

    return this.some();
  }

  async run(interaction) {
    const code = codes.issue(interaction.guildId, interaction.user.id);

    const modal = new ModalBuilder()
      .setCustomId("verifyModal")
      .setTitle("Verification");

    const inputRow = new ActionRowBuilder().addComponents(
      new TextInputBuilder()
        .setCustomId("verifyField")
        .setPlaceholder(code)
        .setMinLength(10)
        .setMaxLength(10)
        .setRequired(true)
        .setStyle(TextInputStyle.Short)
        .setLabel(`Enter code "${code}" to verify`),
    );
    modal.addComponents(inputRow);

    await interaction.showModal(modal);
  }
}

module.exports = {
  MenuHandler,
};
