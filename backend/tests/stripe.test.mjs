// Card payments with Stripe Checkout, end to end, on a throwaway data folder and a local stand-in
// for Stripe's API: no request leaves this machine and nothing is charged. Webhooks are signed with
// a test secret the same way Stripe signs them. Runs on the file store, or PostgreSQL with npm run test:pg.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import Stripe from 'stripe';
import { lineItems, stripeEvent } from '../lib/stripe.js';

const WEBHOOK_SECRET = 'whsec_test_only_not_a_real_secret';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-stripe-'));
process.env.ALLOW_GUEST_ORDERS = '1';
process.env.LOCAL_DATA_DIR = dir;
process.env.STRIPE_SECRET_KEY = 'sk_test_fake_key_for_tests';
process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify({
  'card-cup': { handle: 'card-cup', title: 'Card Cup', sku: 'CARD-CUP', price: 10, channel: 'retail', status: 'active', in_stock: true, stock: 5, category: 'test' },
}));

// The stand-in for api.stripe.com: records each Checkout Session request and answers like Stripe.
const sessions = [];
let failNext = false;
const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => { body += chunk; });
  req.on('end', () => {
    if (req.method !== 'POST' || req.url !== '/v1/checkout/sessions') return res.writeHead(404).end('{}');
    if (failNext) {
      failNext = false;
      res.writeHead(500, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ error: { type: 'api_error', message: 'Stripe is down (test)' } }));
    }
    const form = new URLSearchParams(body);
    const id = `cs_test_${sessions.length + 1}`;
    sessions.push({ form, idempotencyKey: req.headers['idempotency-key'] });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ id, object: 'checkout.session', url: `https://checkout.stripe.test/pay/${id}`, expires_at: Number(form.get('expires_at')) }));
  });
});

