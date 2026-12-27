// Codes for the verification form. The code used to travel inside the form's id,
// where anything automating Discord could read it (or send its own); now it stays on
// the bot. Codes are per server and member, last 15 minutes and work once.
// A cluster handles both the button and the form for a server, so memory is enough.
const crypto = require("node:crypto");

const LIFETIME = 15 * 60_000;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const codes = new Map();

/** Makes a new code for this member, replacing any earlier one. */
function issue(guildId, userId, length = 10) {
  let code = "";
  for (let i = 0; i < length; i++) code += ALPHABET[crypto.randomInt(ALPHABET.length)];
  codes.set(`${guildId}:${userId}`, { code, expires: Date.now() + LIFETIME });
  if (codes.size > 50_000) {
    const now = Date.now();
    for (const [key, entry] of codes) if (entry.expires < now) codes.delete(key);
  }
  return code;
}

/**
 * Checks what the member typed. "ok", "wrong" (the code stays, they can try again)
 * or "expired" (no code, or too old: they need to press the button again).
 */
function check(guildId, userId, typed) {
  const key = `${guildId}:${userId}`;
  const entry = codes.get(key);
  if (!entry || entry.expires < Date.now()) {
    codes.delete(key);
    return "expired";
  }
  const a = Buffer.from(String(typed ?? "").trim().toUpperCase());
  const b = Buffer.from(entry.code);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return "wrong";
  codes.delete(key);
  return "ok";
}

module.exports = { issue, check };
