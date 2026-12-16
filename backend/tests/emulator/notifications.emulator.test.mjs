// The order server on the Firestore driver, against the Auth and Firestore emulators under a
// demo- project (which can never reach a real Firebase project). Emails go to a temporary
// outbox folder. Run from backend/: npm run test:emulator
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST, 'Run inside `firebase emulators:exec` (npm run test:emulator).');
const PROJECT = 'demo-idealpack';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-emu-mail-'));
Object.assign(process.env, { FIREBASE_PROJECT_ID: PROJECT, GCLOUD_PROJECT: PROJECT, STORE_DRIVER: 'firestore', LOCAL_DATA_DIR: dir, FIREBASE_SERVICE_ACCOUNT_KEY: path.join(dir, 'no-key.json'), TRUST_PROXY_HOPS: '1', ALLOW_GUEST_ORDERS: '1' });
delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
delete process.env.EMAIL_PROVIDER;

const { admin } = await import('../../firebaseConfig.js');
assert.equal(admin.app().options.projectId, PROJECT, 'the server must be on the demo project');
const db = admin.firestore();

let server;
let base;
const users = {};
const PASSWORD = `pw-${Math.random().toString(36).slice(2)}A1`;

async function account(key, role) {
  const email = `${key}@test.ideal`;
  const user = await admin.auth().createUser({ email, password: PASSWORD, displayName: key });
  if (role) await db.doc(`admins/${user.uid}`).set({ role, email, active: true });
  const r = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }) });
  users[key] = { uid: user.uid, email, token: (await r.json()).idToken };
}