let server;
let base;
let createStore;
// A fresh handle on the server's database for each check (the file store caches what it has read).
const db = () => createStore({ isProduction: false, env: { ...process.env, STORE_TEST_FIXTURES: '' } });
before(async () => {
  await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve));
  process.env.STRIPE_API_BASE = `http://127.0.0.1:${mock.address().port}`;
  const { app } = await import('../server.js');
  ({ createStore } = await import('../lib/store.js'));
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server?.close();
  mock.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const call = async (p, { method = 'GET', body, headers = {}, raw } = {}) => {
  const r = await fetch(base + p, { method, headers: { ...(body || raw ? { 'content-type': 'application/json' } : {}), ...headers }, body: raw ?? (body ? JSON.stringify(body) : undefined) });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const checkout = (quantity, key) => call('/api/checkout/session', {
  method: 'POST',
  headers: { 'Idempotency-Key': key },
  body: {
    items: [{ handle: 'card-cup', quantity, price: 0.01 }],
    customer: { name: 'Card Buyer', email: 'card@example.com', phone: '+971501234567' },
    shippingAddress: { emirate: 'Sharjah', city: 'Sharjah', address: 'Industrial Area 12, Street 1', buildingVilla: 'Unit 1' },
    paymentMethod: 'cash_on_delivery', // ignored: this route is always card
  },
});
const stock = async () => (await db().get('products', 'card-cup')).stock;
const saved = (id) => db().get('orders', id);
let firstOrderId;
const stripe = new Stripe('sk_test_fake_key_for_tests');
let events = 0;
const webhook = (type, order, { amount = order.totalAmount, secret = WEBHOOK_SECRET, id = `evt_test_${++events}`, paymentStatus = 'paid' } = {}) => {
  const payload = JSON.stringify({
    id, object: 'event', type,
    data: { object: { id: order.stripeSessionId, object: 'checkout.session', client_reference_id: order.orderId, metadata: { orderId: order.orderId }, amount_total: Math.round(amount * 100), currency: 'aed', payment_status: type === 'checkout.session.completed' ? paymentStatus : 'unpaid', payment_intent: 'pi_test_1' } },
  });
  return { id, send: () => call('/api/webhooks/stripe', { method: 'POST', raw: payload, headers: { 'stripe-signature': stripe.webhooks.generateTestHeaderString({ payload, secret }) } }) };
};

test('the storefront offers card payment when Stripe is set up', async () => {
  const r = await call('/api/storefront');
  assert.equal(r.json.settings.payments.card, true);
});

test('a card checkout saves a pending order, reserves stock and opens a Checkout Session in AED fils', async () => {
  const r = await checkout(2, 'card-key-1');
  assert.equal(r.status, 201);
  assert.equal(r.json.url, 'https://checkout.stripe.test/pay/cs_test_1');
  const order = await saved(r.json.orderId);
  firstOrderId = order.orderId;
  assert.deepEqual([order.paymentMethod, order.paymentStatus, order.orderStatus], ['card', 'pending', 'pending']);
  assert.equal(order.subtotal, 20); // the browser's price is ignored
  assert.equal(order.stripeSessionId, 'cs_test_1');
  assert.equal(await stock(), 3);
  const { form, idempotencyKey } = sessions[0];
  assert.equal(idempotencyKey, `checkout-${order.orderId}`);
  assert.equal(form.get('mode'), 'payment');
  assert.equal(form.get('metadata[orderId]'), order.orderId);
  assert.equal(form.get('line_items[0][price_data][currency]'), 'aed');
  assert.equal(form.get('line_items[0][price_data][unit_amount]'), '1000');
  assert.equal(form.get('line_items[0][quantity]'), '2');
  assert.equal(form.get('success_url'), `https://shop.idealpack.example/order-confirmation/${order.orderId}?session_id={CHECKOUT_SESSION_ID}`);
  assert.equal(form.get('cancel_url'), `https://shop.idealpack.example/checkout?payment=cancelled&order=${order.orderId}`);
  let fils = 0;
  for (let i = 0; form.has(`line_items[${i}][quantity]`); i += 1) fils += Number(form.get(`line_items[${i}][price_data][unit_amount]`)) * Number(form.get(`line_items[${i}][quantity]`));
  assert.equal(fils, Math.round(order.totalAmount * 100), 'Stripe charges exactly the order total');

  // The same checkout sent again: the same order and payment page, no second reservation.
  const again = await checkout(2, 'card-key-1');
  assert.equal(again.status, 200);
  assert.equal(again.json.url, r.json.url);
  assert.equal(await stock(), 3);
});

test('a signed checkout.session.completed marks the order paid once; stock is not taken twice', async () => {
  const order = await saved(firstOrderId);
  const paid = webhook('checkout.session.completed', order);
  const r = await paid.send();
  assert.equal(r.status, 200);
  assert.equal(r.json.paymentStatus, 'paid');
  const after = await saved(order.orderId);
  assert.deepEqual([after.paymentStatus, after.paymentProvider, after.paymentReference], ['paid', 'stripe', 'pi_test_1']);
  assert.ok(after.paidAt);
  assert.equal(await stock(), 3);
  const repeat = await paid.send();
  assert.equal(repeat.status, 200);
  assert.equal(repeat.json.duplicate, true);
  // A later expiry notice for a paid order changes nothing.
  const expired = await webhook('checkout.session.expired', after).send();
  assert.equal(expired.status, 409);
  assert.equal((await saved(order.orderId)).paymentStatus, 'paid');
  assert.equal(await stock(), 3);
});

test('an expired session cancels the unpaid order and puts its stock back, once', async () => {
  const r = await checkout(1, 'card-key-2');
  assert.equal(await stock(), 2);
  const order = await saved(r.json.orderId);
  const expired = webhook('checkout.session.expired', order);
  assert.equal((await expired.send()).status, 200);
  const after = await saved(order.orderId);
  assert.deepEqual([after.paymentStatus, after.orderStatus, after.restocked], ['failed', 'cancelled', true]);
  assert.equal(await stock(), 3);
  assert.equal((await expired.send()).json.duplicate, true);
  // A second, different failure event for the same order: nothing more goes back.
  assert.equal((await webhook('checkout.session.async_payment_failed', after).send()).status, 200);
  assert.equal(await stock(), 3);
});

test('webhooks with a bad signature, a wrong amount or an unpaid completion change nothing', async () => {
  const r = await checkout(1, 'card-key-3');
  const order = await saved(r.json.orderId);
  assert.equal((await webhook('checkout.session.completed', order, { secret: 'whsec_wrong' }).send()).status, 400);
  assert.equal((await call('/api/webhooks/stripe', { method: 'POST', raw: '{}' })).status, 400);
  assert.equal((await webhook('checkout.session.completed', order, { amount: 0.5 }).send()).status, 409);
  // A delayed payment method: completed, but not paid yet.
  assert.equal((await webhook('checkout.session.completed', order, { paymentStatus: 'unpaid' }).send()).status, 200);
  assert.equal((await saved(order.orderId)).paymentStatus, 'pending');
});

test('when Stripe fails, the order is cancelled, its stock returned, and nothing is charged', async () => {
  const before = await stock();
  failNext = true;
  const r = await checkout(1, 'card-key-4');
  assert.equal(r.status, 502);
  assert.match(r.json.error, /not been charged/);
  assert.equal(await stock(), before);
  const order = (await db().all('orders')).find((item) => item.paymentStatus === 'failed' && !item.stripeSessionId);
  assert.deepEqual([order.orderStatus, order.restocked], ['cancelled', true]);
});

test('line items: one per product plus delivery and added VAT; one line for the total with a coupon', () => {
  const order = { orderId: 'IP-1', totalAmount: 36.75, discount: 0, deliveryFee: 15, pricesIncludeVat: false, vatIncluded: 1.75, vatRate: 5, items: [{ title: 'Cup', price: 10, quantity: 2, lineTotal: 20 }] };
  assert.deepEqual(lineItems(order).map((line) => [line.price_data.product_data.name, line.price_data.unit_amount, line.quantity]), [['Cup', 1000, 2], ['Delivery', 1500, 1], ['VAT (5%)', 175, 1]]);
  assert.deepEqual(lineItems({ ...order, discount: 2, totalAmount: 34.75 }).map((line) => [line.price_data.unit_amount, line.quantity]), [[3475, 1]]);
});

test('Stripe events map to payment events; others are ignored', () => {
  const session = { metadata: { orderId: 'IP-260101-ABCDEF' }, amount_total: 2575, currency: 'aed', payment_status: 'paid', payment_intent: 'pi_1' };
  assert.deepEqual(stripeEvent({ id: 'evt_123456', type: 'checkout.session.completed', data: { object: session } }), { id: 'evt_123456', type: 'payment.succeeded', orderId: 'IP-260101-ABCDEF', amount: 25.75, currency: 'AED', reference: 'pi_1' });
  assert.equal(stripeEvent({ id: 'evt_123456', type: 'checkout.session.expired', data: { object: session } }).type, 'payment.failed');
  assert.equal(stripeEvent({ id: 'evt_123456', type: 'customer.created', data: { object: {} } }), null);
});
