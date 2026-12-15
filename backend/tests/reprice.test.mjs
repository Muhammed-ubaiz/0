// Bulk price changes in the admin: which prices move, rounding and input checks. Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeProduct, repricePatch } from '../lib/product.js';
import { bulkPriceInput } from '../lib/validate.js';

const retail = normalizeProduct({ handle: 'cup', title: 'Paper Cup', price: 8, channel: 'retail' });
const onSale = normalizeProduct({ handle: 'bag', title: 'Kraft Bag', price: 9, compare_at_price: 12, channel: 'retail' });
const both = normalizeProduct({ handle: 'tray', title: 'Foil Tray', price: 12, channel: 'both', wholesale: { price: 9, moq: 5, tiers: [{ minQty: 50, price: 8 }] } });
const trade = normalizeProduct({ handle: 'carton', title: 'Cup Carton', price: 80, channel: 'wholesale', wholesale: { price: 80, moq: 2, tiers: [{ minQty: 10, price: 70 }] } });

test('retail: the selling price moves, and the regular price too when on sale', () => {
  assert.deepEqual(repricePatch(retail, 10, 'retail'), { price: 8.8, compare_at_price: null });
  const sale = repricePatch(onSale, 10, 'retail');
  assert.deepEqual(sale, { price: 9.9, compare_at_price: 13.2 });
  // The discount stays at 25%.
  assert.equal(Math.round((1 - sale.price / sale.compare_at_price) * 100), 25);
});

test('retail: wholesale-only products are skipped', () => {
  assert.equal(repricePatch(trade, 10, 'retail'), null);
});

test('wholesale: base price and every tier move; wholesale-only keeps price in step', () => {
  const patch = repricePatch(both, -10, 'wholesale');
  assert.equal(patch.wholesale.price, 8.1);
  assert.equal(patch.wholesale.tiers[0].price, 7.2);
  assert.equal(patch.wholesale.moq, 5);
  assert.equal(patch.price, undefined);
  const tradePatch = repricePatch(trade, 5, 'wholesale');
  assert.equal(tradePatch.wholesale.price, 84);
  assert.equal(tradePatch.price, 84);
  assert.equal(repricePatch(retail, 10, 'wholesale'), null);
});

test('prices round to fils and never fall below AED 0.01', () => {
  const cheap = normalizeProduct({ handle: 'pin', title: 'Pin', price: 0.03, channel: 'retail' });
  assert.equal(repricePatch(cheap, -90, 'retail').price, 0.01);
  const odd = normalizeProduct({ handle: 'odd', title: 'Odd', price: 3.33, channel: 'retail' });
  assert.equal(repricePatch(odd, 7.5, 'retail').price, 3.58);
});

test('input: a non-zero percentage between −90 and +500, for retail or wholesale', () => {
  assert.deepEqual(bulkPriceInput({ percent: '12.5', target: 'retail' }), { percent: 12.5, target: 'retail' });
  assert.throws(() => bulkPriceInput({ percent: 0, target: 'retail' }), /Enter a percentage/);
  assert.throws(() => bulkPriceInput({ percent: 'abc', target: 'retail' }), /Enter a percentage/);
  assert.throws(() => bulkPriceInput({ percent: -95, target: 'retail' }), /between/);
  assert.throws(() => bulkPriceInput({ percent: 600, target: 'wholesale' }), /between/);
  assert.throws(() => bulkPriceInput({ percent: 10, target: 'both' }), /Choose retail or wholesale/);
});
