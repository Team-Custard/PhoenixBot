const { PhoenixCommand } = require("../../tools/PhoenixCommand");
const { SAVED_LIMIT, fromDiscordEmbed } = require("../../tools/embeds");
const serverSettings = require("../../tools/SettingsSchema");
const { PermissionFlagsBits, EmbedBuilder, Colors, ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, ModalBuilder, TextInputBuilder, TextInputStyle, MessageFlags } = require("discord.js");

class EmbedCommand extends PhoenixCommand {
  constructor(context, options) {
    super(context, {
      ...options,
      name: "embed",
      aliases: ["sendembed"],
      description: "Launches the interactive embed builder, which allows you to create embeds with the bot. Embeds can also be used as role menus.",
      cooldownDelay: 3_000,
      requiredClientPermissions: [PermissionFlagsBits.SendMessages],
      suggestedUserPermissions: [PermissionFlagsBits.ManageGuild],
      preconditions: ["module"]
    });
  }

  /**
   * @param {ChatInputCommandInteraction} interaction
   */
  async runEmbedBuilder(interaction) {
    const actionRowA = new ActionRowBuilder()
    .addComponents([
      new ButtonBuilder()
      .setCustomId('EmbedAuthor')
      .setStyle(ButtonStyle.Secondary)
      .setLabel("Author"),
      new ButtonBuilder()
      .setCustomId('EmbedTitle')
      .setStyle(ButtonStyle.Secondary)
      .setLabel("Title"),
      new ButtonBuilder()
      .setCustomId('EmbedFooter')
      .setStyle(ButtonStyle.Secondary)
      .setLabel("Footer"),
      new ButtonBuilder()
      .setCustomId('EmbedImages')
      .setStyle(ButtonStyle.Secondary)
      .setLabel("Images"),
    ]);
    const actionRowB = new ActionRowBuilder()
    .addComponents([
      new ButtonBuilder()
      .setCustomId('EmbedDescription')
      .setStyle(ButtonStyle.Secondary)
      .setLabel("Description"),
      new ButtonBuilder()
      .setCustomId('EmbedAddField')
      .setStyle(ButtonStyle.Secondary)
      .setLabel("Add Field"),
      new ButtonBuilder()
      .setCustomId('EmbedEditField')
      .setStyle(ButtonStyle.Secondary)
      .setLabel("Edit Field"),
      new ButtonBuilder()
      .setCustomId('EmbedRemoveField')
      .setStyle(ButtonStyle.Secondary)
      .setLabel("Remove Field"),
    ]);
    const actionRowC = new ActionRowBuilder()
    .addComponents([
      new ButtonBuilder()
      .setCustomId('EmbedSave')
      .setStyle(ButtonStyle.Success)
      .setLabel("Save Embed"),
      new ButtonBuilder()
      .setCustomId('EmbedLoad')
      .setStyle(ButtonStyle.Danger)
      .setLabel("Load Embed"),
      new ButtonBuilder()
      .setCustomId('EmbedDelete')
      .setStyle(ButtonStyle.Danger)
      .setLabel("Delete Embed"),
      new ButtonBuilder()
      .setCustomId('EmbedList')
      .setStyle(ButtonStyle.Primary)
      .setLabel("List all Embeds"),
      new ButtonBuilder()
      .setCustomId('EmbedSend')
      .setStyle(ButtonStyle.Primary)
      .setLabel("Finish and Send"),
    ]);

    const embed = new EmbedBuilder()
    .setTitle("Welcome to the embed builder")
    .setThumbnail("https://cdn.discordapp.com/emojis/1314111973197086720.png?size=1024")
    .setDescription("Welcome, this is the sample embed. The embed builder allows you to easily make embeds and send them with the bot. You can save up to 15 embeds for free, and 100 with plus. You have two hours to edit your embed before the prompt times out.")
    .setColor(Colors.Orange);

    // Links with placeholders ({{avatar}}, {{servericon}}...) aren't real links yet, so the
    // preview shows them filled in for you and the originals are kept here for saving.
    const { contextFrom, renderEmbed, renderUrl } = require("../../tools/placeholders");
    const previewCtx = contextFrom({ member: interaction.member, channel: interaction.channel });
    const rawUrls = {};
    const link = (key, value) => {
      if (value && /\{\{\s*[\w.]+\s*\}\}/.test(value)) {
        rawUrls[key] = value;
        return renderUrl(value, previewCtx);
      }
      delete rawUrls[key];
      return value || null;
    };
    const shownUrl = (key, value) => rawUrls[key] ?? value ?? "";
    const withRawUrls = (data) => {
      for (const [key, value] of Object.entries(rawUrls)) {
        const [a, b] = key.split(".");
        if (b) data[a] = { ...(data[a] ?? {}), [b]: value };
        else data[a] = value;
      }
      return data;
    };

    interaction.reply({ embeds: [embed], components: [actionRowA, actionRowB, actionRowC], flags: MessageFlags.Ephemeral });
    const message = await interaction.fetchReply();
    const collector = message.createMessageComponentCollector({ filter: (i) => i.user.id == interaction.user.id, componentType: ComponentType.Button, time: 7_200_000 });

    collector.on("collect", async (collected) => {
      if (collected.customId == "EmbedAuthor") {
        const modal = new ModalBuilder()
        .setCustomId("ModalEmbedAuthor")
        .setTitle("Embed Builder")
        .addComponents([
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalAuthorNameField")
            .setLabel("Author name")
            .setMaxLength(256)
            .setStyle(TextInputStyle.Short)
            .setValue(embed.data.author?.name ?? "")
            .setRequired(false)
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalAuthorImageField")
            .setLabel("Author image")
            .setMaxLength(256)
            .setStyle(TextInputStyle.Short)
            .setValue(shownUrl("author.icon_url", embed.data.author?.icon_url))
            .setRequired(false)
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalAuthorUrlField")
            .setLabel("Author url link")
            .setMaxLength(256)
            .setStyle(TextInputStyle.Short)
            .setValue(shownUrl("author.url", embed.data.author?.url))
            .setRequired(false)
          ),
        ]);
        try {
          await collected.showModal(modal);
          const modalResponse = await collected.awaitModalSubmit({ filter: (i) => (i.customId == "ModalEmbedAuthor" && i.user.id == interaction.user.id), time: 900_000 });
          embed.setAuthor({ name: modalResponse.fields.getTextInputValue("ModalAuthorNameField") || null, iconURL: link("author.icon_url", modalResponse.fields.getTextInputValue("ModalAuthorImageField")), url: link("author.url", modalResponse.fields.getTextInputValue("ModalAuthorUrlField")) });
          await modalResponse.deferUpdate();
          await interaction.editReply({ embeds: [embed], components: [actionRowA, actionRowB, actionRowC] });
        }
        catch (err) {
          console.error('Error executing author embed. ', err);
          interaction.followUp({ content: `${this.container.emojis.error} ${err}`, flags: MessageFlags.Ephemeral });
        }
      }
      if (collected.customId == "EmbedTitle") {
        const modal = new ModalBuilder()
        .setCustomId("ModalEmbedTitle")
        .setTitle("Embed Builder")
        .addComponents([
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalTitleField")
            .setLabel("Title")
            .setMaxLength(256)
            .setStyle(TextInputStyle.Short)
            .setValue(embed.data.title ?? "")
            .setRequired(false)
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalURLField")
            .setLabel("URL")
            .setMaxLength(256)
            .setStyle(TextInputStyle.Short)
            .setValue(shownUrl("url", embed.data.url))
            .setRequired(false)
          ),
        ]);
        try {
          await collected.showModal(modal);
          const modalResponse = await collected.awaitModalSubmit({ filter: (i) => (i.customId == "ModalEmbedTitle" && i.user.id == interaction.user.id), time: 900_000 });
          embed.setTitle(modalResponse.fields.getTextInputValue("ModalTitleField") || null).setURL(link("url", modalResponse.fields.getTextInputValue("ModalURLField")));
          await modalResponse.deferUpdate();
          await interaction.editReply({ embeds: [embed], components: [actionRowA, actionRowB, actionRowC] });
        }
        catch (err) {
          console.error('Error executing title embed. ', err);
          interaction.followUp({ content: `${this.container.emojis.error} ${err}`, flags: MessageFlags.Ephemeral });
        }
      }
      if (collected.customId == "EmbedFooter") {
        const modal = new ModalBuilder()
        .setCustomId("ModalEmbedFooter")
        .setTitle("Embed Builder")
        .addComponents([
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalFooterTextField")
            .setLabel("Footer text")
            .setMaxLength(2048)
            .setStyle(TextInputStyle.Short)
            .setValue(embed.data.footer?.text ?? "")
            .setRequired(false)
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalFooterImageField")
            .setLabel("Footer image")
            .setMaxLength(256)
            .setStyle(TextInputStyle.Short)
            .setValue(shownUrl("footer.icon_url", embed.data.footer?.icon_url))
            .setRequired(false)
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalTimestampField")
            .setLabel("Timestamp")
            .setMaxLength(256)
            .setStyle(TextInputStyle.Short)
            .setValue(embed.data.timestamp ?? "")
            .setRequired(false)
          ),
        ]);
        try {
          await collected.showModal(modal);
          const modalResponse = await collected.awaitModalSubmit({ filter: (i) => (i.customId == "ModalEmbedFooter" && i.user.id == interaction.user.id), time: 900_000 });
          embed.setFooter({ text: modalResponse.fields.getTextInputValue("ModalFooterTextField") || null, iconURL: link("footer.icon_url", modalResponse.fields.getTextInputValue("ModalFooterImageField")) }).setTimestamp(modalResponse.fields.getTextInputValue("ModalTimestampField") ? new Date(modalResponse.fields.getTextInputValue("ModalTimestampField")) : null);
          await modalResponse.deferUpdate();
          await interaction.editReply({ embeds: [embed], components: [actionRowA, actionRowB, actionRowC] });
        }
        catch (err) {
          console.error('Error executing footer embed. ', err);
          interaction.followUp({ content: `${this.container.emojis.error} ${err}`, flags: MessageFlags.Ephemeral });
        }
      }
      if (collected.customId == "EmbedImages") {
        const modal = new ModalBuilder()
        .setCustomId("ModalEmbedImage")
        .setTitle("Embed Builder")
        .addComponents([
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalThumbnailField")
            .setLabel("Thumbnail")
            .setMaxLength(256)
            .setStyle(TextInputStyle.Short)
            .setValue(shownUrl("thumbnail", embed.data.thumbnail?.url))
            .setRequired(false)
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalImageField")
            .setLabel("Image")
            .setMaxLength(256)
            .setStyle(TextInputStyle.Short)
            .setValue(shownUrl("image", embed.data.image?.url))
            .setRequired(false)
          ),
        ]);
        try {
          await collected.showModal(modal);
          const modalResponse = await collected.awaitModalSubmit({ filter: (i) => (i.customId == "ModalEmbedImage" && i.user.id == interaction.user.id), time: 900_000 });
          embed.setThumbnail(link("thumbnail", modalResponse.fields.getTextInputValue("ModalThumbnailField"))).setImage(link("image", modalResponse.fields.getTextInputValue("ModalImageField")));
          await modalResponse.deferUpdate();
          await interaction.editReply({ embeds: [embed], components: [actionRowA, actionRowB, actionRowC] });
        }
        catch (err) {
          console.error('Error executing images embed. ', err);
          interaction.followUp({ content: `${this.container.emojis.error} ${err}`, flags: MessageFlags.Ephemeral });
        }
      }
      if (collected.customId == "EmbedDescription") {
        const modal = new ModalBuilder()
        .setCustomId("ModalDescription")
        .setTitle("Embed Builder")
        .addComponents([
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalDescriptionField")
            .setLabel("Description")
            .setMaxLength(4000)
            .setStyle(TextInputStyle.Paragraph)
            .setValue(embed.data.description ?? "")
            .setRequired(false)
          ),
        ]);
        try {
          await collected.showModal(modal);
          const modalResponse = await collected.awaitModalSubmit({ filter: (i) => (i.customId == "ModalDescription" && i.user.id == interaction.user.id), time: 900_000 });
          embed.setDescription(modalResponse.fields.getTextInputValue("ModalDescriptionField") || null);
          await modalResponse.deferUpdate();
          await interaction.editReply({ embeds: [embed], components: [actionRowA, actionRowB, actionRowC] });
        }
        catch (err) {
          console.error('Error executing description embed. ', err);
          interaction.followUp({ content: `${this.container.emojis.error} ${err}`, flags: MessageFlags.Ephemeral });
        }
      }
      if (collected.customId == "EmbedAddField") {
        if (embed.data.fields?.length == 12) return collected.reply({ flags: MessageFlags.Ephemeral, content: `Too many fields! You can only have up to 12 fields.` });
        const modal = new ModalBuilder()
        .setCustomId("ModalAddField")
        .setTitle("Embed Builder")
        .addComponents([
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalFieldNameField")
            .setLabel("Field name")
            .setMaxLength(256)
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalFieldValueField")
            .setLabel("Field value")
            .setMaxLength(1024)
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalFieldInlineField")
            .setLabel("Inline (true/false)")
            .setMaxLength(5)
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
          ),
        ]);
        try {
          await collected.showModal(modal);
          const modalResponse = await collected.awaitModalSubmit({ filter: (i) => (i.customId == "ModalAddField" && i.user.id == interaction.user.id), time: 900_000 });
          embed.addFields([
            { name: modalResponse.fields.getTextInputValue("ModalFieldNameField"), value: modalResponse.fields.getTextInputValue("ModalFieldValueField"), inline: modalResponse.fields.getTextInputValue("ModalFieldInlineField") == "true" ? true : false }
          ]);
          await modalResponse.deferUpdate();
          await interaction.editReply({ embeds: [embed], components: [actionRowA, actionRowB, actionRowC] });
        }
        catch (err) {
          console.error('Error executing add field embed. ', err);
          interaction.followUp({ content: `${this.container.emojis.error} ${err}`, flags: MessageFlags.Ephemeral });
        }
      }
      if (collected.customId == "EmbedEditField") {
        const modal = new ModalBuilder()
        .setCustomId("ModalEditField")
        .setTitle("Embed Builder")
        .addComponents([
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalFieldIndexField")
            .setLabel("Field index (0-11)")
            .setMaxLength(2)
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalFieldNameField")
            .setLabel("Field name")
            .setMaxLength(256)
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalFieldValueField")
            .setLabel("Field value")
            .setMaxLength(1024)
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
          ),
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalFieldInlineField")
            .setLabel("Inline (true/false)")
            .setMaxLength(5)
            .setStyle(TextInputStyle.Short)
            .setRequired(false)
          ),
        ]);
        try {
          await collected.showModal(modal);
          const modalResponse = await collected.awaitModalSubmit({ filter: (i) => (i.customId == "ModalEditField" && i.user.id == interaction.user.id), time: 900_000 });
          if (!embed.data.fields.at(new Number(modalResponse.fields.getTextInputValue("ModalFieldIndexField")))) return interaction.reply('Invalid field value');
          embed.data.fields.at(new Number(modalResponse.fields.getTextInputValue("ModalFieldIndexField")))
          .name = modalResponse.fields.getTextInputValue("ModalFieldNameField");
          embed.data.fields.at(new Number(modalResponse.fields.getTextInputValue("ModalFieldIndexField")))
          .value = modalResponse.fields.getTextInputValue("ModalFieldValueField");
          embed.data.fields.at(new Number(modalResponse.fields.getTextInputValue("ModalFieldIndexField")))
          .inline = modalResponse.fields.getTextInputValue("ModalFieldInlineField") == "true" ? true : false;

          await modalResponse.deferUpdate();
          await interaction.editReply({ embeds: [embed], components: [actionRowA, actionRowB, actionRowC] });
        }
        catch (err) {
          console.error('Error executing edit field embed. ', err);
          interaction.followUp({ content: `${this.container.emojis.error} ${err}`, flags: MessageFlags.Ephemeral });
        }
      }
      if (collected.customId == "EmbedRemoveField") {
        const modal = new ModalBuilder()
        .setCustomId("ModalRemoveField")
        .setTitle("Embed Builder")
        .addComponents([
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalFieldIndexField")
            .setLabel("Field index (0-11)")
            .setMaxLength(2)
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
          )
        ]);
        try {
          await collected.showModal(modal);
          const modalResponse = await collected.awaitModalSubmit({ filter: (i) => (i.customId == "ModalRemoveField" && i.user.id == interaction.user.id), time: 900_000 });
          if (!embed.data.fields.at(new Number(modalResponse.fields.getTextInputValue("ModalFieldIndexField")))) return interaction.reply('Invalid field value');
          embed.data.fields.splice(new Number(modalResponse.fields.getTextInputValue("ModalFieldIndexField")), 1);

          await modalResponse.deferUpdate();
          await interaction.editReply({ embeds: [embed], components: [actionRowA, actionRowB, actionRowC] });
        }
        catch (err) {
          console.error('Error executing delete field embed. ', err);
          interaction.followUp({ content: `${this.container.emojis.error} ${err}`, flags: MessageFlags.Ephemeral });
        }
      }
      if (collected.customId == "EmbedSave") {
        const modal = new ModalBuilder()
        .setCustomId("ModalSave")
        .setTitle("Embed Builder")
        .addComponents([
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalNameField")
            .setLabel("Embed name")
            .setMaxLength(15)
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
          )
        ]);
        try {
          await collected.showModal(modal);
          const modalResponse = await collected.awaitModalSubmit({ filter: (i) => (i.customId == "ModalSave" && i.user.id == interaction.user.id), time: 900_000 });
          await modalResponse.deferReply({ flags: MessageFlags.Ephemeral });
          const db = await serverSettings.findById(interaction.guild.id).cacheQuery();
          const name = modalResponse.fields.getTextInputValue("ModalNameField");
          const existing = db.embeds.findIndex(e => e.name == name);
          const premiumCheck = await require("../../tools/premiumCheck")(interaction.guild);
          const limit = premiumCheck ? SAVED_LIMIT.premium : SAVED_LIMIT.free;
          if (existing === -1 && db.embeds.length >= limit) {
            return modalResponse.followUp({ content: `Too many embeds. You can save up to ${SAVED_LIMIT.free} embeds, ${SAVED_LIMIT.premium} with Plus.`, flags: MessageFlags.Ephemeral });
          }
          // fromDiscordEmbed turns the builder's ISO timestamp into the number the
          // database expects; saving used to fail whenever a timestamp was set.
          const saved = { name, data: withRawUrls(fromDiscordEmbed(embed.toJSON())) };
          if (existing === -1) db.embeds.push(saved);
          else db.embeds[existing] = saved;
          await db.save();
          modalResponse.followUp({ content: `${existing === -1 ? "Saved" : "Updated"}! There's now ${db.embeds.length} / ${limit} embeds.`, flags: MessageFlags.Ephemeral });
        }
        catch (err) {
          console.error('Error executing delete field embed. ', err);
          interaction.followUp({ content: `${this.container.emojis.error} ${err}`, flags: MessageFlags.Ephemeral });
        }
      }
      if (collected.customId == "EmbedLoad") {
        const modal = new ModalBuilder()
        .setCustomId("ModalLoad")
        .setTitle("Embed Builder")
        .addComponents([
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalNameField")
            .setLabel("Embed name")
            .setMaxLength(15)
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
          )
        ]);
        try {
          await collected.showModal(modal);
          const modalResponse = await collected.awaitModalSubmit({ filter: (i) => (i.customId == "ModalLoad" && i.user.id == interaction.user.id), time: 900_000 });
          await modalResponse.deferReply({ flags: MessageFlags.Ephemeral });
          const db = await serverSettings.findById(interaction.guild.id).cacheQuery();
          const embeddb = db.embeds.find(e => e.name == modalResponse.fields.getTextInputValue("ModalNameField"));
          if (embeddb) {
            embed
            .setAuthor({
              name: embeddb.data.author?.name || null,
              iconURL: link("author.icon_url", embeddb.data.author?.icon_url),
              url: link("author.url", embeddb.data.author?.url)
            })
            .setTitle(embeddb.data.title || null)
            .setURL(link("url", embeddb.data.url))
            .setDescription(embeddb.data.description || null)
            .setThumbnail(link("thumbnail", embeddb.data.thumbnail))
            .setImage(link("image", embeddb.data.image))
            .setFields(embeddb.data.fields?.map(f => { return { name: f.name || `???`, value: f.value || `???`, inline: f.inline || false }; }) || [])
            .setFooter({
              text: embeddb.data.footer?.text || null,
              iconURL: link("footer.icon_url", embeddb.data.footer?.icon_url)
            })
            .setTimestamp(embeddb.data.timestamp || null)
            .setColor(embeddb.data.color ?? Colors.Orange);
            modalResponse.followUp({ content: `Embed loaded.`, flags: MessageFlags.Ephemeral });
            await interaction.editReply({ embeds: [embed], components: [actionRowA, actionRowB, actionRowC] });
        }
 else {modalResponse.followUp({ content: `That embed doesn't exist.`, flags: MessageFlags.Ephemeral });}
        }
        catch (err) {
          console.error('Error executing delete field embed. ', err);
          interaction.followUp({ content: `${this.container.emojis.error} ${err}`, flags: MessageFlags.Ephemeral });
        }
      }
      if (collected.customId == "EmbedDelete") {
        const modal = new ModalBuilder()
        .setCustomId("ModalDelete")
        .setTitle("Embed Builder")
        .addComponents([
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
            .setCustomId("ModalNameField")
            .setLabel("Embed name")
            .setMaxLength(15)
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
          )
        ]);
        try {
          await collected.showModal(modal);
          const modalResponse = await collected.awaitModalSubmit({ filter: (i) => (i.customId == "ModalDelete" && i.user.id == interaction.user.id), time: 900_000 });
          await modalResponse.deferReply({ flags: MessageFlags.Ephemeral });
          const db = await serverSettings.findById(interaction.guild.id).cacheQuery();
          const embeddb = db.embeds.find(e => e.name == modalResponse.fields.getTextInputValue("ModalNameField"));
          const { embedUsers, describeUsers } = require("../../tools/embeds");
          const users = embeddb ? embedUsers(db, embeddb.name) : [];
          if (users.length) {
            return modalResponse.followUp({ content: `${this.container.emojis.error} That embed is used by ${describeUsers(users)}. Remove it from those on the dashboard first.`, flags: MessageFlags.Ephemeral });
          }
          if (embeddb) {
            db.embeds.splice(db.embeds.findIndex(e => e.name == modalResponse.fields.getTextInputValue("ModalNameField")), 1);
            // This used to never save, so deleted embeds came back.
            await db.save();
            const premiumCheck = await require("../../tools/premiumCheck")(interaction.guild);
            modalResponse.followUp({ content: `Deleted. There's now ${db.embeds.length} / ${premiumCheck ? SAVED_LIMIT.premium : SAVED_LIMIT.free} embeds.`, flags: MessageFlags.Ephemeral });
        }
 else {modalResponse.followUp({ content: `That embed doesn't exist.`, flags: MessageFlags.Ephemeral });}
        }
        catch (err) {
          console.error('Error executing delete field embed. ', err);
          interaction.followUp({ content: `${this.container.emojis.error} ${err}`, flags: MessageFlags.Ephemeral });
        }
      }
      if (collected.customId == "EmbedList") {
        try {
          const db = await serverSettings.findById(interaction.guild.id).cacheQuery();
          const premiumCheck = await require("../../tools/premiumCheck")(interaction.guild);
          await collected.reply({ content: `There are ${db.embeds.length} / ${premiumCheck ? SAVED_LIMIT.premium : SAVED_LIMIT.free} embeds registered in this server.\n\n### Embeds:\n${db.embeds.map(e => `\`${e.name}\``)}`, flags: MessageFlags.Ephemeral });
        }
        catch (err) {
          console.error('Error executing delete field embed. ', err);
          interaction.followUp({ content: `${this.container.emojis.error} ${err}`, flags: MessageFlags.Ephemeral });
        }
      }

      if (collected.customId == "EmbedSend") {
        // Fill in placeholders like {{mention}} or {{servericon}} for whoever sends it.
        const { toDiscordEmbed, isEmptyEmbed } = require("../../tools/embeds");
        const filled = renderEmbed(withRawUrls(fromDiscordEmbed(embed.toJSON())), previewCtx);
        if (isEmptyEmbed(filled)) {
          return collected.reply({ content: `${this.container.emojis.error} The embed is empty once its placeholders are filled in.`, flags: MessageFlags.Ephemeral });
        }
        await message.channel.send({ embeds: [toDiscordEmbed(filled)], allowedMentions: { parse: [] } }).then(async () => {
          await collector.dispose(interaction);
          await interaction.deleteReply();
        })
        .catch((err) => {
          console.error('Error executing send embed. ', err);
          interaction.followUp({ content: `${this.container.emojis.error} ${err}`, flags: MessageFlags.Ephemeral });
        });
      }
    });
  }

  /**
   * Slash commands open the builder right away. Prefix commands can't open forms
   * (Discord only allows that from an interaction), so they get a Start button first.
   * @param {import("../../tools/CommandContext").CommandContext} ctx
   */
  async run(ctx) {
    if (ctx.isSlash) return this.runEmbedBuilder(ctx.interaction);
    return this.startFromMessage(ctx.message);
  }

  /**
   * @param {Message} message
   */
  async startFromMessage(message) {
    const msg = await message.reply({ embeds: [{
      title: 'Embed Builder',
      description: 'Press the button below to launch the embed builder.',
      footer: {
        text: 'Prompt times out in 15 seconds'
      },
      color: Colors.Orange
    }], components: [
      new ActionRowBuilder()
      .addComponents(
        new ButtonBuilder()
        .setCustomId(`EmbedBuilder`)
        .setLabel('Start')
        .setStyle(ButtonStyle.Secondary)
      )
    ] });
    await msg.awaitMessageComponent({ filter: (i) => (i.customId == "EmbedBuilder" && i.user.id == message.author.id), time: 15_000 })
    .then((interaction) => {
      this.runEmbedBuilder(interaction);
      msg.edit({ embeds: [{
        title: 'Embed Builder',
        description: 'Press the button below to launch the embed builder.',
        footer: {
          text: 'You clicked it :D'
        },
        color: Colors.Orange
      }], components: [
        new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
          .setCustomId(`EmbedBuilder`)
          .setLabel('Start')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true)
        )
      ] });
    })
    .catch(() => {
      msg.edit({ embeds: [{
        title: 'Embed Builder',
        description: 'Press the button below to launch the embed builder.',
        footer: {
          text: 'Timed out'
        },
        color: Colors.Orange
      }], components: [
        new ActionRowBuilder()
        .addComponents(
          new ButtonBuilder()
          .setCustomId(`EmbedBuilder`)
          .setLabel('Start')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true)
        )
      ] });
    });
  }
}
module.exports = {
  EmbedCommand,
};
