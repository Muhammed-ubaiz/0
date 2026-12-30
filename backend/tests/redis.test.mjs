// Redis-backed rate limits and catalogue refresh (lib/redis.js, lib/security.js, lib/catalog.js).
// The first tests use an in-memory stand-in for Redis and a failing one, so they always run.
// The last ones talk to a real Redis only when REDIS_TEST_URL is set (for example the Upstash URL):
//   REDIS_TEST_URL=rediss://... npm test
// They use their own key prefix and delete only those keys afterwards.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { createRateLimiter } from '../lib/security.js';
import { createCatalog, VERSION_KEY } from '../lib/catalog.js';
import { createRedis, redisStatus } from '../lib/redis.js';

const require = createRequire(import.meta.url);
const sample = require('../data/products.json')[0];
const quiet = { warn: () => {}, log: () => {} };

/** Just enough Redis for these tests: the rate-limit script, GET and INCR. */
function fakeRedis() {
  const data = new Map();
  return {
    data,
    status: 'ready',
    async eval(_script, _keys, key, ttl) {
      const count = (data.get(key)?.value ?? 0) + 1;
      data.set(key, { value: count, ttl: data.get(key)?.ttl ?? Number(ttl) });
      return count;
    },
    async get(key) {
      return data.has(key) ? String(data.get(key).value) : null;
    },
    async incr(key) {
      const value = (data.get(key)?.value ?? 0) + 1;
      data.set(key, { value });
      return value;
    },
  };
}

function brokenRedis() {
  const fail = async () => {
    throw Object.assign(new Error('Connection is closed.'), { code: 'ECONNREFUSED' });
  };
  return { status: 'reconnecting', eval: fail, get: fail, incr: fail };
}

/** A store with one product whose title the test can change. */
function fakeStore() {
  const state = { title: 'First title', reads: 0 };
  const product = () => ({ ...sample, title: state.title, status: 'active', channel: 'retail' });
  return {
    state,
    name: 'fake',
    async all(name) {
      if (name === 'products') {
        state.reads += 1;
        return [product()];
      }
      return [];
    },
    async get() {
      return null;
    },
  };
}

test('rate limits counted in Redis are shared by every server instance', async () => {
  const redis = fakeRedis();
  const now = 1_000_000;
  const first = createRateLimiter({ redis, clock: () => now });
  const second = createRateLimiter({ redis, clock: () => now });
  assert.equal(first.shared, true);
  assert.equal(first.backend, 'redis');
  const rule = { name: 'login', windowMs: 60_000, max: 3 };
  const results = [];
  for (const limiter of [first, second, first, second]) results.push((await limiter.hit(rule, '1.2.3.4')).allowed);
  assert.deepEqual(results, [true, true, true, false], 'the fourth request is refused even on another instance');
  const [key, entry] = [...redis.data][0];
  assert.match(key, /^rl:[0-9a-f]{40}$/, 'the key is a hash: no address or email is stored in Redis');
  assert.equal(entry.ttl, 65_000, 'every counter expires shortly after its window');
});

test('Redis wins over the database, and the database over memory', () => {
  const sqlStore = { name: 'postgres' };
  assert.equal(createRateLimiter({ store: sqlStore, redis: fakeRedis() }).backend, 'redis');
  assert.equal(createRateLimiter({ store: sqlStore }).backend, 'database');
  assert.equal(createRateLimiter({ store: { name: 'file' } }).backend, 'memory');
  assert.equal(createRateLimiter({}).shared, false);
});

