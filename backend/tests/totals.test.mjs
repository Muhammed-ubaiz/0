// The website shows a total and sends it with the order; the server refuses the order if its
// own total differs. These tests check both sides work it out the same way: delivery, coupon
// and VAT (included in prices, or added on top) from the admin settings.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildOrder, taxFor as serverTax } from '../lib/orders.js';
import { configureDelivery, configureTax, taxFor as siteTax, totalsFor } from '../../frontend/src/lib/pricing.js';

const product = (price) => ({ handle: 'cup', title: 'Cup', sku: 'C1', price, channel: 'retail', status: 'active', in_stock: true });
const body = (quantity) => ({
  items: [{ handle: 'cup', quantity }],
  customer: { name: 'Test Buyer', email: 'buyer@example.com', phone: '+971501234567' },
  shippingAddress: { emirate: 'Dubai', address: 'Street 1, Area' },
  paymentMethod: 'cash_on_delivery',
});
const cartLine = (price, quantity) => ({ key: 'cup:retail', handle: 'cup', mode: 'retail', price, quantity });

const CASES = [
  { name: 'VAT included, below free delivery', price: 12.35, quantity: 3, tax: { vatRate: 5, pricesInclude: true }, delivery: { fee: 15, freeFrom: 200 } },
  { name: 'VAT included, free delivery', price: 45.5, quantity: 5, tax: { vatRate: 5, pricesInclude: true }, delivery: { fee: 15, freeFrom: 200 } },
  { name: 'VAT added on top, with delivery', price: 9.99, quantity: 7, tax: { vatRate: 5, pricesInclude: false }, delivery: { fee: 15, freeFrom: 200 } },
  { name: 'VAT added on top, other rate and delivery settings', price: 33.33, quantity: 3, tax: { vatRate: 7.5, pricesInclude: false }, delivery: { fee: 20, freeFrom: 500 } },
  { name: 'zero VAT', price: 10, quantity: 2, tax: { vatRate: 0, pricesInclude: true }, delivery: { fee: 15, freeFrom: 200 } },
];

for (const c of CASES) {
  test(`website and server agree: ${c.name}`, () => {
    configureDelivery(c.delivery);
    configureTax(c.tax);
    const site = totalsFor([cartLine(c.price, c.quantity)]);
    const order = buildOrder({ ...body(c.quantity), expectedTotal: site.total }, () => product(c.price), { delivery: c.delivery, tax: c.tax });
    assert.equal(order.totalAmount, site.total);
    assert.equal(order.vatIncluded, site.vat);
    assert.equal(order.deliveryFee, site.delivery);
    assert.equal(order.pricesIncludeVat, c.tax.pricesInclude);
  });
}

test('VAT on top is added to goods after coupon plus delivery', () => {
  assert.deepEqual(serverTax(115, { vatRate: 5, pricesInclude: false }), { vat: 5.75, total: 120.75, rate: 5, included: false });
  assert.deepEqual(siteTax(115, { vatRate: 5, pricesInclude: false }), { vat: 5.75, total: 120.75, rate: 5, included: false });
});

test('VAT included is taken out of the total, which stays the same', () => {
  assert.deepEqual(serverTax(105, { vatRate: 5, pricesInclude: true }), { vat: 5, total: 105, rate: 5, included: true });
  assert.deepEqual(siteTax(105, { vatRate: 5, pricesInclude: true }), { vat: 5, total: 105, rate: 5, included: true });
});

test('a coupon lowers the total before VAT; delivery is judged before the coupon', () => {
  configureDelivery({ fee: 15, freeFrom: 200 });
  configureTax({ vatRate: 5, pricesInclude: false });
  const site = totalsFor([cartLine(50, 4)], 20); // goods 200 → free delivery, then 20 off
  assert.equal(site.delivery, 0);
  assert.equal(site.vat, 9);
  assert.equal(site.total, 189);
  configureTax({ vatRate: 5, pricesInclude: true });
});
