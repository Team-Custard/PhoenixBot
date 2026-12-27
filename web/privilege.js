// What the person using the dashboard may hand out through Phoenix in a server.
//
// The dashboard only needs Manage Server, but in Discord that permission doesn't let
// someone give out roles, ban people or post where they can't. So Phoenix doesn't
// either, the same way Discord's own role rules work:
// - roles they set up to be handed out (role menus, verification, level rewards...)
//   must be below their own highest role and carry no permission they don't have;
// - commands they let other roles use (permission overrides) must be ones they could
//   use themselves;
// - messages Phoenix posts for them go only to channels where they can post.
// The server owner and administrators can do anything. Settings that were already
// there (set up by someone else) can stay when someone saves the page.
const { PermissionFlagsBits } = require("discord.js");
const discord = require("./discord");

const ALL = (1n << 64n) - 1n;

/**
 * @param {string} guildId
 * @param {{ owner?: boolean, permissions?: string }} oauthGuild The server from the user's own server list.
 * @param {string} userId
 * @param {Map<string, { id: string, position: number, permissions: string }>} roles
 */
async function actorFor(guildId, oauthGuild, userId, roles) {
  const permissions = BigInt(oauthGuild?.permissions ?? 0);
  if (oauthGuild?.owner || (permissions & PermissionFlagsBits.Administrator) !== 0n) {
    return { unrestricted: true, userId, permissions: ALL, topPosition: Infinity, roleIds: new Set() };
  }
  const member = await discord.getMember(guildId, userId);
  const roleIds = new Set(member?.roles ?? []);
  const topPosition = Math.max(0, ...[...roleIds].map((id) => roles.get(id)?.position ?? 0));
  return { unrestricted: false, userId, permissions, topPosition, roleIds };
}

/** Why this person can't set up a role to be handed out, or null if they can. */
function roleProblem(actor, role) {
  if (!actor || actor.unrestricted) return null;
  if (role.position >= actor.topPosition) {
    return `@${role.name} is at or above your highest role, so you can't set it up to be given out.`;
  }
  const missing = BigInt(role.permissions ?? 0) & ~actor.permissions;
  if (missing !== 0n) return `@${role.name} has permissions you don't have, so you can't set it up to be given out.`;
  return null;
}

/**
 * Why this person can't let other roles use a command, or null if they can.
 * @param {string[]|bigint[]|undefined} needed The command's permissions (any one is enough).
 */
function commandProblem(actor, name, needed) {
  if (!actor || actor.unrestricted) return null;
  if (needed === null || needed === undefined) return `Phoenix doesn't know a command called ${name}.`;
  if (!needed.length) return null;
  const has = needed.some((p) => {
    const bit = typeof p === "bigint" ? p : PermissionFlagsBits[String(p).replace(/\s+/g, "")];
    return bit !== undefined && (actor.permissions & BigInt(bit)) !== 0n;
  });
  return has ? null : `You can't use /${name} yourself, so you can't let other roles use it.`;
}

/**
 * The person's permissions in a channel: their server permissions with the channel's
 * overwrites applied, like Discord works them out.
 */
function channelPermissions(actor, channel, guildId) {
  if (actor.unrestricted) return ALL;
  let perms = actor.permissions;
  const overwrites = channel.permission_overwrites ?? [];
  const apply = (o) => {
    if (!o) return;
    perms &= ~BigInt(o.deny ?? 0);
    perms |= BigInt(o.allow ?? 0);
  };
  apply(overwrites.find((o) => o.id === guildId));
  let allow = 0n;
  let deny = 0n;
  for (const o of overwrites) {
    if (o.type === 0 && o.id !== guildId && actor.roleIds.has(o.id)) {
      allow |= BigInt(o.allow ?? 0);
      deny |= BigInt(o.deny ?? 0);
    }
  }
  perms = (perms & ~deny) | allow;
  apply(overwrites.find((o) => o.type === 1 && actor.userId && o.id === actor.userId));
  return perms;
}

/** Why Phoenix won't post in this channel for this person, or null if it will. */
function channelProblem(actor, channel, guildId) {
  if (!actor || actor.unrestricted) return null;
  const perms = channelPermissions(actor, channel, guildId);
  const needed = PermissionFlagsBits.ViewChannel | PermissionFlagsBits.SendMessages;
  if ((perms & needed) !== needed) return `You can't send messages in #${channel.name}, so Phoenix won't post there for you.`;
  return null;
}

module.exports = { actorFor, roleProblem, commandProblem, channelProblem, channelPermissions };
