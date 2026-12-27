const { MessageFlags } = require("discord.js");
const serverSettings = require("../tools/SettingsSchema");

const {
  InteractionHandler,
  InteractionHandlerTypes,
} = require("@sapphire/framework");

class MenuHandler extends InteractionHandler {
    constructor(ctx, options) {
      super(ctx, {
        ...options,
        interactionHandlerType: InteractionHandlerTypes.SelectMenu
      });
    }

    parse(interaction) {
      if (!interaction.customId.startsWith('rm-')) return this.none();

      return this.some();
    }

    /**
     * @param {import("discord.js").StringSelectMenuInteraction} interaction
     */
    async run(interaction) {
        const mid = interaction.customId.trim().split('-')[1];

        const serverdb = await serverSettings.findById(interaction.guild.id).cacheQuery();
        const roledb = serverdb?.rolesMenu?.find(r => r.id == mid);
        if (!roledb) return interaction.reply({ content: `${this.container.emojis.error} This role menu doesn't exist anymore.`, flags: MessageFlags.Ephemeral });

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        // Only roles that are in the menu now count. A message posted before the menu
        // was changed can still offer a role that has since been taken out of it.
        const menuRoles = new Set(roledb.roles.map(r => r.role));
        const picked = interaction.values.filter(id => menuRoles.has(id));
        const has = (id) => interaction.member.roles.cache.has(id);

        let add;
        let remove;
        if (roledb.menutype == 'multi') {
            // Picking a role you have takes it away; picking one you don't gives it.
            add = picked.filter(id => !has(id));
            remove = picked.filter(id => has(id));
        }
        else {
            // One role at a time: picking your current role takes it away.
            const choice = picked[0];
            const alreadyPicked = choice && has(choice);
            add = choice && !alreadyPicked ? [choice] : [];
            remove = [...menuRoles].filter(id => has(id) && (alreadyPicked || id !== choice));
        }

        // Resets the menu so the same option can be picked again.
        await interaction.message.edit({ components: interaction.message.components }).catch(() => undefined);

        try {
            if (remove.length) await interaction.member.roles.remove(remove, `Role menu`);
            if (add.length) await interaction.member.roles.add(add, `Role menu`);
            return interaction.followUp({ content: `${this.container.emojis.success} Updated your roles successfully.`, flags: MessageFlags.Ephemeral });
        }
        catch (e) {
            return interaction.followUp({ content: `${this.container.emojis.error} Role assignment failed. ${e.message ?? e}`, flags: MessageFlags.Ephemeral });
        }
    }
}

module.exports = {
  MenuHandler
};