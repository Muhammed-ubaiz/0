// Unit tests for the store's pure logic. Run with: npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MAX_QUANTITY, cleanCart, cleanQuantity, deliveryFor, orderLines, totalsFor } from '../src/lib/pricing.js';
import { decodeEntities } from '../src/lib/text.js';
import { passwordStrength, isEmail, isUaePhone, rules, validate } from '../src/lib/validation.js';

const catalogue = new Map([
  ['cup', { handle: 'cup', title: 'Paper Cup', price: 8, image: 'a.png', category: 'paper' }],
  ['tray', { handle: 'tray', title: 'Foil Tray', price: 120.5, image: 'b.png', category: 'foil' }],
]);
const lookup = (handle) => catalogue.get(handle);

test('delivery is AED 15 below AED 200 and free from AED 200', () => {
  assert.equal(deliveryFor(0), 0);
  assert.equal(deliveryFor(16), 15);
  assert.equal(deliveryFor(199.99), 15);
  assert.equal(deliveryFor(200), 0);
  assert.equal(deliveryFor(771.12), 0);
});

test('totals add delivery and avoid floating-point noise', () => {
  const totals = totalsFor([{ price: 0.1, quantity: 3 }, { price: 8, quantity: 2 }]);
  // Default settings: 5% VAT already included in prices (AED 31.30 × 5/105 = AED 1.49), no minimum order.
  assert.deepEqual(totals, {
    subtotal: 16.3,
    discount: 0,
    delivery: 15,
    vat: 1.49,
    vatRate: 5,
    pricesIncludeVat: true,
    total: 31.3,
    items: 5,
    toFreeDelivery: 183.7,
    minOrder: 0,
    toMinimum: 0,
  });
  // A coupon discount comes off the goods before delivery is added, and never below zero.
  assert.equal(totalsFor([{ price: 50, quantity: 2 }], 10).total, 105);
  assert.equal(totalsFor([{ price: 5, quantity: 1 }], 50).discount, 5);
});

test('quantities are whole numbers from 1 to the maximum', () => {
  assert.equal(cleanQuantity(3), 3);
  assert.equal(cleanQuantity('2'), 2);
  assert.equal(cleanQuantity(2.9), 2);
  assert.equal(cleanQuantity(0), 0);
  assert.equal(cleanQuantity(-4), 0);
  assert.equal(cleanQuantity('abc'), 0);
  assert.equal(cleanQuantity(1e9), MAX_QUANTITY);
});

test('a saved cart is rebuilt from the catalogue, so edited prices are ignored', () => {
  const saved = [
    { handle: 'cup', title: 'Tampered', price: 0.01, quantity: 5 },
    { handle: 'cup', quantity: 2 },
    { handle: 'tray', price: 10, quantity: -4 },
    { handle: 'gone', price: 1, quantity: 1 },
    null,
    'junk',
  ];
  const cart = cleanCart(saved, lookup);
  assert.equal(cart.length, 1);
  assert.equal(cart[0].title, 'Paper Cup');
  assert.equal(cart[0].price, 8);
  assert.equal(cart[0].quantity, 7);
  assert.ok(totalsFor(cart).total > 0);
  assert.deepEqual(cleanCart('{not an array', lookup), []);
});

test('retail and wholesale lines are kept apart and priced by their own rules', () => {
  const both = { handle: 'tray', title: 'Foil Tray', price: 12, channel: 'both', wholesale: { price: 9, tiers: [{ minQty: 10, price: 8 }] } };
  const onlyWholesale = { handle: 'carton', title: 'Cup Carton', price: 90, channel: 'wholesale' };
  const find = (handle) => ({ tray: both, carton: onlyWholesale })[handle];
  const cart = cleanCart([{ handle: 'tray', quantity: 1 }, { handle: 'tray', quantity: 10, mode: 'wholesale' }, { handle: 'carton', quantity: 1, mode: 'retail' }], find);
  assert.deepEqual(cart.map((line) => [line.key, line.price]), [['tray:retail', 12], ['tray:wholesale', 8]]);
});

test('each size or colour is its own cart line at its own price; a removed option is dropped', () => {
  const mug = { handle: 'mug', title: 'Mug', price: 10, channel: 'retail', variants: [{ name: 'Small' }, { name: 'Large', price: 15, in_stock: false }] };
  const saved = [{ handle: 'mug', mode: 'retail', variant: 'small', quantity: 1 }, { handle: 'mug', mode: 'retail', variant: 'large', quantity: 2 }, { handle: 'mug', mode: 'retail', variant: 'gone', quantity: 1 }, { handle: 'mug', mode: 'retail', quantity: 1 }];
  const cart = cleanCart(saved, (handle) => (handle === 'mug' ? mug : null));
  assert.deepEqual(cart.map((line) => [line.key, line.price, line.in_stock]), [['mug:retail:small', 10, true], ['mug:retail:large', 15, false]]);
  assert.deepEqual(orderLines(cart)[1], { handle: 'mug', quantity: 2, mode: 'retail', variant: 'large' });
});

test('password strength: length, then variety', () => {
  assert.deepEqual(['short1', 'onlyletters', '12345678', 'letters1', 'Letters1!', 'Longer-letters-1'].map(passwordStrength), [0, 0, 0, 1, 2, 3]);
});

test('HTML entities from the Shopify export are decoded', () => {
  assert.equal(decodeEntities('Hot &amp; Cold'), 'Hot & Cold');
  assert.equal(decodeEntities('A &amp;amp; B'), 'A & B');
  assert.equal(decodeEntities('5&quot; &#215; 3&#x2033;'), '5" × 3″');
  assert.equal(decodeEntities('no entities'), 'no entities');
  assert.equal(decodeEntities('&unknown; stays'), '&unknown; stays');
});

