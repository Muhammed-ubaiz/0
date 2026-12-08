// Tests for channels, wholesale pricing, coupons, validation and the local store. Run with: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { InvalidRequest, buildOrder, couponDiscount } from '../lib/orders.js';
import { normalizeProduct, unitPrice } from '../lib/product.js';
import { can } from '../lib/roles.js';
import { productInput } from '../lib/validate.js';

process.env.LOCAL_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ipstore-'));
const { createStore, Conflict } = await import('../lib/store.js');

const products = new Map(
  [
    { handle: 'cup', title: 'Paper Cup', price: 8, channel: 'retail' },
    { handle: 'carton', title: 'Cup Carton', price: 90, channel: 'wholesale', wholesale: { price: 80, moq: 2, tiers: [{ minQty: 10, price: 70 }] } },
    { handle: 'tray', title: 'Foil Tray', price: 12, channel: 'both', wholesale: { price: 9 } },
  ].map((raw) => [raw.handle, normalizeProduct(raw)]),
);
const find = (handle) => products.get(handle);
const order = (items, extra = {}) => ({
  items,
  customer: { name: 'Sara Ahmed', email: 'sara@cafe.ae', phone: '050 123 4567' },
  shippingAddress: { emirate: 'Dubai', address: 'Street 12, Al Barsha', buildingVilla: '' },
  ...extra,
});

test('old records get a channel from their name', () => {
  assert.equal(normalizeProduct({ handle: 'a', title: 'Bulk Cups – Wholesale' }).channel, 'wholesale');
  assert.equal(normalizeProduct({ handle: 'b', title: 'Paper Cups' }).channel, 'retail');
});

test('wholesale lines use the wholesale price, tiers and MOQ', () => {
  assert.equal(unitPrice(find('carton'), 'wholesale', 2), 80);
  assert.equal(unitPrice(find('carton'), 'wholesale', 10), 70);
  const built = buildOrder(order([{ handle: 'carton', quantity: 10, mode: 'wholesale' }]), find);
  assert.equal(built.items[0].price, 70);
  assert.equal(built.channel, 'wholesale');
  assert.throws(() => buildOrder(order([{ handle: 'carton', quantity: 1, mode: 'wholesale' }]), find), /minimum order of 2/);
});

test('products are only sold on their own channels', () => {
  assert.throws(() => buildOrder(order([{ handle: 'carton', quantity: 2, mode: 'retail' }]), find), /not sold in the retail store/);
  assert.throws(() => buildOrder(order([{ handle: 'cup', quantity: 2, mode: 'wholesale' }]), find), /not sold wholesale/);
  const both = buildOrder(order([{ handle: 'tray', quantity: 1, mode: 'retail' }, { handle: 'tray', quantity: 1, mode: 'wholesale' }]), find);
  assert.deepEqual(both.items.map((line) => line.price), [12, 9]);
  assert.equal(both.channel, 'mixed');
});

test('coupons: percentage with a cap, minimum order, channel and expiry', () => {
  const lines = [{ handle: 'cup', mode: 'retail', lineTotal: 100 }];
  const base = { active: true, type: 'percent', value: 20, channel: 'retail' };
  assert.equal(couponDiscount(base, lines, 100), 20);
  assert.equal(couponDiscount({ ...base, maxDiscount: 15 }, lines, 100), 15);
  assert.throws(() => couponDiscount({ ...base, minOrder: 150 }, lines, 100), /minimum order/);
  assert.throws(() => couponDiscount({ ...base, channel: 'wholesale' }, lines, 100), /does not apply/);
  assert.throws(() => couponDiscount({ ...base, endsAt: '2000-01-01T00:00:00Z' }, lines, 100), /expired/);
  assert.throws(() => couponDiscount({ ...base, usageLimit: 1, used: 1 }, lines, 100), /usage limit/);
  assert.equal(couponDiscount({ active: true, type: 'fixed', value: 500, channel: 'both' }, lines, 100), 100);
});

test('an order applies the coupon after delivery is worked out', () => {
  const built = buildOrder(order([{ handle: 'cup', quantity: 10 }]), find, { coupon: { code: 'SAVE10', active: true, type: 'percent', value: 10, channel: 'retail' } });
  assert.equal(built.subtotal, 80);
  assert.equal(built.discount, 8);
  assert.equal(built.deliveryFee, 15);
  assert.equal(built.totalAmount, 87);
});

test('product validation: prices, channel and categories', () => {
  const categories = [{ handle: 'cups' }];
  const ok = productInput({ title: 'Kraft Cup', channel: 'retail', category: 'cups', regularPrice: '10', salePrice: '8' }, { categories });
  assert.equal(ok.handle, 'kraft-cup');
  assert.equal(ok.price, 8);
  assert.equal(ok.compare_at_price, 10);
  assert.throws(() => productInput({ title: 'X Cup', channel: 'retail', category: 'cups', regularPrice: 5, salePrice: 6 }, { categories }), InvalidRequest);
  assert.throws(() => productInput({ title: 'X Cup', channel: 'wholesale', category: 'cups' }, { categories }), /Wholesale price is required/);
  assert.throws(() => productInput({ title: 'X Cup', channel: 'retail', category: 'nope', regularPrice: 5 }, { categories }), /existing category/);
  assert.throws(
    () => productInput({ title: 'X Cup', channel: 'wholesale', category: 'cups', wholesale: { price: 9, tiers: [{ minQty: 10, price: 9 }] } }, { categories }),
    /priced below/,
  );
});

test('roles: order managers cannot edit products, product managers cannot read orders', () => {
  assert.equal(can('order_manager', 'products.write'), false);
  assert.equal(can('product_manager', 'orders.read'), false);
  assert.equal(can('product_manager', 'products.write'), true);
  assert.equal(can('admin', 'team.manage'), true);
  assert.equal(can('admin', 'settings.write'), true);
  assert.equal(can('product_manager', 'team.manage'), false);
  assert.equal(can('super_admin', 'team.manage'), false);
  assert.equal(can(null, 'dashboard.view'), false);
});

test('local store: transactions apply all writes or none, and create refuses duplicates', async () => {
  const store = createStore({ db: null, hasCredentials: false, isProduction: false });
  await store.set('products', 'cup', { stock: 3 });
  await assert.rejects(
    store.transaction(async (tx) => {
      const cup = await tx.get('products', 'cup');
      tx.update('products', 'cup', { stock: cup.stock - 1 });
      throw new Error('stop');
    }),
  );
  assert.equal((await store.get('products', 'cup')).stock, 3);
  await store.create('orders', 'A', { total: 1 });
  await assert.rejects(store.create('orders', 'A', { total: 2 }), Conflict);
  // Two concurrent decrements of the same stock both apply (no lost update).
  await Promise.all([1, 2].map(() => store.transaction(async (tx) => tx.update('products', 'cup', { stock: (await tx.get('products', 'cup')).stock - 1 }))));
  assert.equal((await store.get('products', 'cup')).stock, 1);
});
