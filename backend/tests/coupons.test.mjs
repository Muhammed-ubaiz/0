// Coupon rules (unit) and the coupon flow through the order API (end to end, on a throwaway
// local data folder: never the production database).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { couponDiscount, redemptionIds } from '../lib/orders.js';
import { couponInput } from '../lib/validate.js';

// ---- Rules --------------------------------------------------------------------------------
const lines = [
  { handle: 'cup', mode: 'retail', lineTotal: 80 },
  { handle: 'foil', mode: 'retail', lineTotal: 20 },
  { handle: 'bulk', mode: 'wholesale', lineTotal: 300 },
];
const base = { code: 'SAVE', active: true, type: 'percent', value: 10, channel: 'both', minOrder: 0 };
const now = new Date('2026-12-09T12:00:00Z');
const refuses = (coupon, message, options = {}) => assert.throws(() => couponDiscount(coupon, lines, 400, { now, ...options }), (e) => e.status === 422 && message.test(e.message));

test('coupon messages: invalid, switched off, not yet active, expired, used up, already used', () => {
  refuses(null, /not valid/);
  refuses({ code: 'NOPE', missing: true }, /not valid/);
  refuses({ ...base, active: false }, /no longer available/);
  refuses({ ...base, startsAt: '2026-12-10T00:00:00Z' }, /not active yet/);
  refuses({ ...base, endsAt: '2026-12-01T00:00:00Z' }, /expired/);
  refuses({ ...base, usageLimit: 5, used: 5 }, /usage limit/);
  refuses({ ...base, perCustomerLimit: 1 }, /already used this coupon/, { customerUses: 1 });
  refuses({ ...base, perCustomerLimit: 2 }, /2 times/, { customerUses: 2 });
  assert.equal(couponDiscount({ ...base, perCustomerLimit: 2 }, lines, 400, { now, customerUses: 1 }), 40);
  refuses({ ...base, minOrder: 500 }, /minimum order of AED 500\.00/);
});

test('percentage and fixed discounts, with a cap, never more than the eligible goods', () => {
  assert.equal(couponDiscount(base, lines, 400, { now }), 40);
  assert.equal(couponDiscount({ ...base, maxDiscount: 25 }, lines, 400, { now }), 25);
  assert.equal(couponDiscount({ ...base, type: 'fixed', value: 30 }, lines, 400, { now }), 30);
  // A fixed amount bigger than the eligible goods is cut down to them (never a negative total).
  assert.equal(couponDiscount({ ...base, type: 'fixed', value: 5000, products: ['foil'] }, lines, 400, { now }), 20);
});

test('retail, wholesale, product and category restrictions', () => {
  assert.equal(couponDiscount({ ...base, channel: 'retail' }, lines, 400, { now }), 10); // 10% of 100
  assert.equal(couponDiscount({ ...base, channel: 'wholesale' }, lines, 400, { now }), 30); // 10% of 300
  assert.equal(couponDiscount({ ...base, products: ['cup'] }, lines, 400, { now }), 8);
  const findProduct = (handle) => ({ cup: { category: 'cups' }, foil: { category: 'foil' }, bulk: { category: 'cups' } })[handle];
  assert.equal(couponDiscount({ ...base, categories: ['foil'] }, lines, 400, { now, findProduct }), 2);
  refuses({ ...base, products: ['other'] }, /does not apply/);
  assert.throws(() => couponDiscount({ ...base, channel: 'wholesale' }, lines.slice(0, 2), 100, { now }), /does not apply/);
});

test('per-customer records: one per account and one per email, hashed', () => {
  const ids = redemptionIds('SAVE', { uid: 'u1', email: ' Buyer@Example.com ' });
  assert.equal(ids.length, 2);
  assert.ok(ids.every((id) => id.startsWith('SAVE__') && !id.includes('@')));
  assert.deepEqual(redemptionIds('SAVE', { email: 'buyer@example.com' }), [ids[1]]);
  assert.deepEqual(redemptionIds('SAVE', {}), []);
});

test('coupon form: per-customer limit is a whole number of at least 1', () => {
  const ok = couponInput({ code: 'save10', type: 'percent', value: 10, perCustomerLimit: '1', usageLimit: '100' });
  assert.equal(ok.code, 'SAVE10');
  assert.equal(ok.perCustomerLimit, 1);
  assert.equal(couponInput({ code: 'SAVE10', type: 'fixed', value: 5 }).perCustomerLimit, null);
  assert.throws(() => couponInput({ code: 'SAVE10', type: 'percent', value: 10, perCustomerLimit: 0 }));
  assert.throws(() => couponInput({ code: 'SAVE10', type: 'percent', value: 150 }));
});

