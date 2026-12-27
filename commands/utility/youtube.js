const { ApplicationIntegrationType, InteractionContextType } = require("discord.js");
const { BucketScope } = require("@sapphire/framework");
const { PhoenixCommand } = require("../../tools/PhoenixCommand");
const { emoji } = require("../../tools/errorReporter");

const queryArg = { name: "query", type: "string", required: true, rest: true, maxLength: 200, description: "The search query" };

class YoutubeCommand extends PhoenixCommand {
  constructor(context, options) {
    super(context, {
      ...options,
      name: "youtube",
      aliases: ["yt"],
      description: "Searches YouTube for a video or channel.",
      examples: ["youtube never gonna give you up", "youtube channel heatproshop"],
      subcommands: [
        { name: "video", description: "Searches YouTube for a video", args: [queryArg], run: "searchVideo", default: true },
        { name: "channel", description: "Searches YouTube for a channel", args: [queryArg], run: "searchChannel" },
      ],
      slash: {
        integrationTypes: [ApplicationIntegrationType.GuildInstall, ApplicationIntegrationType.UserInstall],
        contexts: [InteractionContextType.BotDM, InteractionContextType.Guild, InteractionContextType.PrivateChannel],
      },
      guildOnly: false,
      cooldownDelay: 60_000,
      cooldownLimit: 6,
      cooldownScope: BucketScope.Guild,
      preconditions: ["module"],
    });
  }

  searchVideo(ctx, { query }) {
    return this.search(ctx, query, "video");
  }

  searchChannel(ctx, { query }) {
    return this.search(ctx, query, "channel");
  }

  async search(ctx, query, type) {
    await ctx.defer();
    const link = await searchYoutube(query, type).catch(() => null);
    if (!link) return ctx.reply(`${emoji("error")} Not found.`);
    return ctx.reply(link);
  }
}

/**
 * The link to the first YouTube Data API search result, or null.
 * @param {string} query
 * @param {"video"|"channel"} type
 */
async function searchYoutube(query, type) {
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.search = new URLSearchParams({ part: "snippet", maxResults: "1", type, q: query, key: process.env.googlekey ?? "" });
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return null;
  const item = (await res.json()).items?.[0];
  if (type === "channel") return item?.id?.channelId ? `https://www.youtube.com/channel/${item.id.channelId}` : null;
  return item?.id?.videoId ? `https://www.youtube.com/watch?v=${item.id.videoId}` : null;
}

module.exports = { YoutubeCommand };
