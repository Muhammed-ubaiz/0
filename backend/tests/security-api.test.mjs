// The X-Forwarded-For fix through the real server, set up as behind a CDN and a load balancer (2 hops).
// Throwaway local data folder; emails go to its outbox folder only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-security-'));
Object.assign(process.env, { STORE_DRIVER: process.env.STORE_DRIVER || 'file', ALLOW_GUEST_ORDERS: '1', LOCAL_DATA_DIR: dir, TRUST_PROXY_HOPS: '2' });
delete process.env.EMAIL_PROVIDER;
fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify({ cup: { handle: 'cup', title: 'Cup', price: 5, channel: 'retail', status: 'active', in_stock: true, stock: 1000, category: 'test' } }));
fs.writeFileSync(path.join(dir, 'customers.json'), JSON.stringify({ 'blocked-uid': { uid: 'blocked-uid', email: 'blocked.person+x@gmail.com', phone: '050 999 8888', blocked: true } }));

let server;
let base;
before(async () => {
  const { app } = await import('../server.js');
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

let n = 0;
const order = (extra = {}) => ({ items: [{ handle: 'cup', quantity: 1 }], customer: { name: 'Test Buyer', email: `buyer${(n += 1)}@example.com`, phone: `+97150${String(1000000 + n).slice(-7)}` }, shippingAddress: { emirate: 'Dubai', address: 'Street 1, Al Quoz' }, paymentMethod: 'cash_on_delivery', ...extra });
const post = (p, body, xff, headers = {}) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': xff, ...headers }, body: JSON.stringify(body) });

test('rotating forged X-Forwarded-For values no longer bypasses the order limit', async () => {
  // The client (203.0.113.7) adds a different fake address to the left on every request.
  const statuses = [];
  for (let i = 0; i < 12; i += 1) statuses.push((await post('/api/orders', order(), `10.${i}.0.1, 203.0.113.7, 35.1.1.1`)).status);
  assert.deepEqual(statuses.slice(0, 10), Array(10).fill(201));
  assert.equal(statuses[10], 429, 'the 11th order in 10 minutes from one client is refused');
  assert.equal(statuses[11], 429);
  // A different real client is unaffected.
  assert.equal((await post('/api/orders', order(), '198.51.100.2, 35.1.1.1')).status, 201);
});

test('one email or phone is limited whatever address it comes from', async () => {
  const email = 'same.person@example.com';
  const statuses = [];
  for (let i = 0; i < 11; i += 1) statuses.push((await post('/api/orders', order({ customer: { name: 'Same Person', email, phone: `+97155${String(2000000 + i)}` } }), `192.0.2.${i + 1}, 35.1.1.1`)).status);
  assert.deepEqual(statuses.slice(0, 10), Array(10).fill(201));
  assert.equal(statuses[10], 429, 'the 11th order an hour for one email is refused');
});

test('enquiries: per-address and per-sender limits', async () => {
  const enquiry = (i, email) => ({ type: 'contact', name: 'Asker', email: email ?? `asker${i}@example.com`, phone: `+97156${String(3000000 + i)}`, message: 'Please call me back about cups.' });
  const fromOne = [];
  for (let i = 0; i < 6; i += 1) fromOne.push((await post('/api/inquiries', enquiry(i), `fake-${i}, 203.0.113.50, 35.1.1.1`)).status);
  assert.deepEqual(fromOne, [201, 201, 201, 201, 201, 429]);
  const sameSender = [];
  for (let i = 0; i < 6; i += 1) sameSender.push((await post('/api/inquiries', enquiry(100 + i, 'same.asker@example.com'), `192.0.2.${100 + i}, 35.1.1.1`)).status);
  assert.deepEqual(sameSender, [201, 201, 201, 201, 201, 429]);
});

test('a blocked customer is refused as a guest with their phone or a Gmail variant of their email', async () => {
  const viaPhone = await post('/api/orders', order({ customer: { name: 'Someone', email: 'new.address@example.com', phone: '+971 50 999 8888' } }), '198.51.100.20, 35.1.1.1');
  assert.equal(viaPhone.status, 403);
  const viaGmail = await post('/api/orders', order({ customer: { name: 'Someone', email: 'Blocked.Person@GMAIL.com', phone: '+971501110000' } }), '198.51.100.21, 35.1.1.1');
  assert.equal(viaGmail.status, 403);
});

test('API responses carry security headers and no stack traces', async () => {
  const r = await fetch(`${base}/api/health`);
  for (const [key, value] of [['x-content-type-options', 'nosniff'], ['x-frame-options', 'DENY'], ['referrer-policy', 'no-referrer'], ['cross-origin-resource-policy', 'same-site']]) assert.equal(r.headers.get(key), value, key);
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal(r.headers.get('x-powered-by'), null);
  const body = await r.json();
  assert.equal('clientIp' in body, false, 'IP diagnostics are off by default');
  const bad = await fetch(`${base}/api/orders`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.30, 35.1.1.1' }, body: '{"broken json' });
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { error: 'Invalid request.' });
  const big = await fetch(`${base}/api/inquiries`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.31, 35.1.1.1' }, body: JSON.stringify({ message: 'x'.repeat(1_100_000) }) });
  assert.equal(big.status, 413);
});

test('CORS: only the store’s own sites, with the headers the website sends', async () => {
  const ok = await fetch(`${base}/api/orders`, { method: 'OPTIONS', headers: { Origin: 'https://idealpack-store.web.app', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,authorization' } });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://idealpack-store.web.app');
  assert.match(ok.headers.get('access-control-allow-headers'), /Authorization/i);
  assert.doesNotMatch(ok.headers.get('access-control-allow-headers'), /X-Firebase-AppCheck/i);
  const evil = await fetch(`${base}/api/orders`, { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST' } });
  assert.equal(evil.headers.get('access-control-allow-origin'), null);
});
