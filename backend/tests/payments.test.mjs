// The card payment webhook: off by default, signed, applied once, never trusting the amount.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { PaymentError, parseEvent, paymentUpdate, verifySignature } from '../lib/payments.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-payments-'));
process.env.STORE_DRIVER = 'file';
process.env.ALLOW_GUEST_ORDERS = '1';
process.env.LOCAL_DATA_DIR = dir;
delete process.env.EMAIL_PROVIDER;
delete process.env.PAYMENT_PROVIDER;
delete process.env.PAYMENT_WEBHOOK_SECRET;
fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify({ 'test-cup': { handle: 'test-cup', title: 'Test Cup', sku: 'TEST-CUP', price: 10, channel: 'retail', status: 'active', in_stock: true, stock: 50, category: 'test' } }));
const SECRET = 'whsec_test_only_not_a_real_secret';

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

const sign = (raw, t = Math.floor(Date.now() / 1000), secret = SECRET) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;
const hook = async (event, { signature, raw = JSON.stringify(event) } = {}) => {
  const r = await fetch(`${base}/api/payments/webhook`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-payment-signature': signature ?? sign(raw) }, body: raw });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const placeOrder = async () => {
  const r = await fetch(`${base}/api/orders`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items: [{ handle: 'test-cup', quantity: 3 }], customer: { name: 'Pay Test', email: 'pay@example.com', phone: '+971501234567' }, shippingAddress: { emirate: 'Dubai', city: 'Dubai', address: 'Street 1, Building 2', buildingVilla: 'Unit 3' }, paymentMethod: 'cash_on_delivery' }) });
  return (await r.json()).order;
};
const saved = (id) => JSON.parse(fs.readFileSync(path.join(dir, 'orders.json'), 'utf8'))[id];

test('signatures: right secret and fresh timestamp only', () => {
  const raw = '{"a":1}';
  verifySignature({ secret: SECRET, rawBody: raw, header: sign(raw) });
  const bad = (header, extra = {}) => assert.throws(() => verifySignature({ secret: SECRET, rawBody: raw, header, ...extra }), PaymentError);
  bad(sign(raw, undefined, 'other-secret'));
  bad(sign('{"a":2}'));
  bad(sign(raw, Math.floor(Date.now() / 1000) - 3600), {}); // replayed an hour later
  bad('');
  bad('t=abc,v1=zz');
  assert.throws(() => verifySignature({ secret: '', rawBody: raw, header: sign(raw) }), (err) => err.status === 404);
});

test('events: checked field by field; the amount must equal the order total', () => {
  assert.throws(() => parseEvent({ id: 'x', type: 'payment.succeeded', orderId: 'IP-1', amount: 5 }), PaymentError);
  assert.throws(() => parseEvent({ id: 'evt_123456', type: 'payment.stolen', orderId: 'IP-1234', amount: 5 }), PaymentError);
  assert.throws(() => parseEvent({ id: 'evt_123456', type: 'payment.succeeded', orderId: 'IP-1234', amount: -5 }), PaymentError);
  const order = { orderId: 'IP-1234', totalAmount: 45.15, currency: 'AED', paymentStatus: 'pending' };
  const event = parseEvent({ id: 'evt_123456', type: 'payment.succeeded', orderId: 'IP-1234', amount: '45.15', currency: 'aed' });
  assert.equal(paymentUpdate(order, event, { provider: 'test' }).paymentStatus, 'paid');
  assert.throws(() => paymentUpdate(order, { ...event, amount: 1 }), (err) => err.code === 'amount_mismatch');
  assert.throws(() => paymentUpdate(order, { ...event, currency: 'USD' }), (err) => err.code === 'amount_mismatch');
  assert.equal(paymentUpdate({ ...order, paymentStatus: 'paid' }, event), null, 'already paid: nothing changes');
  assert.throws(() => paymentUpdate({ ...order, paymentStatus: 'refunded' }, event), (err) => err.code === 'bad_transition');
});

test('the webhook is switched off until a provider and secret are configured', async () => {
  const order = await placeOrder();
  const r = await hook({ id: 'evt_off_0001', type: 'payment.succeeded', orderId: order.orderId, amount: order.totalAmount, currency: 'AED' });
  assert.equal(r.status, 404);
  assert.equal(saved(order.orderId).paymentStatus, 'pending');
});

test('configured: a signed payment marks the order paid once; forged, tampered and resent events change nothing', async () => {
  process.env.PAYMENT_PROVIDER = 'testgateway';
  process.env.PAYMENT_WEBHOOK_SECRET = SECRET;
  try {
    const order = await placeOrder();
    const event = { id: 'evt_paid_0001', type: 'payment.succeeded', orderId: order.orderId, amount: order.totalAmount, currency: 'AED', reference: 'GW-REF-1' };

    assert.equal((await hook(event, { signature: sign(JSON.stringify(event), undefined, 'guessed') })).status, 401, 'forged signature');
    assert.equal((await hook({ ...event, amount: 0.01 })).status, 409, 'an underpayment is refused');
    assert.equal(saved(order.orderId).paymentStatus, 'pending');

    const first = await hook(event);
    assert.equal(first.status, 200);
    assert.deepEqual([first.json.applied, first.json.duplicate], [true, false]);
    const paid = saved(order.orderId);
    assert.equal(paid.paymentStatus, 'paid');
    assert.equal(paid.paymentReference, 'GW-REF-1');
    assert.equal(paid.paymentProvider, 'testgateway');
    assert.equal(paid.totalAmount, order.totalAmount, 'the total is never changed by a webhook');

    const again = await hook(event);
    assert.equal(again.status, 200);
    assert.deepEqual([again.json.applied, again.json.duplicate], [false, true], 'a resent webhook is recognised');
    assert.equal(saved(order.orderId).paidAt, paid.paidAt);

    assert.equal((await hook({ ...event, id: 'evt_other_0002', orderId: 'IP-DOES-NOT-EXIST' })).status, 404);
  } finally {
    delete process.env.PAYMENT_PROVIDER;
    delete process.env.PAYMENT_WEBHOOK_SECRET;
  }
});
