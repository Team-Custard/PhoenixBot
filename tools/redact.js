// Removes secrets (the bot token, API keys, database and Redis URLs from .env) from
// text before it's shown in Discord: error messages, the error webhook and eval output.
const SECRET_NAME = /token|secret|key|pass|url|uri|webhook|bearer|clientid/i;

function secretValues() {
  const values = Object.entries(process.env)
    .filter(([name, value]) => SECRET_NAME.test(name) && typeof value === "string" && value.length >= 8)
    .map(([, value]) => value);
  try {
    const token = require("@sapphire/framework").container.client?.token;
    if (token) values.push(token);
  }
  catch {
    // Not running as the bot (scripts, dashboard-only mode).
  }
  // Longest first, so a value that contains another is replaced whole.
  return [...new Set(values)].sort((a, b) => b.length - a.length);
}

/** @param {unknown} text */
function redact(text) {
  if (typeof text !== "string" || !text) return text;
  let out = text;
  for (const value of secretValues()) out = out.split(value).join("[redacted]");
  // Discord bot tokens that aren't in .env (another bot's, a custom bot's).
  return out.replace(/[MNO][A-Za-z0-9_-]{23,26}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,}/g, "[redacted token]");
}

module.exports = { redact };
