// Product options (sizes, colours), billing addresses and the sign-in rule for orders.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { buildOrder } from '../lib/orders.js';
import { findVariant, moveStock, normalizeProduct, publicProduct, repricePatch, unitPrice, variantId } from '../lib/product.js';
import { productInput } from '../lib/validate.js';
import { variantId as storeVariantId, withoutStock } from '../../frontend/src/lib/wholesale.js';

const cup = {
  handle: 'cup', title: 'Paper Cup', sku: 'CUP', price: 10, channel: 'both', status: 'active', stock: 20,
  wholesale: { price: 6, moq: 2, tiers: [], available: true },
  variants: [{ name: '8 oz', sku: 'CUP-8', price: null, stock: 5 }, { name: '12 oz', sku: '', price: 14, stock: null }, { name: 'Café Red', sku: 'CUP-R', price: 12, stock: 0 }],
};
const find = (handle) => (handle === 'cup' ? cup : null);
const body = (items, extra = {}) => ({
  items,
  customer: { name: 'Test Buyer', email: 'buyer@example.com', phone: '0501234567' },
  shippingAddress: { emirate: 'Dubai', city: 'Al Quoz', address: 'Street 12, Al Quoz', buildingVilla: 'Warehouse 4, Office 2' },
  paymentMethod: 'cash_on_delivery',
  ...extra,
});

test('the website and the server give an option the same ID', () => {
  for (const name of ['8 oz', 'Café Red', ' 500 ml / Black ', 'كبير', '--']) assert.equal(storeVariantId(name), variantId(name));
  assert.equal(variantId('Café Red'), 'cafe-red');
});

test('an order line has the option, its SKU and its price, whatever the browser sends', () => {
  const order = buildOrder(body([{ handle: 'cup', variant: '8-oz', quantity: 1, price: 0.01 }, { handle: 'cup', variant: '12-oz', quantity: 2 }, { handle: 'cup', variant: '12-oz', mode: 'wholesale', quantity: 2 }]), find);
  assert.deepEqual(order.items.map((line) => [line.title, line.sku, line.variantId, line.mode, line.price]), [
    ['Paper Cup (8 oz)', 'CUP-8', '8-oz', 'retail', 10],
    ['Paper Cup (12 oz)', 'CUP', '12-oz', 'retail', 14],
    ['Paper Cup (12 oz)', 'CUP', '12-oz', 'wholesale', 6],
  ]);
  assert.equal(order.subtotal, 50);
});

test('a missing or unknown option is refused', () => {
  for (const variant of [undefined, 'huge']) assert.throws(() => buildOrder(body([{ handle: 'cup', variant, quantity: 1 }]), find), /choose an option/);
  const plain = (handle) => ({ ...cup, handle, variants: [] });
  assert.throws(() => buildOrder(body([{ handle: 'cup', variant: '8-oz', quantity: 1 }]), plain), /choose an option/);
});

test('stock: an option with its own stock uses it, others share the product stock, and all of it can go back', () => {
  const lines = [{ variantId: '8-oz', quantity: 5 }, { variantId: '12-oz', quantity: 3 }, { variantId: '12-oz', mode: 'wholesale', quantity: 4 }];
  const taken = moveStock(cup, lines, -1);
  assert.equal(taken.patch.stock, 13);
  assert.deepEqual(taken.patch.variants.map((variant) => variant.stock), [0, null, 0]);
  assert.equal(taken.patch.in_stock, true);
  assert.deepEqual(taken.moves.map(({ before, after: left }) => [before, left]), [[5, 0], [20, 17], [17, 13]]);
  const back = moveStock({ ...cup, ...taken.patch }, lines, 1);
  assert.deepEqual([back.patch.stock, back.patch.variants], [20, cup.variants]);
  assert.deepEqual(moveStock(cup, [{ title: 'Paper Cup (8 oz)', variantId: '8-oz', quantity: 6 }], -1), { short: { title: 'Paper Cup (8 oz)', left: 5 } });
  assert.equal(cup.variants[0].stock, 5, 'the record passed in is not changed');
});

test('a product is out of stock only when every option is, and stock numbers stay private', () => {
  const soldOut = { ...cup, stock: 0, variants: cup.variants.map((variant) => ({ ...variant, stock: 0 })) };
  for (const [product, expected] of [[cup, [true, true, false]], [soldOut, [false, false, false]]]) {
    const shown = publicProduct(normalizeProduct(product));
    assert.deepEqual(shown.variants.map((variant) => variant.in_stock), expected);
    assert.equal(shown.in_stock, expected.includes(true));
    const site = withoutStock(product);
    assert.deepEqual([site.in_stock, site.variants.map((variant) => variant.in_stock)], [shown.in_stock, expected]);
    assert.ok(!/"stock"/.test(JSON.stringify([shown, site])));
  }
});

test('bulk price changes include option prices', () => {
  assert.deepEqual(repricePatch(normalizeProduct(cup), 10, 'retail').variants.map((variant) => variant.price), [null, 15.4, 13.2]);
  assert.equal(unitPrice(cup, 'retail', 1, findVariant(cup, '8-oz')), 10);
});

test('the admin form refuses two options with the same name', () => {
  const product = { title: 'Cup', channel: 'retail', category: 'cups', regularPrice: 5 };
  const save = (names) => productInput({ ...product, variants: names.map((name) => ({ name })) }, { categories: [{ handle: 'cups' }] });
  assert.equal(save(['Small', 'Large']).variants.length, 2);
  assert.throws(() => save(['Small', 'small ']), /different name/);
});

test('a separate billing address is checked and kept', () => {
  const billingAddress = { name: 'Cafe LLC', emirate: 'Sharjah', city: 'Al Majaz', address: 'Corniche Street 8', buildingVilla: '' };
  const items = [{ handle: 'cup', variant: '8-oz', quantity: 1 }];
  assert.deepEqual(buildOrder(body(items, { billingAddress }), find).billingAddress, billingAddress);
  assert.ok(!('billingAddress' in buildOrder(body(items), find)));
  assert.throws(() => buildOrder(body(items, { billingAddress: { ...billingAddress, address: '' } }), find), /billing address/);
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-signin-'));
let server;
after(() => {
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('orders without a valid sign-in are refused and nothing is saved', async () => {
  Object.assign(process.env, { STORE_DRIVER: process.env.STORE_DRIVER || 'file', LOCAL_DATA_DIR: dir });
  delete process.env.ALLOW_GUEST_ORDERS;
  fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify({ cup }));
  const { app } = await import('../server.js');
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  for (const headers of [{}, { Authorization: 'Bearer made-up-token' }]) {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/orders`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ ...body([{ handle: 'cup', variant: '8-oz', quantity: 1 }]), customerUid: 'someone', uid: 'someone' }) });
    assert.equal(r.status, 401);
  }
  assert.ok(!fs.existsSync(path.join(dir, 'orders.json')));
});
