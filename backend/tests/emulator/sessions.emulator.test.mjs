// Customer sessions and permissions on the order server, against the Auth and Firestore emulators
// under a demo- project (which can never reach a real Firebase project). Guest orders are off here,
// as in production. Run from backend/: npm run test:emulator
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST, 'Run inside `firebase emulators:exec` (npm run test:emulator).');
const PROJECT = 'demo-idealpack';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-emu-sessions-'));
Object.assign(process.env, { FIREBASE_PROJECT_ID: PROJECT, GCLOUD_PROJECT: PROJECT, STORE_DRIVER: 'firestore', LOCAL_DATA_DIR: dir, FIREBASE_SERVICE_ACCOUNT_KEY: path.join(dir, 'no-key.json'), TRUST_PROXY_HOPS: '1' });
for (const name of ['GOOGLE_APPLICATION_CREDENTIALS', 'EMAIL_PROVIDER', 'ALLOW_GUEST_ORDERS']) delete process.env[name];

const { admin } = await import('../../firebaseConfig.js');
assert.equal(admin.app().options.projectId, PROJECT, 'the server must be on the demo project');
const db = admin.firestore();
const PASSWORD = `pw-${Math.random().toString(36).slice(2)}A1`;
const users = {};
let server;
let base;
let caller = 0;

