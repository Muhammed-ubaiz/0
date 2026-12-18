// End to end through the order server: emails go to the local outbox folder (never sent).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-email-api-'));
process.env.STORE_DRIVER = 'file';
process.env.ALLOW_GUEST_ORDERS = '1'; // these tests have no sign-in
process.env.LOCAL_DATA_DIR = dir;
delete process.env.EMAIL_PROVIDER;
fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify({ 'test-cup': { handle: 'test-cup', title: 'Test Cup', sku: 'TEST-CUP', price: 10, channel: 'retail', status: 'active', in_stock: true, stock: 20, category: 'test' } }));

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

const post = async (p, body, headers = {}) => {
  const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const outbox = () => (fs.existsSync(path.join(dir, 'outbox')) ? fs.readdirSync(path.join(dir, 'outbox')).map((name) => JSON.parse(fs.readFileSync(path.join(dir, 'outbox', name, 'meta.json'), 'utf8'))) : []);
const order = { items: [{ handle: 'test-cup', quantity: 2 }], customer: { name: 'Test Buyer', email: 'buyer@example.com', phone: '+971501234567' }, shippingAddress: { emirate: 'Sharjah', city: 'Sharjah', address: 'Industrial Area 12, Street 1', buildingVilla: 'Unit 1' }, paymentMethod: 'cash_on_delivery' };

test('an order sends the customer confirmation and the staff notification, once', async () => {
  const first = await post('/api/orders', order, { 'Idempotency-Key': 'email-key-1' });
  assert.equal(first.status, 201);
  const id = first.json.order.orderId;
  let mail = outbox();
  assert.equal(mail.length, 2);
  const confirmation = mail.find((m) => m.subject.startsWith(`Order ${id} received`));
  assert.deepEqual(confirmation.to, ['buyer@example.com']);
  assert.ok(mail.some((m) => m.subject.startsWith(`New order ${id}`)));
  const html = fs.readFileSync(path.join(dir, 'outbox', fs.readdirSync(path.join(dir, 'outbox')).find((n) => n.endsWith(`order-${id}-confirmation`)), 'message.html'), 'utf8');
  assert.ok(html.includes(`AED ${first.json.order.totalAmount.toFixed(2)}`), 'email shows the server total');

  const retry = await post('/api/orders', order, { 'Idempotency-Key': 'email-key-1' });
  assert.equal(retry.status, 200);
  assert.equal(outbox().length, 2, 'a retried checkout sends no new emails');
  const records = JSON.parse(fs.readFileSync(path.join(dir, 'emails.json'), 'utf8'));
  assert.equal(records[`order-${id}-confirmation`].status, 'sent');
});

test('a wholesale enquiry notifies staff; a newsletter sign-up sends nothing', async () => {
  const before = outbox().length;
  const enquiry = await post('/api/inquiries', { type: 'wholesale', name: 'Shop Owner', email: 'owner@shop.test', phone: '+971501234567', message: 'Please quote 50 cartons of cups.', details: { business: 'Test Shop' } });
  assert.equal(enquiry.status, 201);
  assert.equal(outbox().length, before + 1);
  assert.ok(outbox().some((m) => m.subject === 'Wholesale enquiry from Shop Owner'));
  const news = await post('/api/inquiries', { type: 'newsletter', email: 'reader@test.test' });
  assert.equal(news.status, 201);
  assert.equal(outbox().length, before + 1);
});

test('the welcome email and invoice downloads need a signed-in customer', async () => {
  assert.equal((await post('/api/account/welcome', {})).status, 401);
  const r = await fetch(`${base}/api/account/orders/IP-ANY/invoice.pdf`);
  assert.equal(r.status, 401);
  assert.equal((await fetch(`${base}/api/admin/orders/IP-ANY/invoice.pdf`)).status, 401);
});

test('newsletter unsubscribe marks the sign-up, and answers the same for unknown addresses', async () => {
  await post('/api/inquiries', { type: 'newsletter', email: 'Leaving@Test.test' });
  const signups = () => Object.values(JSON.parse(fs.readFileSync(path.join(dir, 'inquiries.json'), 'utf8'))).filter((i) => i.type === 'newsletter' && i.email === 'leaving@test.test');
  assert.equal(signups().length, 1);
  assert.equal(signups()[0].unsubscribedAt, undefined);

  const done = await post('/api/newsletter/unsubscribe', { email: ' LEAVING@test.test ' });
  assert.equal(done.status, 200);
  assert.ok(signups()[0].unsubscribedAt, 'the sign-up is marked unsubscribed');
  assert.equal(signups()[0].email, 'leaving@test.test', 'nothing else changes');

  const unknown = await post('/api/newsletter/unsubscribe', { email: 'never-signed-up@test.test' });
  assert.equal(unknown.status, 200);
  assert.equal(unknown.json.message, done.json.message, 'no hint about who is on the list');

  for (const email of ['', 'not-an-email', 42, null]) assert.equal((await post('/api/newsletter/unsubscribe', { email })).status, 400);
});
