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

let agent = null;

/**
 * @param {string} link
 * @param {object} [options]
 * @param {number} [options.maxBytes] Stop and fail past this many bytes (default 2 MB).
 * @param {Record<string, string>} [options.headers]
 * @param {number} [options.timeout] Milliseconds (default 15 s).
 * @returns {Promise<{ buffer: Buffer, contentType: string, url: string }>}
 */
async function fetchPublic(link, { maxBytes = 2 * 1024 * 1024, headers = {}, timeout = 15_000 } = {}) {
  const { Agent, fetch: undiciFetch } = require("undici");
  agent ??= new Agent({ connect: { lookup: publicLookup } });
  let url;
  try {
    url = new URL(link);
  }
  catch {
    throw new PublicFetchError("That isn't a link.");
  }
  for (let hop = 0; hop < 4; hop++) {
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new PublicFetchError("Links have to start with http:// or https://.");
    if (url.username || url.password) throw new PublicFetchError("Links can't have a username or password in them.");
    // Addresses typed as numbers skip DNS, so check those here.
    if (net.isIP(url.hostname.replace(/^\[|\]$/g, "")) && privateAddress(url.hostname)) throw new PublicFetchError("That address isn't allowed.");
    const response = await undiciFetch(url.href, {
      dispatcher: agent,
      redirect: "manual",
      headers: { "User-Agent": "PhoenixBot (https://phoenix.sylveondev.xyz)", ...headers },
      signal: AbortSignal.timeout(timeout),
    }).catch((err) => {
      throw err.cause instanceof PublicFetchError ? err.cause : err;
    });
    if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
      await response.body?.cancel().catch(() => undefined);
      url = new URL(response.headers.get("location"), url);
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw Object.assign(new Error(`Request failed: ${response.status}`), { status: response.status });
    }
    const declared = Number(response.headers.get("content-length"));
    if (declared > maxBytes) {
      await response.body?.cancel().catch(() => undefined);
      throw new PublicFetchError(`That file is too big (over ${formatBytes(maxBytes)}).`);
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body ?? []) {
      size += chunk.length;
      if (size > maxBytes) {
        await response.body.cancel().catch(() => undefined);
        throw new PublicFetchError(`That file is too big (over ${formatBytes(maxBytes)}).`);
      }
      chunks.push(chunk);
    }
    return { buffer: Buffer.concat(chunks), contentType: response.headers.get("content-type") ?? "", url: url.href };
  }
  throw new PublicFetchError("That link redirects too many times.");
}

function formatBytes(bytes) {
  return bytes >= 1024 * 1024 ? `${Math.round(bytes / 1024 / 1024)} MB` : `${Math.round(bytes / 1024)} KB`;
}

module.exports = { fetchPublic, privateAddress, PublicFetchError };
