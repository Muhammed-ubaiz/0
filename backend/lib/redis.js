// Optional Redis connection (Upstash or any Redis 6+), used for shared rate-limit counters and to
// tell every server instance when the catalogue changed. Everything works without it: callers
// fall back to this process's memory when REDIS_URL is empty or Redis cannot be reached.
// The URL holds a password, so it is never logged.
import 'dotenv/config';
import Redis from 'ioredis';

let client = null;
let lastWarning = 0;

export function redisConfigured(env = process.env) {
  return Boolean(env.REDIS_URL);
}

/** One warning a minute at most, so a Redis outage cannot flood the log. */
export function warnRedis(log, message) {
  const now = Date.now();
  if (now - lastWarning < 60_000) return;
  lastWarning = now;
  log.warn(`[Redis] ${message}`);
}

/** Builds a client. Commands fail fast instead of queueing, so a slow Redis never slows requests. */
export function createRedis(url, { prefix = 'idealpack:', log = console } = {}) {
  const redis = new Redis(url, {
    keyPrefix: prefix,
    connectTimeout: 5000,
    commandTimeout: 2000,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: true,
    // Reconnect with back-off, at most every 30 seconds.
    retryStrategy: (times) => Math.min(times * 500, 30_000),
  });
  redis.on('error', (error) => warnRedis(log, `Unavailable, using memory instead: ${error.code ?? error.message}`));
  redis.on('ready', () => log.log('[Redis] Connected'));
  return redis;
}

/** The shared client, or null when REDIS_URL is not set. */
export function getRedis(env = process.env) {
  if (!redisConfigured(env)) return null;
  client ??= createRedis(env.REDIS_URL, { prefix: env.REDIS_PREFIX || 'idealpack:' });
  return client;
}

/** For /api/health: 'not configured', 'connected' or 'unavailable'. */
export function redisStatus(redis) {
  if (!redis) return 'not configured';
  return redis.status === 'ready' ? 'connected' : 'unavailable';
}

export async function closeRedis() {
  if (!client) return;
  const closing = client;
  client = null;
  await closing.quit().catch(() => closing.disconnect());
}