async function signIn(email) {
  const r = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }) });
  return (await r.json()).idToken;
}
async function account(key) {
  const email = `session-${key}@test.ideal`;
  const { uid } = await admin.auth().createUser({ email, password: PASSWORD });
  users[key] = { uid, email, token: await signIn(email) };
}
// A different address each time, so these tests never meet the per-address limits.
const call = async (p, { method = 'GET', body, token, headers = {} } = {}) => {
  caller += 1;
  const r = await fetch(base + p, { method, headers: { 'x-forwarded-for': `10.9.0.${caller}`, ...(body ? { 'content-type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const order = (key, items, extra = {}) => ({ items, customer: { name: 'Session Buyer', email: users[key].email, phone: PHONES[key] ?? '+971505550009' }, shippingAddress: { emirate: 'Dubai', city: 'Dubai', address: 'Street 1, Al Quoz', buildingVilla: 'Unit 2' }, paymentMethod: 'cash_on_delivery', ...extra });
// Their own numbers: orders are limited per phone number, across all the emulator tests.
const PHONES = { alice: '+971505550001', bob: '+971505550002' };
const CUP = [{ handle: 'ses-cup', quantity: 1 }];
const PACK = [{ handle: 'ses-cup', quantity: 1, mode: 'wholesale' }];

before(async () => {
  await db.doc('products/ses-cup').set({ handle: 'ses-cup', title: 'Session Cup', sku: 'SES-1', price: 20, wholesale: { price: 12, moq: 1 }, channel: 'both', status: 'active', in_stock: true, stock: 100, category: 'test' });
  for (const key of ['alice', 'bob', 'ended', 'disabled', 'removed']) await account(key);
  const { app } = await import('../../server.js');
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('no sign-in, or a forged or altered one, is refused everywhere', async () => {
  const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: users.alice.uid, user_id: users.alice.uid, auth_time: now, iat: now, exp: now + 3600 };
  const token = (more) => `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ ...claims, ...more })}.`;
  const bad = [undefined, 'nonsense', users.alice.uid, token({ exp: now - 60, iat: now - 3700 }), token({ aud: 'other-project' }), token({ iss: 'https://evil.example' })];
  for (const value of bad) {
    for (const route of ['/api/account', '/api/account/orders', '/api/account/orders/x', '/api/account/orders/x/invoice.pdf']) assert.equal((await call(route, { token: value })).status, 401, route);
    assert.equal((await call('/api/orders', { method: 'POST', body: order('alice', CUP), token: value })).status, 401);
    assert.equal((await call('/api/admin/orders', { token: value })).status, 401);
  }
  assert.equal((await db.collection('orders').where('customer.email', '==', users.alice.email).get()).size, 0);
});

test('an ended session, a disabled account and a deleted account stop working at once', async () => {
  for (const key of ['ended', 'disabled', 'removed']) assert.equal((await call('/api/account', { token: users[key].token })).status, 200, key);
  // Sessions are compared in whole seconds.
  await new Promise((resolve) => setTimeout(resolve, 1100));
  await admin.auth().revokeRefreshTokens(users.ended.uid);
  await admin.auth().updateUser(users.disabled.uid, { disabled: true });
  await admin.auth().deleteUser(users.removed.uid);
  for (const key of ['ended', 'disabled', 'removed']) {
    assert.equal((await call('/api/account', { token: users[key].token })).status, 401, key);
    assert.equal((await call('/api/orders', { method: 'POST', body: order(key, CUP), token: users[key].token })).status, 401, key);
  }
  await new Promise((resolve) => setTimeout(resolve, 1100));
  assert.equal((await call('/api/account', { token: await signIn(users.ended.email) })).status, 200, 'signing in again works');
});

test('the customer comes from the token: IDs and roles in the request change nothing', async () => {
  const placed = await call('/api/orders', { method: 'POST', body: order('alice', CUP, { customerUid: users.bob.uid, uid: users.bob.uid, role: 'admin', totalAmount: 0.01 }), token: users.alice.token, headers: { 'Idempotency-Key': 'session-a-1' } });
  assert.equal(placed.status, 201, JSON.stringify(placed.json));
  const { orderId } = placed.json.order;
  const saved = (await db.doc(`orders/${orderId}`).get()).data();
  assert.equal(saved.customerUid, users.alice.uid);
  assert.equal(saved.subtotal, 20);
  assert.equal((await call(`/api/account/orders/${orderId}`, { token: users.alice.token })).status, 200);
  assert.equal((await call(`/api/account/orders/${orderId}?uid=${users.alice.uid}`, { token: users.bob.token })).status, 404);
  assert.equal((await call(`/api/account/orders?uid=${users.alice.uid}`, { token: users.bob.token })).json.orders.length, 0);
  const replay = await call('/api/orders', { method: 'POST', body: order('bob', CUP), token: users.bob.token, headers: { 'Idempotency-Key': 'session-a-1' } });
  assert.equal(replay.status, 409, 'another customer can’t fetch the order by repeating its request');
  assert.equal(JSON.stringify(replay.json).includes(orderId), false);
  assert.equal((await call('/api/admin/orders', { token: users.alice.token })).status, 403);
});

test('wholesale: the approval saved in the database decides, not the request', async () => {
  const profile = db.doc(`customers/${users.bob.uid}`);
  const buy = (n) => call('/api/orders', { method: 'POST', body: order('bob', PACK, { wholesale: { status: 'approved' } }), token: users.bob.token, headers: { 'Idempotency-Key': `session-b-${n}` } });
  assert.equal((await buy(0)).status, 403, 'no profile');
  for (const status of ['none', 'pending', 'rejected']) {
    await profile.set({ uid: users.bob.uid, email: users.bob.email, wholesale: { status } });
    assert.equal((await buy(status)).status, 403, status);
  }
  // Sending shop details through the API is a request, never an approval.
  const asked = await call('/api/account', { method: 'PUT', token: users.bob.token, body: { businessName: 'Bob Trading', phone: '0501234567', emirate: 'Dubai', area: 'Al Quoz', address: 'Street 5, Shop 2', status: 'approved', wholesale: { status: 'approved' } } });
  assert.equal(asked.json.wholesaleStatus, 'pending');
  assert.equal((await buy('asked')).status, 403);
  await profile.set({ uid: users.bob.uid, email: users.bob.email, wholesale: { status: 'approved', businessName: 'Bob Trading' } });
  const done = await buy('approved');
  assert.equal(done.status, 201, JSON.stringify(done.json));
  assert.equal(done.json.order.items[0].price, 12);
  const retail = await call('/api/orders', { method: 'POST', body: order('alice', CUP), token: users.alice.token, headers: { 'Idempotency-Key': 'session-a-2' } });
  assert.equal(retail.json.order.items[0].price, 20, 'retail customers pay the retail price');
});
