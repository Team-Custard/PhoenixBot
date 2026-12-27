/**
 * Resolves Redis configuration from either a URL or separate host/port fields.
 * Supported environment variables: redisurl, redishost, redisport, redispass.
 */
const getRedisUrl = () => {
  const raw = process.env["redisurl"];
  if (raw && raw.trim()) {
    let url;
    try {
      url = new URL(raw.trim());
    }
    catch {
      throw new Error("The redisurl environment variable is not a valid Redis URL.");
    }
    if (!["redis:", "rediss:"].includes(url.protocol) || !url.hostname) {
      throw new Error("The redisurl environment variable must use redis:// or rediss:// and include a hostname.");
    }
    return url.toString();
  }

  const host = process.env["redishost"]?.trim();
  if (!host) {
    throw new Error("Redis is not configured. Set redisurl, or set both redishost and redisport.");
  }

  const port = Number(process.env["redisport"] || 6379);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("The redisport environment variable must be a valid port between 1 and 65535.");
  }

  const formattedHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  const url = new URL(`redis://${formattedHost}:${port}`);
  if (process.env["redispass"]) url.password = process.env["redispass"];
  return url.toString();
};

/**
 * Parses Redis configuration into the connection options BullMQ expects.
 * @returns {{ host: string, port: number, password?: string, username?: string, tls?: object }}
 */
exports.parse = () => {
  const url = new URL(getRedisUrl());
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username ? decodeURIComponent(url.username) : undefined,
    password: url.password ? decodeURIComponent(url.password) : process.env["redispass"] || undefined,
    tls: url.protocol === "rediss:" ? {} : undefined,
  };
};

exports.getRedisUrl = getRedisUrl;
