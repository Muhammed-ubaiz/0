// Tests for server-side order and enquiry checks. Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InvalidRequest, buildEnquiry, buildOrder, newOrderId } from '../lib/orders.js';

const catalogue = new Map([
  ['cup', { handle: 'cup', sku: 'C1', title: 'Paper Cup', price: 8 }],
  ['tray', { handle: 'tray', sku: 'T1', title: 'Foil Tray', price: 120.5 }],
]);
const find = (handle) => catalogue.get(handle);

const valid = () => ({
  items: [{ handle: 'cup', quantity: 2 }],
  customer: { name: 'Sara Ahmed', email: 'Sara@Cafe.ae ', phone: '050 123 4567' },
  shippingAddress: { emirate: 'Sharjah', city: '', address: 'Street 12, Al Nahda', buildingVilla: 'Villa 4' },
  paymentMethod: 'cash_on_delivery',
  notes: '',
});

const rejects = (body, pattern, status = 400) =>
  assert.throws(
    () => buildOrder(body, find),
    (err) => err instanceof InvalidRequest && err.status === status && pattern.test(err.message),
  );

test('prices come from the catalogue, not the request', () => {
  const body = valid();
  body.items = [{ handle: 'cup', quantity: 5, price: 0.01, title: 'Tampered' }];
  body.totalAmount = 0.05;
  const order = buildOrder(body, find);
  assert.equal(order.items[0].price, 8);
  assert.equal(order.items[0].title, 'Paper Cup');
  assert.equal(order.subtotal, 40);
  assert.equal(order.deliveryFee, 15);
  assert.equal(order.totalAmount, 55);
  assert.equal(order.customer.email, 'sara@cafe.ae');
  assert.equal(order.shippingAddress.city, 'Sharjah');
});

test('free delivery from AED 200 and VAT shown as included', () => {
  const body = valid();
  body.items = [{ handle: 'tray', quantity: 2 }];
  const order = buildOrder(body, find);
  assert.equal(order.subtotal, 241);
  assert.equal(order.deliveryFee, 0);
  assert.equal(order.totalAmount, 241);
  assert.equal(order.vatIncluded, 11.48);
});

test('repeated products are merged', () => {
  const body = valid();
  body.items = [{ handle: 'cup', quantity: 2 }, { handle: 'cup', quantity: 3 }];
  assert.equal(buildOrder(body, find).items[0].quantity, 5);
});

test('bad quantities and unknown products are rejected', () => {
  for (const quantity of [0, -4, 2.5, 'three', 1000, null]) {
    const body = valid();
    body.items = [{ handle: 'cup', quantity }];
    rejects(body, /whole numbers/);
  }
  const body = valid();
  body.items = [{ handle: 'gone', quantity: 1 }];
  rejects(body, /no longer available/, 409);
  rejects({ ...valid(), items: [] }, /empty/);
});

test('customer and address are validated', () => {
  rejects({ ...valid(), customer: { ...valid().customer, name: '   ' } }, /name/);
  rejects({ ...valid(), customer: { ...valid().customer, email: 'a@b' } }, /email/);
  rejects({ ...valid(), customer: { ...valid().customer, phone: 'abc' } }, /phone/);
  rejects({ ...valid(), shippingAddress: { ...valid().shippingAddress, emirate: 'Mars' } }, /emirate/);
  rejects({ ...valid(), shippingAddress: { ...valid().shippingAddress, address: '  ' } }, /street address/);
  rejects({ ...valid(), paymentMethod: 'crypto' }, /payment/);
  rejects({ ...valid(), notes: 'x'.repeat(1001) }, /1000/);
});

test('a changed total asks the customer to review', () => {
  rejects({ ...valid(), expectedTotal: 20 }, /new total is AED 31.00/, 409);
  assert.equal(buildOrder({ ...valid(), expectedTotal: 31 }, find).totalAmount, 31);
});

test('order numbers are random, or stable for the same idempotency key', () => {
  const now = new Date('2026-11-26T10:00:00Z');
  assert.match(newOrderId(undefined, now), /^IP-261126-[0-9A-F]{10}$/);
  assert.notEqual(newOrderId(undefined, now), newOrderId(undefined, now));
  assert.equal(newOrderId('abc', now), newOrderId('abc', now));
  assert.notEqual(newOrderId('abc', now), newOrderId('abd', now));
});

test('enquiries are validated', () => {
  const ok = { type: 'wholesale', name: 'Ali', email: 'ali@shop.ae', phone: '+971 50 123 4567', message: 'Need 50 cartons of foil', details: { business: 'Shop' } };
  assert.equal(buildEnquiry(ok).type, 'wholesale');
  assert.throws(() => buildEnquiry({}), InvalidRequest);
  assert.throws(() => buildEnquiry({ ...ok, phone: 'x' }), /phone/);
  assert.throws(() => buildEnquiry({ ...ok, type: 'spam' }), /topic/);
  assert.throws(() => buildEnquiry({ ...ok, message: '' }), /message/);
});

test('newsletter sign-ups need only a valid email', () => {
  const signup = buildEnquiry({ type: 'newsletter', email: ' News@Cafe.ae ', name: '', phone: '', message: 'Newsletter subscription' });
  assert.equal(signup.type, 'newsletter');
  assert.equal(signup.email, 'news@cafe.ae');
  assert.throws(() => buildEnquiry({ type: 'newsletter', email: 'a@b' }), /email/);
});

test('a product marked out of stock can’t be ordered, unless its stock is counted (checked when saving)', () => {
  const items = new Map([
    ['gone', { handle: 'gone', title: 'Gone Cup', price: 5, in_stock: false }],
    ['counted', { handle: 'counted', title: 'Counted Cup', price: 5, in_stock: false, stock: 4 }],
    ['sizes', { handle: 'sizes', title: 'Sized Cup', price: 5, variants: [{ name: '8 oz', in_stock: false }, { name: '12 oz' }] }],
    ['closed', { handle: 'closed', title: 'Closed Cup', price: 5, in_stock: false, variants: [{ name: '8 oz' }, { name: '16 oz', in_stock: true }] }],
  ]);
  const order = (handle, variant) => buildOrder({ ...valid(), items: [{ handle, quantity: 1, ...(variant ? { variant } : {}) }] }, (h) => items.get(h));
  const soldOut = (handle, variant) => assert.throws(() => order(handle, variant), (err) => err.status === 409 && err.code === 'out_of_stock' && /out of stock/.test(err.message));
  soldOut('gone');
  assert.equal(order('counted').items.length, 1, 'counted stock is checked in the save transaction');
  soldOut('sizes', '8-oz');
  assert.equal(order('sizes', '12-oz').items[0].variant, '12 oz');
  soldOut('closed', '8-oz'); // no setting of its own: the product's applies
  assert.equal(order('closed', '16-oz').items.length, 1);
});

test('a changed total is marked so the website can load the new prices', () => {
  assert.throws(() => buildOrder({ ...valid(), expectedTotal: 1 }, find), (err) => err.status === 409 && err.code === 'prices_changed');
  assert.equal(buildOrder({ ...valid(), expectedTotal: 31 }, find).totalAmount, 31);
});
