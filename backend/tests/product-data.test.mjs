// Pack quantities, prices, VAT, validation and imports (lib/productData.js, lib/validate.js),
// and the catalogue audit. Run with: npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { discountPercent, formatAED, isInStock, isValidPrice, lineTotal, originalPrice, packCounts, packLabel, packOf, pricePerPiece, roundAED, skuConflict, specsOf, sumLines, unitPrice, vatOn } from '../lib/productData.js';
import { buildOrder } from '../lib/orders.js';
import { normalizeProduct } from '../lib/product.js';
import { importInput, productInput } from '../lib/validate.js';
import { auditCatalogue, sourceVariants, statedPack } from '../scripts/audit-catalogue.mjs';
import { changeState } from '../scripts/migrate-products.mjs';

const PLATES = '7 Inch Bio-Degradable Plates – Eco-Friendly Round Serving Plates, available in 10,25,50 pcs';
const pack = (title) => packOf({ title }).pieces;
const categories = [{ handle: 'cups', name: 'Cups' }, { handle: 'plates', name: 'Plates' }];
const form = (patch = {}) => productInput({ title: 'Paper Cup 8 oz', channel: 'retail', category: 'cups', regularPrice: '10', ...patch }, { categories });
const refused = (patch, message) => assert.throws(() => form(patch), message);

test('the website and the server use exactly the same product module', () => {
  const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(read('../lib/productData.js'), read('../../frontend/src/lib/productData.js'));
});

test('one pack quantity is read from the name, however it is written', () => {
  for (const [title, pieces] of [
    ['Paper Cups 50 pcs', 50], ['Paper Cups [50 PCS]', 50], ['Paper Cups (50 pieces)', 50], ['Paper Cups - 50-pcs', 50], ['Paper Cups 50Pcs', 50],
    ['4 oz Paper Cups – 1,000 pcs', 1000], ['4 oz Paper Cups – 1000 Pcs', 1000], ['Foam Plate, Pack of 25pcs, White', 25], ['Pack of [50 PCS]', 50],
    ['Takeaway Containers – 200 Pack Bulk', 200], ['Sauce Cups – 2000 Units Bulk', 2000], ['Aluminium Container 83120 50 PCS', 50],
  ]) assert.equal(pack(title), pieces, title);
});

test('several pack sizes stay separate: 10,25,50 pcs is never 102,550', () => {
  for (const title of ['available in 10,25,50 pcs', '10, 25, 50 pcs', '10 / 25 / 50 pcs', '10 | 25 | 50 pieces', '10, 25 or 50 pcs', '(10,25,50 pcs)', '[10,25,50] pcs', '10-25-50 pcs']) {
    assert.deepEqual(packCounts(title), [10, 25, 50], title);
  }
  const plates = packOf({ title: PLATES });
  assert.equal(plates.pieces, null);
  assert.equal(packLabel(plates), '10, 25 or 50 pcs');
  assert.equal(pricePerPiece(27, plates.pieces), null, 'no price per piece until a pack is chosen');
  assert.deepEqual(packCounts('100,250,500 pcs'), [100, 250, 500]);
});

test('dimensions, weights and capacities are never a pack quantity', () => {
  for (const title of ['Kraft Gift Paper Bag 43 x 33 x 33', 'Oil Bottle 250 ml', 'Aluminium Foil 2 kg', 'Foil Roll 450 MM 2 kg', 'Glass Jar 1,500 ml', 'Cooler box 66L, 32L, 10L, 5L', 'Garbage bags 80 x 110 CM', 'Paper Cup 2.5 oz', 'Set 20pcs x 6 Items', 'No numbers here', '']) {
    assert.deepEqual(packOf({ title }), { pieces: null, options: [] }, title);
  }
  assert.equal(specsOf({ title: 'Kraft Gift Paper Bag 43 x 33 x 33' }).size, '43 × 33 × 33');
  assert.equal(specsOf({ title: 'Oil Bottle 250 ml' }).capacityMl, 250);
  assert.equal(specsOf({ title: 'Aluminium Foil 2 kg' }).capacity, null);
  assert.equal(pack('Kraft Gift Paper Bag 43 x 33 x 33 1 Piece'), 1);
});

