// With no working email provider, orders still succeed and the emails are kept as failed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-email-fail-'));
process.env.STORE_DRIVER = 'file';
process.env.ALLOW_GUEST_ORDERS = '1'; // these tests have no sign-in
process.env.LOCAL_DATA_DIR = dir;
process.env.EMAIL_PROVIDER = 'brevo'; // no BREVO_API_KEY: every send fails
delete process.env.BREVO_API_KEY;
fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify({ 'test-cup': { handle: 'test-cup', title: 'Test Cup', price: 10, channel: 'retail', status: 'active', in_stock: true, stock: 5, category: 'test' } }));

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

test('a failed email never fails the order', async () => {
  const r = await fetch(`${base}/api/orders`, { method: 'POST', headers: { 'content-type': 'application/json', 'Idempotency-Key': 'fail-key-1' }, body: JSON.stringify({ items: [{ handle: 'test-cup', quantity: 1 }], customer: { name: 'Test Buyer', email: 'buyer@example.com', phone: '+971501234567' }, shippingAddress: { emirate: 'Dubai', city: 'Dubai', address: 'Street 1, Al Quoz', buildingVilla: '' }, paymentMethod: 'cash_on_delivery' }) });
  assert.equal(r.status, 201);
  const { order } = await r.json();
  const records = JSON.parse(fs.readFileSync(path.join(dir, 'emails.json'), 'utf8'));
  const confirmation = records[`order-${order.orderId}-confirmation`];
  assert.equal(confirmation.status, 'failed');
  assert.match(confirmation.lastError, /No email provider/);
  assert.ok(confirmation.nextAttemptAt, 'scheduled for a retry');
  assert.equal(fs.existsSync(path.join(dir, 'outbox')), false, 'nothing written or sent');
  assert.ok(JSON.parse(fs.readFileSync(path.join(dir, 'orders.json'), 'utf8'))[order.orderId], 'the order is saved');
});
