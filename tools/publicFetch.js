// Fetches a link someone typed in (an RSS feed, an image for /addemoji) without letting
// it reach the bot's own machine or private network: every address is checked as the
// connection is made, also after redirects, and only so many bytes are read.
const dns = require("node:dns").promises;
const net = require("node:net");

/** The message is safe to show to the person who gave the link. */
class PublicFetchError extends Error {}

/** Whether an IP address is on the bot's own machine or a private network. */
function privateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const lower = ip.toLowerCase().replace(/^\[|\]$/g, "");
  // IPv4 inside IPv6 (::ffff:10.0.0.1, ::10.0.0.1, NAT64 64:ff9b::10.0.0.1).
  const embedded = /^(?:::ffff:|::|64:ff9b::)(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
  if (embedded) return privateAddress(embedded[1]);
  if (lower.startsWith("64:ff9b:")) return true;
  return lower === "::1" || lower === "::" || /^f[cd]/.test(lower) || /^fe[89ab]/.test(lower) || /^::ffff:/.test(lower);
}

/** DNS lookup that refuses private addresses, used when each connection is made. */
function publicLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }).then((addresses) => {
    if (!addresses.length || addresses.some((a) => privateAddress(a.address))) {
      callback(Object.assign(new PublicFetchError("That address isn't allowed."), { code: "EPRIVATE" }));
      return;
    }
    if (options?.all) callback(null, addresses);
    else callback(null, addresses[0].address, addresses[0].family);
  }, (err) => callback(err));
}

/** One GET with Node's http/https, checking the address as it connects. */
function get(url, headers, timeout) {
  const lib = url.protocol === "https:" ? require("node:https") : require("node:http");
  return new Promise((resolve, reject) => {
    const request = lib.get(url, { headers, lookup: publicLookup, timeout, agent: false }, resolve);
    request.on("timeout", () => request.destroy(new PublicFetchError("That link took too long to answer.")));
    request.on("error", reject);
  });
}

/**
 * @param {string} link
 * @param {object} [options]
 * @param {number} [options.maxBytes] Stop and fail past this many bytes (default 2 MB).
 * @param {Record<string, string>} [options.headers]
 * @param {number} [options.timeout] Milliseconds (default 15 s).
 * @returns {Promise<{ buffer: Buffer, contentType: string, url: string }>}
 */
async function fetchPublic(link, { maxBytes = 2 * 1024 * 1024, headers = {}, timeout = 15_000 } = {}) {
  // Node's own http/https, not undici: loading a second undici next to discord.js's
  // replaces the HTTP dispatcher discord.js uses and breaks its file uploads.
  let url;
  try {
    url = new URL(link);
  }
  catch {
    throw new PublicFetchError("That isn't a link.");
  }
  const deadline = Date.now() + timeout;
  for (let hop = 0; hop < 4; hop++) {
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new PublicFetchError("Links have to start with http:// or https://.");
    if (url.username || url.password) throw new PublicFetchError("Links can't have a username or password in them.");
    // Addresses typed as numbers skip DNS, so check those here.
    if (net.isIP(url.hostname.replace(/^\[|\]$/g, "")) && privateAddress(url.hostname)) throw new PublicFetchError("That address isn't allowed.");
    const response = await get(url, { "User-Agent": "PhoenixBot (https://phoenix.sylveondev.xyz)", ...headers }, Math.max(1, deadline - Date.now()));
    const status = response.statusCode ?? 0;
    if (status >= 300 && status < 400 && response.headers.location) {
      response.resume();
      url = new URL(response.headers.location, url);
      continue;
    }
    if (status < 200 || status >= 300) {
      response.resume();
      throw Object.assign(new Error(`Request failed: ${status}`), { status });
    }
    if (Number(response.headers["content-length"]) > maxBytes) {
      response.destroy();
      throw new PublicFetchError(`That file is too big (over ${formatBytes(maxBytes)}).`);
    }
    const chunks = [];
    let size = 0;
    const timer = setTimeout(() => response.destroy(new PublicFetchError("That link took too long to answer.")), Math.max(1, deadline - Date.now()));
    try {
      for await (const chunk of response) {
        size += chunk.length;
        if (size > maxBytes) {
          response.destroy();
          throw new PublicFetchError(`That file is too big (over ${formatBytes(maxBytes)}).`);
        }
        chunks.push(chunk);
      }
    }
    finally {
      clearTimeout(timer);
    }
    return { buffer: Buffer.concat(chunks), contentType: String(response.headers["content-type"] ?? ""), url: url.href };
  }
  throw new PublicFetchError("That link redirects too many times.");
}

function formatBytes(bytes) {
  return bytes >= 1024 * 1024 ? `${Math.round(bytes / 1024 / 1024)} MB` : `${Math.round(bytes / 1024)} KB`;
}

module.exports = { fetchPublic, privateAddress, PublicFetchError };