test('no product title still contains an HTML entity after decoding', () => {
  const products = JSON.parse(readFileSync(new URL('../src/data/products.json', import.meta.url), 'utf8'));
  const left = products.map((product) => decodeEntities(product.title)).filter((title) => /&(#\d+|#x[0-9a-f]+|[a-z]+);/i.test(title));
  assert.deepEqual(left, []);
});

test('UAE phone numbers', () => {
  for (const ok of ['0501234567', '050 123 4567', '+971 50 123 4567', '00971501234567', '+971-6-564-2072', '065642072', '(04) 123 4567']) assert.ok(isUaePhone(ok), ok);
  for (const bad of ['abc', '1', '+971', '050123', '+44 20 7946 0958', '0591234567', '0501234567890']) assert.ok(!isUaePhone(bad), bad);
});

test('email addresses', () => {
  for (const ok of ['a@b.co', 'name.surname@company.ae', 'x+tag@mail.example.com']) assert.ok(isEmail(ok), ok);
  for (const bad of ['not-an-email', 'a@b', 'a@b.', '@b.com', 'a b@c.com', '']) assert.ok(!isEmail(bad), bad);
});

test('checkout rules reject blank and whitespace-only fields', () => {
  const errors = validate({ name: '   ', email: 'a@b', phone: 'abc', address: '    ' }, { name: rules.name, email: rules.email, phone: rules.phone, address: rules.address });
  assert.deepEqual(Object.keys(errors).sort(), ['address', 'email', 'name', 'phone']);
  assert.deepEqual(validate({ name: 'Sara', email: 'sara@cafe.ae', phone: '050 123 4567', address: 'Street 12, Al Nahda' }, { name: rules.name, email: rules.email, phone: rules.phone, address: rules.address }), {});
});

test('homepage deals: real sale prices only, in stock, biggest discount first', async () => {
  const { dealProducts } = await import('../src/lib/deals.js');
  const product = (handle, price, was, extra = {}) => ({ handle, title: handle, price, compare_at_price: was, category: 'cups', channel: 'retail', image: `${handle}.png`, ...extra });
  const list = [
    product('ten-off', 9, 10),
    product('half-off', 5, 10),
    product('no-offer', 8, null),
    product('higher-than-was', 12, 10),
    product('sold-out', 4, 10, { in_stock: false }),
    product('options-differ', 6, 10, { variants: [{ id: 'a', name: 'Small', price: 6 }, { id: 'b', name: 'Large', price: 3 }] }),
  ];
  assert.deepEqual(dealProducts(list).map((item) => item.handle), ['half-off', 'ten-off']);
  assert.deepEqual(dealProducts(list, 1).map((item) => item.handle), ['half-off']);
  assert.deepEqual(dealProducts([product('none', 8, null)]), []);
});

test('sale hero posters: offers only, hidden ones left out, featured ones first-class, then priority', async () => {
  const { heroPosters } = await import('../src/lib/deals.js');
  const product = (handle, price, was, promo, extra = {}) => ({ handle, title: handle, price, compare_at_price: was, category: 'cups', channel: 'retail', image: `${handle}.png`, promo, ...extra });
  const list = [
    product('auto-10', 9, 10, { hero: 'auto' }),
    product('auto-50', 5, 10, undefined),
    product('hidden', 4, 10, { hero: 'hide' }),
    product('no-offer', 8, null, { hero: 'show' }),
    product('sold-out', 4, 10, { hero: 'show' }, { in_stock: false }),
    product('prio-2', 8, 10, { hero: 'auto', priority: 2 }),
  ];
  // No featured product on offer: every offer except hidden ones; priority 2 first, then by discount.
  assert.deepEqual(heroPosters(list).map((item) => item.handle), ['prio-2', 'auto-50', 'auto-10']);
  // Featured products on offer: only those.
  const featured = [...list, product('featured-20', 8, 10, { hero: 'show', priority: 5 }), product('featured-30', 7, 10, { hero: 'show' })];
  assert.deepEqual(heroPosters(featured).map((item) => item.handle), ['featured-20', 'featured-30']);
  // Nothing on offer: no posters, so the page shows its normal hero.
  assert.deepEqual(heroPosters([product('none', 8, null, { hero: 'show' })]), []);
});

test('hero posters without offers: popular products at their normal price, Featured ones only once set', async () => {
  const { popularPosters } = await import('../src/lib/deals.js');
  const product = (handle, promo, extra = {}) => ({ handle, title: handle, price: 10, category: 'cups', channel: 'retail', image: `${handle}.png`, promo, ...extra });
  const a = product('popular-a');
  const b = product('popular-b', { priority: 1 });
  const hidden = product('hidden', { hero: 'hide' });
  const soldOut = product('sold-out', undefined, { in_stock: false });
  const noPhoto = product('no-photo', undefined, { image: '' });
  const other = product('other');
  const list = [a, b, hidden, soldOut, noPhoto, other];
  // Popular products only (not every product), duplicates removed, hidden/sold out/no photo left out, priority first.
  assert.deepEqual(popularPosters(list, [a, b, a, hidden, soldOut, noPhoto]).map((item) => item.handle), ['popular-b', 'popular-a']);
  // A product set to Featured shows even when it isn't in the popular list, and then only Featured ones show.
  const featured = product('featured', { hero: 'show' });
  assert.deepEqual(popularPosters([...list, featured], [a, b]).map((item) => item.handle), ['featured']);
  // Products the page may not show (not in the list) never appear.
  assert.deepEqual(popularPosters([a], [a, other]).map((item) => item.handle), ['popular-a']);
});
