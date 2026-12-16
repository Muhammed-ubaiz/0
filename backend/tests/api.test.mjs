// End-to-end tests of the order API (the same Express app Cloud Functions serves), on a
// throwaway local data folder: never the production database.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-api-'));
process.env.STORE_DRIVER = 'file';
process.env.ALLOW_GUEST_ORDERS = '1'; // these tests have no sign-in
process.env.LOCAL_DATA_DIR = dir;
fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify({
  'test-cup': { handle: 'test-cup', title: 'Test Cup', sku: 'TEST-CUP', price: 10, channel: 'retail', status: 'active', in_stock: true, stock: 2, category: 'test' },
  'test-gone': { handle: 'test-gone', title: 'Test Sold Out', sku: 'TEST-GONE', price: 5, channel: 'retail', status: 'active', in_stock: false, stock: 0, category: 'test' },
}));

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

const call = async (p, { method = 'GET', body, headers = {} } = {}) => {
  const r = await fetch(base + p, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null), headers: r.headers };
};
const order = (items, extra = {}) => ({
  items,
  customer: { name: 'Test Buyer', email: 'buyer@example.com', phone: '+971501234567' },
  shippingAddress: { emirate: 'Sharjah', city: 'Sharjah', address: 'Industrial Area 12, Street 1', buildingVilla: 'Unit 1' },
  paymentMethod: 'cash_on_delivery',
  ...extra,
});
const stock = () => JSON.parse(fs.readFileSync(path.join(dir, 'products.json'), 'utf8'))['test-cup'].stock;
const savedOrders = () => Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'orders.json'), 'utf8')));

test('an order is saved with server prices, delivery, VAT and total; stock goes down', async () => {
  const r = await call('/api/orders', { method: 'POST', body: order([{ handle: 'test-cup', quantity: 1, price: 0.01 }]), headers: { 'Idempotency-Key': 'test-key-1' } });
  assert.equal(r.status, 201);
  const saved = r.json.order;
  assert.match(String(saved.orderId ?? saved.id), /\S{6,}/);
  assert.equal(saved.subtotal, 10); // the browser's 0.01 is ignored
  assert.equal(saved.customer.email, 'buyer@example.com');
  assert.equal(saved.items[0].quantity, 1);
  assert.equal(typeof saved.deliveryFee, 'number');
  assert.equal(typeof saved.vatIncluded, 'number');
  assert.equal(saved.totalAmount, Math.round((saved.subtotal - saved.discount + saved.deliveryFee) * 100) / 100);
  assert.deepEqual([saved.orderStatus, saved.paymentStatus], ['pending', 'pending']);
  assert.equal(stock(), 1);
});

test('the same checkout sent twice makes one order', async () => {
  const r = await call('/api/orders', { method: 'POST', body: order([{ handle: 'test-cup', quantity: 1 }]), headers: { 'Idempotency-Key': 'test-key-1' } });
  assert.equal(r.status, 200);
  assert.equal(savedOrders().length, 1);
  assert.equal(stock(), 1);
});

test('more than the stock left, sold-out products and bad quantities are refused', async () => {
  assert.ok([400, 409].includes((await call('/api/orders', { method: 'POST', body: order([{ handle: 'test-cup', quantity: 5 }]) })).status));
  assert.ok([400, 409].includes((await call('/api/orders', { method: 'POST', body: order([{ handle: 'test-gone', quantity: 1 }]) })).status));
  for (const quantity of [0, -1, 1.5, 'abc']) {
    assert.ok([400, 409].includes((await call('/api/orders', { method: 'POST', body: order([{ handle: 'test-cup', quantity }]) })).status), `quantity ${quantity}`);
  }
  assert.equal(stock(), 1);
  assert.equal(savedOrders().length, 1);
});

test('admin and account routes need a signed-in user', async () => {
  assert.equal((await call('/api/admin/orders')).status, 401);
  assert.equal((await call('/api/account')).status, 401);
});

test('only the store’s own sites get CORS permission', async () => {
  assert.equal((await call('/api/health', { headers: { Origin: 'https://evil.example' } })).headers.get('access-control-allow-origin'), null);
  assert.equal((await call('/api/health', { headers: { Origin: 'https://idealpack-store.web.app' } })).headers.get('access-control-allow-origin'), 'https://idealpack-store.web.app');
});
