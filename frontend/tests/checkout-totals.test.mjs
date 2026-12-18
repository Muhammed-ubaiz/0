// The total a customer sees at checkout (src/lib/pricing.js) must be exactly what the order server
// charges (backend/lib/orders.js), for any cart from the real catalogue and any store settings.
// Run with: npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildOrder, couponDiscount } from '../../backend/lib/orders.js';
import { normalizeProduct } from '../../backend/lib/product.js';
import { cleanCart, configureDelivery, configureMinOrder, configureTax, orderLines, totalsFor } from '../src/lib/pricing.js';
import { decodeEntities } from '../src/lib/text.js';
import { variantsOf, wholesaleMoq } from '../src/lib/wholesale.js';

const raw = JSON.parse(readFileSync(new URL('../src/data/products.json', import.meta.url), 'utf8'));
// As the website reads them (src/data/products.js) and as the server does (backend/lib/catalog.js).
const site = new Map(raw.map((p) => [p.handle, { ...p, title: decodeEntities(p.title) }]));
const server = new Map(raw.map((p) => [p.handle, normalizeProduct(p)]));

// A fixed seed, so a failure can be repeated.
let seed = 20261217;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (list) => list[Math.floor(random() * list.length)];

const customer = { name: 'Test Buyer', email: 'buyer@test.ideal', phone: '0501234567' };
const shippingAddress = { emirate: 'Dubai', city: 'Al Quoz', address: 'Street 5, Warehouse 2', buildingVilla: '' };
const SETTINGS = [
  { delivery: { fee: 15, freeFrom: 200 }, tax: { vatRate: 5, pricesInclude: true } },
  { delivery: { fee: 25, freeFrom: 500 }, tax: { vatRate: 5, pricesInclude: false } },
  { delivery: { fee: 0, freeFrom: 0 }, tax: { vatRate: 0, pricesInclude: true } },
  { delivery: { fee: 12.5, freeFrom: 99.99 }, tax: { vatRate: 15, pricesInclude: false } },
];
const COUPONS = [
  null,
  { code: 'P10', type: 'percent', value: 10, channel: 'both', active: true },
  { code: 'F25', type: 'fixed', value: 25, channel: 'retail', active: true },
  { code: 'CAP', type: 'percent', value: 33, maxDiscount: 40, channel: 'both', active: true },
  { code: 'W5', type: 'percent', value: 5, channel: 'wholesale', active: true },
  { code: 'BIG', type: 'fixed', value: 100000, channel: 'both', active: true },
];

const sellable = raw.filter((p) => p.in_stock !== false);

function randomCart() {
  const lines = [];
  for (let n = 1 + Math.floor(random() * 6); n > 0; n -= 1) {
    const product = site.get(pick(sellable).handle);
    const modes = [product.channel !== 'wholesale' && 'retail', ['wholesale', 'both'].includes(server.get(product.handle).channel) && 'wholesale'].filter(Boolean);
    if (!modes.length) continue;
    const mode = pick(modes);
    const options = variantsOf(product);
    const variant = options.length ? pick(options) : null;
    const floor = mode === 'wholesale' ? wholesaleMoq(product) : 1;
    const quantity = floor + Math.floor(random() * (random() < 0.2 ? 400 : 6));
    lines.push({ key: String(lines.length), handle: product.handle, mode, quantity, ...(variant ? { variant: variant.id } : {}), addedAt: lines.length });
  }
  return lines;
}

test('checkout shows exactly the total the order server charges, for 4,000 random carts', () => {
  let compared = 0;
  let withCoupon = 0;
  for (let round = 0; round < 4000; round += 1) {
    const settings = pick(SETTINGS);
    configureDelivery(settings.delivery);
    configureTax(settings.tax);
    configureMinOrder(0);
    const cart = cleanCart(randomCart(), (handle) => site.get(handle));
    if (!cart.length) continue;
    const coupon = pick(COUPONS);
    const findProduct = (handle) => server.get(handle);
    const body = { items: orderLines(cart), customer, shippingAddress, paymentMethod: 'cash_on_delivery' };
    // The coupon's discount, as /api/coupons/validate reports it to the page.
    let discount = 0;
    let usable = coupon;
    if (coupon) {
      try {
        const priced = buildOrder(body, findProduct, settings);
        discount = couponDiscount(coupon, priced.items, priced.subtotal, { findProduct });
        withCoupon += 1;
      } catch {
        usable = null; // doesn't apply to this cart: the page shows no discount
      }
    }
    const shown = totalsFor(cart, discount);
    const order = buildOrder({ ...body, expectedTotal: shown.total }, findProduct, { ...settings, coupon: usable });
    const where = `round ${round}: ${JSON.stringify(body.items)} ${JSON.stringify(settings)} ${usable?.code ?? ''}`;
    assert.deepEqual(order.items.map((line) => [line.price, line.quantity]), cart.map((line) => [line.price, line.quantity]), where);
    assert.deepEqual([order.subtotal, order.discount, order.deliveryFee, order.vatIncluded, order.totalAmount], [shown.subtotal, shown.discount, shown.delivery, shown.vat, shown.total], where);
    compared += 1;
  }
  configureDelivery({ fee: 15, freeFrom: 200 });
  configureTax({ vatRate: 5, pricesInclude: true });
  assert.ok(compared > 3500 && withCoupon > 1500, `${compared} carts, ${withCoupon} with a coupon`);
});