const call = async (p, { method = 'GET', body, as, headers = {} } = {}) => {
  const r = await fetch(base + p, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(as ? { Authorization: `Bearer ${users[as].token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const type = r.headers.get('content-type') || '';
  return { status: r.status, type, json: type.includes('json') ? await r.json() : null, bytes: type.includes('pdf') ? Buffer.from(await r.arrayBuffer()) : null };
};
const orderBody = (email) => ({ items: [{ handle: 'emu-cup', quantity: 2 }], customer: { name: 'Emulator Buyer', email, phone: '+971501234567' }, shippingAddress: { emirate: 'Dubai', city: 'Dubai', address: 'Street 1, Al Quoz', buildingVilla: 'Unit 2' }, paymentMethod: 'cash_on_delivery' });
const outbox = () => (fs.existsSync(path.join(dir, 'outbox')) ? fs.readdirSync(path.join(dir, 'outbox')).map((name) => JSON.parse(fs.readFileSync(path.join(dir, 'outbox', name, 'meta.json'), 'utf8'))) : []);

before(async () => {
  // Created before the server starts: its catalogue is cached for 60 seconds.
  await db.doc('products/emu-last').set({ handle: 'emu-last', title: 'Last Units', sku: 'EMU-LAST', price: 15, channel: 'retail', status: 'active', in_stock: true, stock: 3, category: 'test' });
  await db.doc('products/emu-cup').set({ handle: 'emu-cup', title: 'Emulator Cup', sku: 'EMU-1', price: 20, channel: 'retail', status: 'active', in_stock: true, stock: 100, category: 'test' });
  await account('admin', 'admin');
  await account('orders', 'order_manager');
  await account('products', 'product_manager');
  await account('alice', null);
  await account('bob', null);
  const { app } = await import('../../server.js');
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

let orderId;

test('a signed-in order on Firestore sends the confirmation and staff emails', async () => {
  const r = await call('/api/orders', { method: 'POST', body: orderBody(users.alice.email), as: 'alice', headers: { 'Idempotency-Key': 'emu-order-1' } });
  assert.equal(r.status, 201);
  orderId = r.json.order.orderId;
  const emails = (await db.collection('emails').where('orderId', '==', orderId).get()).docs.map((d) => d.data());
  assert.deepEqual(emails.map((e) => e.status).sort(), ['sent', 'sent']);
  assert.equal(outbox().length, 2);
});

test('status changes through the admin API email the customer, then invoice at delivery', async () => {
  for (const status of ['confirmed', 'processing', 'packed', 'shipped']) {
    const r = await call(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { status }, as: 'orders' });
    assert.equal(r.status, 200, status);
    assert.equal(r.json.notification.emails[0].status, 'sent', status);
  }
  const delivered = await call(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { status: 'delivered' }, as: 'orders' });
  assert.equal(delivered.json.invoice.number, 'INV-000001');
  const invoice = (await db.doc('invoices/INV-000001').get()).data();
  const saved = (await db.doc(`orders/${orderId}`).get()).data();
  assert.equal(invoice.totals.total, saved.totalAmount, 'invoice total is the stored order total');
  assert.equal(invoice.totals.vat, saved.vatIncluded);
  assert.equal(invoice.lines[0].unitPrice, 20);
  assert.ok(outbox().some((m) => m.subject.includes('INV-000001') && m.attachments.includes('INV-000001.pdf')));
});

test('calling notify again after the dashboard saved a change sends nothing new', async () => {
  const before = outbox().length;
  const r = await call(`/api/admin/orders/${orderId}/notify`, { method: 'POST', as: 'admin' });
  assert.equal(r.status, 200);
  assert.ok(r.json.emails.every((e) => e.status === 'duplicate'));
  assert.equal(outbox().length, before);
});

test('customers download only their own invoice', async () => {
  const own = await call(`/api/account/orders/${orderId}/invoice.pdf`, { as: 'alice' });
  assert.equal(own.status, 200);
  assert.match(own.type, /application\/pdf/);
  assert.equal(own.bytes.subarray(0, 5).toString(), '%PDF-');
  assert.equal((await call(`/api/account/orders/${orderId}/invoice.pdf`, { as: 'bob' })).status, 404, 'another customer gets "not found"');
  assert.equal((await call(`/api/account/orders/${orderId}/invoice.pdf`)).status, 401);
  const list = await call('/api/account/orders', { as: 'alice' });
  assert.equal(list.json.orders[0].invoice.number, 'INV-000001');
  assert.equal((await call('/api/account/orders', { as: 'bob' })).json.orders.length, 0);
});

test('staff invoice access follows the roles', async () => {
  const pdf = `/api/admin/orders/${orderId}/invoice.pdf`;
  assert.equal((await call(pdf, { as: 'admin' })).status, 200);
  assert.equal((await call(pdf, { as: 'orders' })).status, 200);
  assert.equal((await call(pdf, { as: 'products' })).status, 403);
  assert.equal((await call(pdf, { as: 'alice' })).status, 403, 'a customer has no admin access');
  assert.equal((await call(`/api/admin/orders/${orderId}/invoice/resend`, { method: 'POST', body: {}, as: 'products' })).status, 403);
  const resend = await call(`/api/admin/orders/${orderId}/invoice/resend`, { method: 'POST', body: {}, as: 'orders' });
  assert.equal(resend.json.status, 'sent');
  assert.equal((await call('/api/admin/emails', { as: 'products' })).status, 403);
  assert.ok((await call(`/api/admin/emails?orderId=${orderId}`, { as: 'orders' })).json.emails.length >= 7);
});

test('email and invoice settings: admins only, and the provider key is never shown', async () => {
  assert.equal((await call('/api/admin/notification-settings', { as: 'orders' })).status, 403);
  assert.equal((await call('/api/admin/notification-settings', { method: 'PUT', body: {}, as: 'orders' })).status, 403);
  const saved = await call('/api/admin/notification-settings', { method: 'PUT', body: { email: { adminRecipients: 'ops@test.ideal' }, invoice: { legalName: 'Emulator Trading LLC', trn: '100000000000003', prefix: 'EMU' } }, as: 'admin' });
  assert.equal(saved.status, 200);
  assert.equal(saved.json.settings.invoice.trn, '100000000000003');
  assert.equal(JSON.stringify(saved.json.provider).match(/key/i), null);
  const preview = await call('/api/admin/emails/preview/shipped', { as: 'admin' });
  assert.match(preview.json.subject, /on the way/);
  assert.equal((await call('/api/admin/emails/preview/shipped', { as: 'orders' })).status, 403);
  // Private settings are server-only: the security rules deny every browser.
  assert.ok((await db.doc('privateSettings/notifications').get()).exists);
});

test('invoice numbers stay unique and sequential under concurrent requests (Firestore transactions)', async () => {
  const ids = [];
  for (let i = 0; i < 5; i += 1) {
    const r = await call('/api/orders', { method: 'POST', body: orderBody(users.alice.email), as: 'alice', headers: { 'Idempotency-Key': `emu-batch-${i}` } });
    ids.push(r.json.order.orderId);
    await db.doc(`orders/${r.json.order.orderId}`).update({ orderStatus: 'confirmed' });
  }
  const results = await Promise.all(ids.map((id) => call(`/api/admin/orders/${id}/invoice`, { method: 'POST', as: 'admin' })));
  const numbers = results.map((r) => r.json.invoice.number).sort();
  assert.deepEqual(numbers, ['EMU-000002', 'EMU-000003', 'EMU-000004', 'EMU-000005', 'EMU-000006']);
  const again = await call(`/api/admin/orders/${ids[0]}/invoice`, { method: 'POST', as: 'admin' });
  assert.equal(again.status, 200);
  assert.equal(again.json.created, false);
});

test('cancelling an invoiced order issues a credit note with the cancellation email', async () => {
  const id = (await db.collection('orders').where('invoice.number', '==', 'EMU-000002').get()).docs[0].id;
  const r = await call(`/api/admin/orders/${id}`, { method: 'PATCH', body: { status: 'cancelled' }, as: 'admin' });
  assert.equal(r.json.creditNote.number, 'CN-000001');
  const credit = (await db.doc('invoices/CN-000001').get()).data();
  assert.equal(credit.relatesTo, 'EMU-000002');
  assert.equal(credit.seller.trn, '100000000000003');
  assert.ok(outbox().some((m) => m.subject.includes('cancelled') && m.attachments.includes('CN-000001.pdf')));
  assert.equal((await call(`/api/account/orders/${id}/invoice.pdf?doc=credit-note`, { as: 'alice' })).status, 200);
});

test('wholesale approval email and failed-email retry', async () => {
  await db.doc(`customers/${users.bob.uid}`).set({ uid: users.bob.uid, email: users.bob.email, name: 'Bob', wholesale: { status: 'approved', businessName: 'Bob Cafe', reviewedAt: new Date().toISOString() } });
  assert.equal((await call(`/api/admin/customers/${users.bob.uid}/wholesale-email`, { method: 'POST', as: 'orders' })).status, 403, 'only admins decide wholesale');
  const sent = await call(`/api/admin/customers/${users.bob.uid}/wholesale-email`, { method: 'POST', as: 'admin' });
  assert.equal(sent.json.status, 'sent');
  // A record left failed (as after a provider outage) is retried by staff.
  await db.doc('emails/manual-failed').set({ type: 'welcome', template: 'welcome', to: ['bob@test.ideal'], refs: { name: 'Bob' }, status: 'failed', attempts: 1, lastError: 'provider unavailable', createdAt: new Date().toISOString(), nextAttemptAt: null });
  const retry = await call('/api/admin/emails/manual-failed/retry', { method: 'POST', as: 'orders' });
  assert.equal(retry.json.status, 'sent');
  assert.equal((await db.doc('emails/manual-failed').get()).data().attempts, 2);
});

test('rate limits are shared by every server instance (Firestore counters)', async () => {
  const { createStore } = await import('../../lib/store.js');
  const { createRateLimiter } = await import('../../lib/security.js');
  const shared = createStore({ db, hasCredentials: true, isProduction: false });
  const instanceA = createRateLimiter({ store: shared });
  const instanceB = createRateLimiter({ store: shared });
  assert.equal(instanceA.shared, true);
  const rule = { name: 'emulator-shared', windowMs: 60000, max: 5 };
  const results = [];
  for (let i = 0; i < 6; i += 1) results.push((await (i % 2 ? instanceB : instanceA).hit(rule, '203.0.113.9')).allowed);
  assert.deepEqual(results, [true, true, true, true, true, false], 'the 6th request is refused even though each instance saw only 3');
  // Concurrent hits are counted exactly (Firestore transactions).
  const burst = await Promise.all(Array.from({ length: 8 }, (_, i) => (i % 2 ? instanceB : instanceA).hit({ ...rule, name: 'emulator-burst' }, 'x')));
  assert.equal(burst.filter((r) => r.allowed).length, 5);
});

test('concurrent orders for the last units: exactly the stock is sold, never below zero', async () => {
  const buyers = Array.from({ length: 8 }, (_, i) => call('/api/orders', {
    method: 'POST',
    body: { ...orderBody(`racer${i}@test.ideal`), items: [{ handle: 'emu-last', quantity: 1 }], customer: { name: 'Racer', email: `racer${i}@test.ideal`, phone: `+97150${4000000 + i}` } },
    headers: { 'Idempotency-Key': `emu-race-${i}`, 'X-Forwarded-For': `198.51.100.${60 + i}` },
  }));
  const responses = await Promise.all(buyers);
  const statuses = responses.map((r) => r.status);
  assert.equal(statuses.filter((s) => s === 201).length, 3, responses.map((r) => `${r.status} ${r.json?.error ?? ''}`).join(' | '));
  assert.ok(statuses.filter((s) => s !== 201).every((s) => s === 409), statuses.join(','));
  const product = (await db.doc('products/emu-last').get()).data();
  assert.equal(product.stock, 0);
  assert.equal(product.in_stock, false);
  const moves = (await db.collection('inventoryMovements').where('handle', '==', 'emu-last').get()).size;
  assert.equal(moves, 3, 'one stock movement per successful order');
});

// SAMPLE_PDF_DIR=<folder> npm run test:emulator saves the documents issued above, for review.
test('sample PDFs from the emulator orders', { skip: !process.env.SAMPLE_PDF_DIR }, async () => {
  fs.mkdirSync(process.env.SAMPLE_PDF_DIR, { recursive: true });
  const docs = (await db.collection('invoices').get()).docs.map((d) => d.id);
  const { renderPdf } = await import('../../lib/invoice.js');
  for (const number of docs) fs.writeFileSync(path.join(process.env.SAMPLE_PDF_DIR, `${number}.pdf`), await renderPdf((await db.doc(`invoices/${number}`).get()).data()));
  assert.ok(docs.includes('INV-000001') && docs.includes('CN-000001'));
});
