// One-time import of leveling progress exported from another bot (e.g. Arcane).
//
// The input is a JSON file shaped like:
//   { "levels": [ { "guildId": "...", "userId": "...", "level": 12, "xp": 0 }, ... ] }
//
//   npm run import-levels -- data/arcane-levels.json --dry-run   # show what would happen
//   npm run import-levels -- data/arcane-levels.json             # import
//
// Options:
//   --dry-run            change nothing, just print the plan
//   --guild <id>         only import entries for this server (default: every server in the file)
//   --target prod|staging
//                        which collection to write to. Defaults to the bot mode in config.json
//                        (prod/custom -> levelmembers, dev/test -> levelmembersStaging).
//   --overwrite          replace existing PhoenixBot progress even when it's higher than the import
//
// By default a member who already has more progress in PhoenixBot than in the import
// keeps their PhoenixBot progress, so running this after people have started chatting
// never takes levels away. Safe to run more than once.
require("../tools/env");
const fs = require("node:fs");
const path = require("node:path");
const mongoose = require("mongoose");
const { usesProdCollections } = require("../tools/config");
const LevelMember = require("../tools/models/LevelMember");

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : args[i + 1];
};

const dryRun = flag("--dry-run");
const overwrite = flag("--overwrite");
const onlyGuild = option("--guild");
const target = option("--target") ?? (usesProdCollections ? "prod" : "staging");
const optionValues = new Set([onlyGuild, option("--target")].filter(Boolean));
const file = args.find((a) => !a.startsWith("--") && !optionValues.has(a));

const COLLECTIONS = { prod: "levelmembers", staging: "levelmembersStaging" };
const SNOWFLAKE = /^\d{17,20}$/;

/** Validates and normalises the raw entries. Returns { entries, problems }. */
function parseEntries(raw, guildFilter) {
  const list = Array.isArray(raw) ? raw : raw?.levels;
  if (!Array.isArray(list)) throw new Error('Expected a "levels" array in the file.');

  const problems = [];
  const byKey = new Map();
  list.forEach((e, i) => {
    const guildId = String(e?.guildId ?? "");
    const userId = String(e?.userId ?? "");
    const level = Number(e?.level);
    const xp = Number(e?.xp ?? 0);
    if (!SNOWFLAKE.test(guildId) || !SNOWFLAKE.test(userId)) return problems.push(`#${i}: bad guildId/userId`);
    if (!Number.isInteger(level) || level < 0) return problems.push(`#${i}: bad level ${e?.level}`);
    if (!Number.isFinite(xp) || xp < 0) return problems.push(`#${i}: bad xp ${e?.xp}`);
    if (guildFilter && guildId !== guildFilter) return;
    const key = `${guildId}:${userId}`;
    const prev = byKey.get(key);
    if (prev) problems.push(`#${i}: duplicate ${userId}, keeping the higher entry`);
    if (!prev || isAhead({ level, xp }, prev)) byKey.set(key, { guildId, userId, level, xp: Math.floor(xp) });
  });
  return { entries: [...byKey.values()], problems };
}

const isAhead = (a, b) => a.level > b.level || (a.level === b.level && a.xp > b.xp);

/** Decides what to do for each entry given the members already in the database. */
function plan(entries, existing, { overwrite: force = false } = {}) {
  const current = new Map(existing.map((m) => [`${m.guildId}:${m.userId}`, m]));
  const result = { create: [], update: [], keep: [], same: [] };
  for (const entry of entries) {
    const have = current.get(`${entry.guildId}:${entry.userId}`);
    if (!have) result.create.push(entry);
    else if (have.level === entry.level && (have.xp ?? 0) === entry.xp) result.same.push(entry);
    else if (force || isAhead(entry, { level: have.level ?? 0, xp: have.xp ?? 0 })) result.update.push({ ...entry, from: have });
    else result.keep.push({ ...entry, from: have });
  }
  return result;
}

async function main() {
  if (!file) throw new Error("Usage: npm run import-levels -- <file.json> [--dry-run] [--guild <id>] [--target prod|staging] [--overwrite]");
  if (!COLLECTIONS[target]) throw new Error(`--target must be "prod" or "staging", got "${target}".`);

  const raw = JSON.parse(fs.readFileSync(path.resolve(file), "utf8"));
  const { entries, problems } = parseEntries(raw, onlyGuild);
  problems.forEach((p) => console.warn(`  skipped/merged ${p}`));
  if (entries.length === 0) throw new Error("Nothing to import.");

  // Same schema and model name the bot uses, so the data lands exactly where it reads it.
  const collection = COLLECTIONS[target];
  const Model = mongoose.models[collection] ?? mongoose.model(collection, LevelMember.schema);

  await mongoose.connect(process.env["mongourl"]);
  console.log(`Connected. Target: ${target} (${Model.collection.name})${dryRun ? " [dry run]" : ""}`);

  const guildIds = [...new Set(entries.map((e) => e.guildId))];
  const existing = await Model.find({
    guildId: { $in: guildIds },
    userId: { $in: entries.map((e) => e.userId) },
  }).lean();
  const result = plan(entries, existing, { overwrite });

  for (const guildId of guildIds) {
    const count = await Model.countDocuments({ guildId });
    console.log(`Server ${guildId}: ${count} members already have progress in PhoenixBot.`);
  }
  console.log(`  new members:        ${result.create.length}`);
  console.log(`  updated:            ${result.update.length}`);
  console.log(`  already identical:  ${result.same.length}`);
  console.log(`  kept (PhoenixBot progress is higher): ${result.keep.length}`);
  for (const k of result.keep) console.log(`    ${k.userId}: keeping level ${k.from.level}, import had ${k.level}`);
  for (const u of result.update) console.log(`    ${u.userId}: level ${u.from.level} -> ${u.level}`);

  const writes = [...result.create, ...result.update].map(({ guildId, userId, level, xp }) => ({
    updateOne: {
      filter: { guildId, userId },
      update: { $set: { level, xp } },
      upsert: true,
    },
  }));

  if (!dryRun && writes.length) {
    const res = await Model.bulkWrite(writes, { ordered: false });
    console.log(`Done: ${res.upsertedCount} created, ${res.modifiedCount} updated.`);
  }
  else if (dryRun) {
    console.log("Dry run: nothing was written.");
  }
  else {
    console.log("Nothing to write.");
  }

  await mongoose.disconnect();
}

if (require.main === module) {
  main().catch(async (err) => {
    console.error(err.message ?? err);
    await mongoose.disconnect().catch(() => undefined);
    process.exit(1);
  });
}

module.exports = { parseEntries, plan };