test('no product in the catalogue gets a pack quantity that isn’t in its name', () => {
  const products = JSON.parse(readFileSync(new URL('../data/products.json', import.meta.url), 'utf8'));
  for (const product of products) {
    const { pieces, options } = packOf(product);
    for (const count of [pieces, ...options].filter(Boolean)) {
      assert.ok(count <= 5000, `${product.title}: ${count}`);
      assert.match(product.title, new RegExp(`(?<!\\d)(${count}|${count.toLocaleString('en-US')})(?!\\d)`), product.title);
    }
  }
});

test('admin fields win over the name, and options win over the product', () => {
  assert.equal(packOf({ title: 'Cups 50 pcs', packQuantity: 40 }).pieces, 40);
  assert.equal(packOf({ title: 'Cups 50 pcs', packQuantity: 0 }).pieces, 50, 'an invalid field is ignored');
  assert.equal(packOf({ title: 'Cups', wholesale: { unitsPerCarton: 250 } }, { mode: 'wholesale' }).pieces, 250);
  const product = { title: PLATES, price: 27, variants: [{ name: '10 pcs', price: 27, packQuantity: 10 }, { name: '25 pcs', price: 32, packQuantity: 25 }, { name: '50 pcs', price: 41, packQuantity: 50 }] };
  assert.deepEqual(packOf(product), { pieces: null, options: [10, 25, 50] });
  const each = product.variants.map((variant) => pricePerPiece(unitPrice(product, 'retail', 1, variant), packOf(product, { variant }).pieces));
  assert.deepEqual(each, [2.7, 1.28, 0.82]);
});

test('price per piece is hidden when it can’t be right', () => {
  assert.equal(pricePerPiece(16, 25), 0.64);
  for (const [price, pieces] of [[27, 102550], [10, 0], [10, null], [10, -5], [10, 2.5], [10, 1], [0, 50], [-4, 50], [null, 50], ['abc', 50], [NaN, 50], [Infinity, 50], [0.01, 1000]]) {
    assert.equal(pricePerPiece(price, pieces), null, `${price} / ${pieces}`);
  }
});

test('invalid prices are never sold or shown as AED 0.00', () => {
  for (const value of [0, -1, NaN, Infinity, null, undefined, '', 'free', true, 0.001]) assert.equal(isValidPrice(value), false, String(value));
  for (const value of [null, undefined, '', NaN, 'abc']) assert.equal(formatAED(value), 'AED –');
  assert.equal(formatAED(1234.5), 'AED 1,234.50');
  assert.equal(unitPrice({ price: null }, 'retail'), null);
  const broken = { handle: 'x', title: 'Broken', price: 0, channel: 'retail', in_stock: true };
  const customer = { name: 'Test Person', email: 'a@test.ideal', phone: '0501234567' };
  const order = { items: [{ handle: 'x', quantity: 1 }], customer, shippingAddress: { emirate: 'Dubai', city: 'Deira', address: 'Street 1, shop 2' }, paymentMethod: 'cash_on_delivery' };
  assert.throws(() => buildOrder(order, () => broken), /no valid price/);
});

test('retail, variant and wholesale prices', () => {
  const product = { price: 10, variants: [{ name: 'Large', price: 14 }, { name: 'Small' }], wholesale: { price: 8, moq: 5, tiers: [{ minQty: 10, price: 7 }, { minQty: 50, price: 6.5 }] } };
  assert.equal(unitPrice(product, 'retail', 100), 10, 'retail never uses the wholesale price');
  assert.equal(unitPrice(product, 'retail', 1, product.variants[0]), 14);
  assert.equal(unitPrice(product, 'retail', 1, product.variants[1]), 10);
  assert.deepEqual([5, 9, 10, 49, 50].map((quantity) => unitPrice(product, 'wholesale', quantity)), [8, 8, 7, 7, 6.5]);
});