test('when Redis is down the limit still applies, counted in memory, with one warning', async () => {
  const warnings = [];
  const limiter = createRateLimiter({ redis: brokenRedis(), clock: () => 5_000_000, log: { warn: (message) => warnings.push(message) } });
  const rule = { name: 'order', windowMs: 60_000, max: 2 };
  const results = [];
  for (let i = 0; i < 3; i += 1) results.push((await limiter.hit(rule, 'a@b.ae')).allowed);
  assert.deepEqual(results, [true, true, false]);
  assert.equal(warnings.length, 1, 'an outage does not flood the log');
  assert.doesNotMatch(warnings[0], /rediss?:\/\//, 'the Redis URL is never logged');
});

test('a change on one instance reaches the others through the Redis version number', async () => {
  const redis = fakeRedis();
  const store = fakeStore();
  let now = 10_000_000;
  const clock = () => now;
  const admin = createCatalog(store, { products: [], categories: [] }, { redis, clock, log: quiet });
  const other = createCatalog(store, { products: [], categories: [] }, { redis, clock, log: quiet });

  assert.equal((await other.find(sample.handle)).title, 'First title');
  store.state.title = 'Second title';
  await admin.invalidate();
  assert.equal(await redis.get(VERSION_KEY), '1');
  assert.equal((await admin.find(sample.handle)).title, 'Second title', 'the changing instance reloads at once');

  now += 3_000;
  assert.equal((await other.find(sample.handle)).title, 'First title', 'others use their copy between checks (no Redis call per request)');
  now += 10_000;
  assert.equal((await other.find(sample.handle)).title, 'Second title', 'and reload after their next check, long before the one-minute TTL');

  const reads = store.state.reads;
  now += 10_000;
  await other.load();
  assert.equal(store.state.reads, reads, 'an unchanged version means no reload');
  assert.equal(JSON.stringify([...redis.data.keys()]), JSON.stringify([VERSION_KEY]), 'only the version number is kept in Redis, never the catalogue');
});

test('the catalogue keeps working when Redis is down', async () => {
  const store = fakeStore();
  let now = 20_000_000;
  const warnings = [];
  const catalog = createCatalog(store, { products: [], categories: [] }, { redis: brokenRedis(), clock: () => now, log: { warn: (message) => warnings.push(message) } });
  assert.equal((await catalog.find(sample.handle)).title, 'First title');
  store.state.title = 'Second title';
  await catalog.invalidate();
  assert.equal((await catalog.find(sample.handle)).title, 'Second title');
  assert.equal(warnings.length, 1);
  now += 15_000;
  assert.equal((await catalog.find(sample.handle)).title, 'Second title', 'a failed version check keeps the local copy');
});

test('health status names the Redis state without any connection details', () => {
  assert.equal(redisStatus(null), 'not configured');
  assert.equal(redisStatus(fakeRedis()), 'connected');
  assert.equal(redisStatus(brokenRedis()), 'unavailable');
});

// ---- Real Redis (REDIS_TEST_URL) ---------------------------------------------------------

const realUrl = process.env.REDIS_TEST_URL;
const skip = realUrl ? false : 'set REDIS_TEST_URL to run against a real Redis';

test('real Redis: shared counters, expiry, catalogue version, clean-up', { skip }, async () => {
  const prefix = `idealpack-test:${randomBytes(6).toString('hex')}:`;
  const redis = createRedis(realUrl, { prefix, log: quiet });
  const admin = createRedis(realUrl, { prefix: '', log: quiet });
  try {
    const rule = { name: 'real', windowMs: 60_000, max: 3 };
    const first = createRateLimiter({ redis, log: quiet });
    const second = createRateLimiter({ redis, log: quiet });
    const results = [];
    for (const limiter of [first, second, first, second]) results.push((await limiter.hit(rule, 'test-key')).allowed);
    assert.deepEqual(results, [true, true, true, false]);

    const keys = await admin.keys(`${prefix}rl:*`);
    assert.equal(keys.length, 1);
    const ttl = await admin.pttl(keys[0]);
    assert.ok(ttl > 0 && ttl <= 65_000, `counter expires (pttl ${ttl})`);

    const store = fakeStore();
    let now = 30_000_000;
    const a = createCatalog(store, { products: [], categories: [] }, { redis, clock: () => now, log: quiet });
    const b = createCatalog(store, { products: [], categories: [] }, { redis, clock: () => now, log: quiet });
    await b.load();
    store.state.title = 'Changed';
    await a.invalidate();
    now += 11_000;
    assert.equal((await b.find(sample.handle)).title, 'Changed');
    assert.equal(redisStatus(redis), 'connected');
  } finally {
    const leftovers = await admin.keys(`${prefix}*`);
    if (leftovers.length) await admin.del(...leftovers);
    assert.deepEqual(await admin.keys(`${prefix}*`), [], 'test keys removed');
    await redis.quit();
    await admin.quit();
  }
});