// ---- Through the API ------------------------------------------------------------------------
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-coupons-'));
process.env.STORE_DRIVER = 'file';
process.env.ALLOW_GUEST_ORDERS = '1'; // these tests have no sign-in
process.env.LOCAL_DATA_DIR = dir;
const write = (col, docs) => fs.writeFileSync(path.join(dir, `${col}.json`), JSON.stringify(docs));
write('products', {
  'cup-retail': { handle: 'cup-retail', title: 'Retail Cup', price: 50, channel: 'retail', status: 'active', in_stock: true, category: 'cups' },
  'foil-retail': { handle: 'foil-retail', title: 'Retail Foil', price: 30, channel: 'retail', status: 'active', in_stock: true, category: 'foil' },
});
write('settings', { site: { delivery: { fee: 15, freeFrom: 200 }, tax: { vatRate: 5, pricesInclude: true } } });
write('coupons', {
  ONCE: { code: 'ONCE', active: true, type: 'percent', value: 10, channel: 'both', perCustomerLimit: 1, used: 0 },
  TWO: { code: 'TWO', active: true, type: 'fixed', value: 25, channel: 'retail', usageLimit: 2, used: 0 },
  OFF: { code: 'OFF', active: false, type: 'percent', value: 50, channel: 'both', used: 0 },
  OLD: { code: 'OLD', active: true, type: 'percent', value: 50, channel: 'both', endsAt: '2020-01-01T00:00:00Z', used: 0 },
  BULK: { code: 'BULK', active: true, type: 'percent', value: 10, channel: 'wholesale', used: 0 },
  HUGE: { code: 'HUGE', active: true, type: 'fixed', value: 9999, channel: 'both', used: 0 },
});

let server;
let api;
before(async () => {
  const { app } = await import('../server.js');
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  api = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
const post = async (p, body, headers = {}) => {
  const r = await fetch(api + p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const items = [{ handle: 'cup-retail', quantity: 2 }];
const order = (couponCode, email = 'buyer@example.com', extra = {}) => ({
  items, couponCode,
  customer: { name: 'Coupon Buyer', email, phone: '+971501234567' },
  shippingAddress: { emirate: 'Dubai', address: 'Street 1, Area' },
  paymentMethod: 'cash_on_delivery',
  ...extra,
});
const saved = (col) => JSON.parse(fs.readFileSync(path.join(dir, `${col}.json`), 'utf8'));

test('checking codes: valid, unknown, switched off, expired, wrong channel', async () => {
  const ok = await post('/api/coupons/validate', { code: 'once', items, email: 'buyer@example.com' });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.discount, 10); // 10% of AED 100
  assert.match((await post('/api/coupons/validate', { code: 'NOPE', items })).json.error, /not valid/);
  assert.match((await post('/api/coupons/validate', { code: 'OFF', items })).json.error, /no longer available/);
  assert.match((await post('/api/coupons/validate', { code: 'OLD', items })).json.error, /expired/);
  assert.match((await post('/api/coupons/validate', { code: 'BULK', items })).json.error, /does not apply/);
});

test('an order with a coupon: discount from the server, totals with delivery and VAT, use recorded', async () => {
  // The browser claims a bigger discount; only the server's counts.
  const r = await post('/api/orders', order('ONCE', 'buyer@example.com', { discount: 99 }), { 'Idempotency-Key': 'coupon-1' });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  const o = r.json.order;
  assert.equal(o.discount, 10);
  assert.equal(o.deliveryFee, 15); // AED 100 goods: below free delivery (judged before the coupon)
  assert.equal(o.totalAmount, 105); // 100 − 10 + 15
  assert.equal(o.vatIncluded, 5); // 5% inside 105
  assert.equal(saved('coupons').ONCE.used, 1);
  const use = saved('couponUses')[o.orderId];
  assert.equal(use.code, 'ONCE');
  assert.equal(use.discount, 10);
  assert.equal(use.customerEmail, 'buyer@example.com');
});

test('per-customer limit: the same email can’t use it again, at checking or at ordering', async () => {
  assert.match((await post('/api/coupons/validate', { code: 'ONCE', items, email: 'BUYER@example.com' })).json.error, /already used/);
  const r = await post('/api/orders', order('ONCE', 'Buyer@Example.com'), { 'Idempotency-Key': 'coupon-2' });
  assert.equal(r.status, 422);
  assert.match(r.json.error, /already used/);
  // Another customer can.
  assert.equal((await post('/api/orders', order('ONCE', 'other@example.com'), { 'Idempotency-Key': 'coupon-3' })).status, 201);
  assert.equal(saved('coupons').ONCE.used, 2);
});

test('total usage limit: the third use of a two-use coupon is refused', async () => {
  assert.equal((await post('/api/orders', order('TWO', 'a@example.com'), { 'Idempotency-Key': 'coupon-4' })).status, 201);
  assert.equal((await post('/api/orders', order('TWO', 'b@example.com'), { 'Idempotency-Key': 'coupon-5' })).status, 201);
  const third = await post('/api/orders', order('TWO', 'c@example.com'), { 'Idempotency-Key': 'coupon-6' });
  assert.equal(third.status, 422);
  assert.match(third.json.error, /usage limit/);
  assert.equal(saved('coupons').TWO.used, 2);
});

test('a discount bigger than the goods never makes the total negative', async () => {
  const check = await post('/api/coupons/validate', { code: 'HUGE', items });
  assert.equal(check.json.discount, 100); // cut to the goods
  const r = await post('/api/orders', order('HUGE', 'd@example.com'), { 'Idempotency-Key': 'coupon-7' });
  assert.equal(r.status, 201);
  assert.equal(r.json.order.totalAmount, 15); // only delivery left
  assert.ok(r.json.order.totalAmount >= 0);
});

test('a switched-off coupon is refused at ordering with its reason', async () => {
  const r = await post('/api/orders', order('OFF', 'e@example.com'), { 'Idempotency-Key': 'coupon-8' });
  assert.equal(r.status, 422);
  assert.match(r.json.error, /no longer available/);
});