test('subtotals are exact in fils', () => {
  assert.equal(lineTotal(0.1, 3), 0.3);
  assert.equal(lineTotal(1.005, 1), 1.01);
  assert.equal(lineTotal(19.99, 999), 19970.01);
  assert.equal(sumLines([{ price: 0.1, quantity: 3 }, { price: 0.2, quantity: 3 }, { price: 253.58, quantity: 7 }]), 1775.96);
  assert.equal(sumLines([]), 0);
  assert.equal(roundAED(2.675), 2.68);
});

test('VAT is counted once, inside or on top of the price', () => {
  assert.deepEqual(vatOn(105, 5, true), { vat: 5, total: 105, rate: 5, included: true });
  assert.deepEqual(vatOn(100, 5, false), { vat: 5, total: 105, rate: 5, included: false });
  assert.deepEqual(vatOn(100, 0, true), { vat: 0, total: 100, rate: 0, included: true });
  for (const rate of [NaN, undefined, 'x', -5]) assert.equal(vatOn(100, rate, true).total, 100);
});

test('discounts need a higher original price', () => {
  assert.equal(discountPercent({ price: 75, compare_at_price: 100 }), 25);
  for (const was of [16, 10, 0, null, 'x', -5]) assert.equal(originalPrice({ price: 16, compare_at_price: was }), null);
  assert.equal(discountPercent({ price: 0, compare_at_price: 100 }), 0, 'a broken price is not 100% off');
});

test('the product form refuses bad values with a clear message', () => {
  refused({ title: ' ' }, /Product name/);
  refused({ category: 'nope' }, /existing category/);
  for (const regularPrice of ['', '0', '-5', 'ten', '1,000', '1e3', ' ']) refused({ regularPrice }, /Regular price/);
  refused({ salePrice: '12' }, /lower than the regular price/);
  refused({ salePrice: '10' }, /lower than the regular price/);
  for (const packQuantity of ['0', '-1', '2.5', '10,25,50']) refused({ packQuantity }, /Pack quantity must be a whole number/);
  for (const stock of ['-1', '1.5', 'many']) refused({ stock }, /Stock quantity/);
  refused({ sku: 'bad sku!' }, /SKU can use/);
  refused({ variants: [{ name: '' }] }, /Variant 1 name/);
  refused({ variants: [{ name: '10 pcs' }, { name: '10 PCS' }] }, /different name/);
  refused({ variants: [{ name: 'A', sku: 'S1' }, { name: 'B', sku: 's1' }] }, /different SKU/);
  refused({ variants: [{ name: 'A', price: '0' }] }, /Variant 1 price/);
  refused({ variants: [{ name: 'A', packQuantity: '0' }] }, /Variant 1 pack quantity/);
  refused({ channel: 'wholesale', regularPrice: '', wholesale: { price: '' } }, /holesale price/);
  refused({ channel: 'wholesale', regularPrice: '', wholesale: { price: '50', moq: '0' } }, /Minimum order/);
  const saved = form({ stock: '0', packQuantity: '50', variants: [{ name: '10 pcs', price: '4', packQuantity: '10', stock: '3' }] });
  assert.equal(saved.packQuantity, 50);
  assert.deepEqual(saved.variants[0], { name: '10 pcs', sku: '', price: 4, packQuantity: 10, stock: 3 });
  assert.equal(saved.in_stock, true, 'one option is in stock');
  assert.equal(form({ stock: '0' }).in_stock, false);
  assert.equal(isInStock({ stock: null }), true);
});

test('an SKU belongs to one product, without blocking edits of old duplicates', () => {
  const others = [{ handle: 'a', title: 'A', sku: 'IP-1' }, { handle: 'b', title: 'B', sku: 'IP-1', variants: [{ name: 'L', sku: 'B-L' }] }];
  assert.match(skuConflict({ handle: 'c', sku: 'ip-1' }, others), /already used by “A”/);
  assert.match(skuConflict({ handle: 'c', sku: '', variants: [{ name: 'x', sku: 'B-L' }] }, others), /already used by “B”/);
  assert.equal(skuConflict({ handle: 'a', sku: 'IP-1' }, others, others[0]), null);
  assert.equal(skuConflict({ handle: 'c', sku: '' }, others), null);
});

