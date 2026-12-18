// Client addresses, rate limits, App Check and header helpers (lib/security.js). Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appCheckMiddleware, clientIp, createRateLimiter, normalizeEmail, normalizeIp, normalizePhone, proxyHops } from '../lib/security.js';

const req = (xff, socket = '10.0.0.9') => ({ headers: xff === undefined ? {} : { 'x-forwarded-for': xff }, socket: { remoteAddress: socket } });

test('0 hops (local development, no proxy): X-Forwarded-For is ignored completely', () => {
  assert.equal(clientIp(req('1.2.3.4'), 0), '10.0.0.9');
  assert.equal(clientIp(req('1.2.3.4, 5.6.7.8'), 0), '10.0.0.9');
  assert.equal(clientIp(req(undefined, '::ffff:127.0.0.1'), 0), '127.0.0.1');
});

test('2 hops (behind Firebase Hosting): the client is 1 from the right; forged entries are ignored', () => {
  // Hosting appended the client (203.0.113.7); Google's front end appended Hosting (35.1.1.1).
  assert.equal(clientIp(req('203.0.113.7, 35.1.1.1'), 2), '203.0.113.7');
  // Whatever the client wrote first is ignored, however many entries it adds.
  for (const forged of ['9.9.9.9', '9.9.9.9, 8.8.8.8', 'not-an-ip', '1.1.1.1,2.2.2.2,3.3.3.3']) {
    assert.equal(clientIp(req(`${forged}, 203.0.113.7, 35.1.1.1`), 2), '203.0.113.7', forged);
  }
});

test('1 hop (the function’s own URL): the right-most entry, written by Google’s front end', () => {
  assert.equal(clientIp(req('9.9.9.9, 198.51.100.8'), 1), '198.51.100.8');
});

test('the old bug, for comparison: the left-most entry is whatever the client sends', () => {
  const leftMost = (r) => String(r.headers['x-forwarded-for']).split(',')[0].trim();
  assert.equal(leftMost(req('9.9.9.9, 203.0.113.7, 35.1.1.1')), '9.9.9.9');
  assert.notEqual(leftMost(req('8.8.8.8, 203.0.113.7, 35.1.1.1')), leftMost(req('9.9.9.9, 203.0.113.7, 35.1.1.1')));
  assert.equal(clientIp(req('8.8.8.8, 203.0.113.7, 35.1.1.1'), 2), clientIp(req('9.9.9.9, 203.0.113.7, 35.1.1.1'), 2));
});

test('addresses are compared as one client: IPv4-mapped IPv6, ports, and IPv6 by /64', () => {
  assert.equal(normalizeIp('::ffff:198.51.100.4'), '198.51.100.4');
  assert.equal(normalizeIp('198.51.100.4:51234'), '198.51.100.4');
  assert.equal(normalizeIp('2001:db8:abcd:12:1::5'), '2001:0db8:abcd:0012::/64');
  assert.equal(normalizeIp('2001:db8:abcd:12:ffff::9'), normalizeIp('2001:db8:abcd:12::1'));
  assert.equal(normalizeIp('garbage'), '');
  assert.equal(clientIp(req('garbage, 35.1.1.1'), 2), 'unknown');
});

test('hop count: TRUST_PROXY_HOPS, else 1 on Cloud Functions and 0 elsewhere; bad values refused', () => {
  assert.equal(proxyHops({}), 0);
  assert.equal(proxyHops({ K_SERVICE: 'api' }), 2);
  assert.equal(proxyHops({ K_SERVICE: 'api', FUNCTIONS_EMULATOR: 'true' }), 0);
  assert.equal(proxyHops({ TRUST_PROXY_HOPS: '2', K_SERVICE: 'api' }), 2);
  assert.equal(proxyHops({ TRUST_PROXY_HOPS: '0', K_SERVICE: 'api' }), 0);
  assert.throws(() => proxyHops({ TRUST_PROXY_HOPS: 'true' }), /whole number/);
  assert.throws(() => proxyHops({ TRUST_PROXY_HOPS: '-1' }), /whole number/);
});

test('fixed-window limiter: allows the limit, refuses the next, resets with the window', async () => {
  let now = 1_000_000;
  const limiter = createRateLimiter({ clock: () => now });
  const rule = { name: 't', windowMs: 60000, max: 3 };
  const results = [];
  for (let i = 0; i < 4; i += 1) results.push((await limiter.hit(rule, 'a')).allowed);
  assert.deepEqual(results, [true, true, true, false]);
  assert.equal((await limiter.hit(rule, 'b')).allowed, true, 'another key has its own count');
  now += 60000;
  assert.equal((await limiter.hit(rule, 'a')).allowed, true, 'a new window starts fresh');
});

test('emails and phones are matched in their usual variants', () => {
  assert.equal(normalizeEmail('Sara.Ahmed+shop@GMail.com'), 'saraahmed@gmail.com');
  assert.equal(normalizeEmail('s.a+x@googlemail.com'), 'sa@gmail.com');
  assert.equal(normalizeEmail('Sara.Ahmed+x@cafe.ae'), 'sara.ahmed@cafe.ae');
  for (const phone of ['050 123 4567', '+971 50 123 4567', '00971501234567', '971501234567', '501234567']) assert.equal(normalizePhone(phone), '971501234567', phone);
});

test('App Check: off passes everything; monitor logs but never refuses; enforce refuses missing or bad tokens', async () => {
  const run = async (mw, token, path = '/api/orders') => {
    let status = 200;
    let passed = false;
    // As Express gives it under app.use('/api', ...): path without the mount, originalUrl in full.
    await mw({ path: path.replace(/^\/api/, ''), originalUrl: path, get: () => token, method: 'POST' }, { status: (s) => ({ json: () => (status = s) }) }, () => (passed = true));
    return passed ? 'next' : status;
  };
  const verify = async (token) => {
    if (token !== 'good') throw new Error('bad');
  };
  const quiet = { warn() {} };
  assert.equal(await run(appCheckMiddleware({ mode: undefined, verify }), undefined), 'next');
  const monitor = appCheckMiddleware({ mode: 'monitor', verify, log: quiet });
  assert.equal(await run(monitor, undefined), 'next');
  assert.equal(await run(monitor, 'forged'), 'next');
  assert.deepEqual(monitor.counts, { valid: 0, missing: 1, invalid: 1 });
  const enforce = appCheckMiddleware({ mode: 'enforce', verify, exempt: ['/api/health'], log: quiet });
  assert.equal(await run(enforce, 'good'), 'next');
  assert.equal(await run(enforce, undefined), 401);
  assert.equal(await run(enforce, 'forged'), 401);
  assert.equal(await run(enforce, undefined, '/api/health'), 'next', 'health stays open');
  assert.equal(await run(enforce, undefined, '/api/health?full=1'), 'next', 'with a query too');
  assert.equal(await run(enforce, undefined, '/api/orders?x=/api/health'), 401, 'a query can’t fake the path');
});
