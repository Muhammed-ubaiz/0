// Wholesale prices are private: never in a public product record, the bundled website catalogue or
// a public API answer; the order server still prices wholesale lines with them. Run with: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { joinWholesalePrices, splitWholesalePrices, unitPrice } from '../lib/productData.js';
import { normalizeProduct, publicProduct } from '../lib/product.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-wholesale-prices-'));
process.env.STORE_DRIVER = 'file';
process.env.LOCAL_DATA_DIR = dir;

const carton = {
  handle: 'carton', title: 'Cup Carton', sku: 'CARTON', channel: 'wholesale', status: 'active', category: 'test', in_stock: true,
  price: 90, compare_at_price: 95,
  variants: [{ name: '500 pcs', price: 90 }, { name: '1000 pcs', price: 170 }],
  wholesale: { price: 80, moq: 2, cartonQty: 4, tiers: [{ minQty: 10, price: 70 }], quote: true, available: true },
};
const tray = { handle: 'tray', title: 'Foil Tray', sku: 'TRAY', channel: 'both', status: 'active', category: 'test', in_stock: true, price: 12, wholesale: { price: 9, moq: 1, tiers: [] } };
const cup = { handle: 'cup', title: 'Paper Cup', sku: 'CUP', channel: 'retail', status: 'active', category: 'test', in_stock: true, price: 8 };
const legacy = { handle: 'legacy', title: 'Soup Cups – 500 Pack Wholesale', status: 'active', category: 'test', price: 377.06 };

/** True when a record carries no wholesale price at all. */
const noWholesalePrice = (product) => {
  const wholesaleOnly = product.channel === 'wholesale';
  return (!wholesaleOnly || (product.price == null && product.compare_at_price == null && (product.variants ?? []).every((option) => option.price == null)))
    && (product.wholesale?.price ?? null) === null
    && !(product.wholesale?.tiers ?? []).length;
};

test('splitting takes every wholesale price out of the public record, and joining puts them back', () => {
  const { public: open, prices } = splitWholesalePrices(carton);
  assert.ok(noWholesalePrice(open));
  assert.equal(open.wholesalePricesPrivate, true);
  assert.deepEqual([open.wholesale.moq, open.wholesale.cartonQty, open.sku, open.title], [2, 4, 'CARTON', 'Cup Carton'], 'everything else stays public');
  assert.deepEqual(prices, { price: 90, compare_at_price: 95, variantPrices: { '500 pcs': 90, '1000 pcs': 170 }, wholesalePrice: 80, tiers: [{ minQty: 10, price: 70 }] });
  const back = joinWholesalePrices(open, prices);
  assert.deepEqual(back, { ...carton, wholesalePricesPrivate: true });
  assert.equal(unitPrice(back, 'wholesale', 10), 70);

  // Sold both ways: the retail price stays public, the wholesale price doesn't.
  const both = splitWholesalePrices(tray);
  assert.deepEqual([both.public.price, both.public.wholesale.price, both.prices.wholesalePrice, both.prices.price], [12, null, 9, null]);
  // Retail only: nothing private.
  assert.equal(splitWholesalePrices(cup).prices, null);
  assert.equal(splitWholesalePrices(cup).public.price, 8);
  // Older records are wholesale by their name.
  const old = splitWholesalePrices(legacy);
  assert.deepEqual([old.public.channel, old.public.price, old.prices.price], ['wholesale', null, 377.06]);
  // Splitting twice changes nothing more; joining without prices changes nothing.
  assert.deepEqual(splitWholesalePrices(splitWholesalePrices(carton).public).public, open);
  assert.equal(joinWholesalePrices(open, null), open);
});

test('what the public API sends never holds a wholesale price', () => {
  for (const product of [carton, tray, cup, legacy]) {
    assert.ok(noWholesalePrice(publicProduct(normalizeProduct(product))), product.handle);
  }
  assert.equal(publicProduct(normalizeProduct(tray)).price, 12);
});

test('the catalogue bundled with the website holds no wholesale price', () => {
  const bundled = JSON.parse(fs.readFileSync(new URL('../../frontend/src/data/products.json', import.meta.url), 'utf8'));
  // The raw records, as the website receives them (normalizeProduct would turn a missing price into 0).
  const wholesale = bundled.map((product) => ({ ...product, channel: normalizeProduct(product).channel })).filter((product) => product.channel !== 'retail');
  assert.equal(wholesale.length, 34);
  assert.deepEqual(wholesale.filter((product) => !noWholesalePrice(product)).map((product) => product.handle), []);
  // The server's own copy keeps them, for orders.
  const server = JSON.parse(fs.readFileSync(new URL('../data/products.json', import.meta.url), 'utf8'));
  assert.equal(server.map(normalizeProduct).filter((product) => product.channel === 'wholesale' && product.price > 0).length, 34);
});

// ---- The order API on a throwaway local data folder ----------------------------------

const split = (product) => splitWholesalePrices(product);
fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify(Object.fromEntries([carton, tray, cup].map((product) => [product.handle, split(product).public]))));
fs.writeFileSync(path.join(dir, 'wholesalePrices.json'), JSON.stringify(Object.fromEntries([carton, tray].map((product) => [product.handle, split(product).prices]))));
fs.writeFileSync(path.join(dir, 'categories.json'), JSON.stringify({ test: { handle: 'test', name: 'Test', active: true } }));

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
const get = async (url) => (await fetch(base + url)).json();

test('public API answers hold no wholesale price; the server still has them for orders', async () => {
  const storefront = await get('/api/storefront');
  assert.equal(storefront.products.length, 3);
  assert.ok(storefront.products.every(noWholesalePrice), 'storefront');
  const list = await get('/api/products?limit=100');
  assert.ok(list.products.every(noWholesalePrice), 'product list');
  const one = await get('/api/products/carton');
  assert.ok(noWholesalePrice(one.product), 'product page');
  assert.ok(one.related.every(noWholesalePrice), 'related products');
  // Filtering by price can't narrow down the hidden one (80): the carton is treated the same either side of it.
  const has = async (query) => (await get(`/api/products?${query}&limit=100`)).products.some((product) => product.handle === 'carton');
  assert.equal(await has('maxPrice=75'), await has('maxPrice=85'));
  assert.equal(await has('minPrice=75'), await has('minPrice=85'));
  assert.equal(JSON.stringify([storefront, list, one]).includes('"wholesalePrice"'), false);

  // The catalogue the server prices orders with joins them back.
  const { createCatalog } = await import('../lib/catalog.js');
  const { createStore } = await import('../lib/store.js');
  const catalog = createCatalog(createStore({ db: null, hasCredentials: false, isProduction: false }), { products: [], categories: [] });
  const priced = await catalog.find('carton');
  assert.deepEqual([unitPrice(priced, 'wholesale', 2), unitPrice(priced, 'wholesale', 10)], [80, 70]);
  assert.equal(unitPrice(await catalog.find('tray'), 'wholesale', 1), 9);

  // Wholesale orders still need a signed-in, approved wholesale account.
  const r = await fetch(`${base}/api/orders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'Idempotency-Key': 'wholesale-prices-test' },
    body: JSON.stringify({ items: [{ handle: 'carton', quantity: 2, mode: 'wholesale' }], customer: { name: 'Test Buyer', email: 'buyer@example.com', phone: '+971501234567' }, shippingAddress: { emirate: 'Sharjah', city: 'Sharjah', address: 'Industrial Area 12, Street 1' }, paymentMethod: 'cash_on_delivery' }),
  });
  assert.equal(r.status, 401);
});