test('an import keeps what isn’t in the file, and reports every bad row', () => {
  const products = [
    normalizeProduct({ handle: 'plates', title: PLATES, sku: 'P-1', price: 27, compare_at_price: 30, category: 'plates', description: 'Kept', stock: 4, variants: [{ name: '10 pcs', sku: '', price: 27, packQuantity: 10, stock: null }] }),
    normalizeProduct({ handle: 'bulk', title: 'Cups Wholesale', sku: 'W-1', price: 99, category: 'cups' }),
  ];
  const context = { products, categories };
  const { clean, summary } = importInput([{ handle: 'plates', stock: '9' }, { handle: 'bulk', wholesale: { moq: '3' } }], context);
  assert.deepEqual([summary.errors, summary.updates, summary.creates], [[], 2, 0]);
  assert.equal(clean[0].variants[0].packQuantity, 10);
  assert.deepEqual([clean[0].description, clean[0].stock, clean[0].price, clean[0].compare_at_price], ['Kept', 9, 27, 30]);
  assert.deepEqual([clean[1].channel, clean[1].wholesale.price, clean[1].wholesale.moq], ['wholesale', 99, 3]);
  assert.deepEqual(importInput([{ handle: 'plates', variants: [] }], context).clean[0].variants, [], 'an empty column does empty it');

  const row = { title: 'New cup', category: 'cups', regularPrice: '5' };
  const bad = importInput([{ ...row, handle: 'n1', sku: 'N' }, { ...row, handle: 'n2', sku: 'n' }, { ...row, handle: 'n1' }, { ...row, handle: 'n3', regularPrice: '-1' }, { ...row, handle: 'n4', sku: 'W-1' }, { ...row, handle: 'n5', variants: 'oops' }], context).summary.errors;
  assert.deepEqual([...new Set(bad.map(({ row: number }) => number))], [2, 3, 4, 5, 6, 7]);
  assert.match(bad.find(({ row: number }) => number === 4).error, /twice/);
});

test('the audit proposes only what the original store states, and holds contradictions', () => {
  assert.equal(statedPack('Pack size: 1,000 cups inside a box\nMaterial: Paper'), 1000);
  assert.ok(Number.isNaN(statedPack('Pack size: Select Size\nMaterial: x')));
  assert.ok(Number.isNaN(statedPack('Pack size: 300 or 500 Buckets')));
  const plates = { handle: 'plates', title: PLATES, type: '', option: 'package size', description: '', images: 1, variants: [{ name: '10', price: 27, available: true }, { name: '50', price: 41, available: false }] };
  assert.deepEqual(sourceVariants(plates).map(({ name, packQuantity, price, stock }) => [name, packQuantity, price, stock]), [['10 pcs', 10, 27, null], ['50 pcs', 50, 41, 0]]);
  const cups = { handle: 'cups', title: 'Sauce Cups – 2000 Units Bulk', type: 'Wholesale Packaging', description: 'Pack size: 1000 cups\nMaterial: B', images: 1, variants: [{ name: 'Default Title', price: 5, available: true }] };
  const live = [plates, cups].map(({ handle, title, variants }) => normalizeProduct({ handle, title, price: variants[0].price, category: 'cups', image: `${handle}.png`, in_stock: true }));
  const { changes, held } = auditCatalogue({ products: live, categories, source: [plates, cups] });
  assert.deepEqual(changes.filter(({ handle }) => handle === 'cups'), [], 'nothing is guessed for a contradiction');
  assert.ok(held.some(({ handle, field }) => handle === 'cups' && field === 'pack quantity'));
  const [change] = changes.filter(({ group }) => group === 'variants');
  assert.equal(changeState(live[0], change), 'ready');
  assert.equal(changeState({ ...live[0], variants: [{ name: 'Mine' }] }, change), 'changed');
  assert.equal(changeState({ ...live[0], ...change.after }, change), 'done');
  assert.equal(changeState(undefined, change), 'missing');
});
