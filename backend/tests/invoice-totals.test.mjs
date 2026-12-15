// The invoice must show exactly what the customer saw at checkout and what the server charged:
// website total → saved order → invoice, for retail and wholesale, with coupons, delivery and VAT.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildOrder } from '../lib/orders.js';
import { buildDocument, sellerDetails } from '../lib/invoice.js';
import { normalizeProduct } from '../lib/product.js';
import { configureDelivery, configureTax, totalsFor } from '../../frontend/src/lib/pricing.js';

const products = new Map([
  ['cup', normalizeProduct({ handle: 'cup', title: 'Paper Cup', sku: 'PC-1', price: 12.35, channel: 'retail', status: 'active', in_stock: true })],
  ['carton', normalizeProduct({ handle: 'carton', title: 'Cup Carton', sku: 'CT-1', price: 90, channel: 'both', status: 'active', in_stock: true, wholesale: { price: 80, moq: 2, tiers: [{ minQty: 10, price: 72.5 }] } })],
]);
const body = (items, couponCode) => ({ items, couponCode, customer: { name: 'Test Buyer', email: 'buyer@example.com', phone: '+971501234567' }, shippingAddress: { emirate: 'Dubai', address: 'Street 1, Area' }, paymentMethod: 'cash_on_delivery' });
const seller = sellerDetails({ companyName: 'Ideal Pack' }, {});

const CASES = [
  { name: 'retail, VAT included, delivery charged', items: [['cup', 3, 'retail']], tax: { vatRate: 5, pricesInclude: true }, delivery: { fee: 15, freeFrom: 200 } },
  { name: 'retail with a 10% coupon, VAT added on top', items: [['cup', 7, 'retail']], coupon: { code: 'SAVE10', type: 'percent', value: 10, active: true, channel: 'both' }, tax: { vatRate: 5, pricesInclude: false }, delivery: { fee: 15, freeFrom: 200 } },
  { name: 'wholesale tier price, free delivery, fixed coupon', items: [['carton', 12, 'wholesale']], coupon: { code: 'TRADE50', type: 'fixed', value: 50, active: true, channel: 'both' }, tax: { vatRate: 5, pricesInclude: true }, delivery: { fee: 15, freeFrom: 200 } },
  { name: 'mixed retail and wholesale, VAT on top', items: [['cup', 2, 'retail'], ['carton', 2, 'wholesale']], tax: { vatRate: 5, pricesInclude: false }, delivery: { fee: 20, freeFrom: 500 } },
];

for (const c of CASES) {
  test(`checkout, order and invoice agree: ${c.name}`, () => {
    configureDelivery(c.delivery);
    configureTax(c.tax);
    const lines = c.items.map(([handle, quantity, mode]) => {
      const product = products.get(handle);
      const tier = mode === 'wholesale' ? [...(product.wholesale.tiers ?? [])].reverse().find((t) => quantity >= t.minQty) : null;
      return { key: `${handle}:${mode}`, handle, mode, quantity, price: mode === 'wholesale' ? tier?.price ?? product.wholesale.price : product.price };
    });
    const order = buildOrder(body(c.items.map(([handle, quantity, mode]) => ({ handle, quantity, mode })), c.coupon?.code), (h) => products.get(h), { coupon: c.coupon ?? null, delivery: c.delivery, tax: c.tax });
    const site = totalsFor(lines, order.discount);
    const invoice = buildDocument({ order, seller, number: 'INV-TEST', issuedAt: new Date().toISOString() });

    assert.equal(site.total, order.totalAmount, 'website total = server total');
    assert.deepEqual(
      { subtotal: invoice.totals.subtotal, discount: invoice.totals.discount, delivery: invoice.totals.delivery, vat: invoice.totals.vat, total: invoice.totals.total },
      { subtotal: site.subtotal, discount: site.discount, delivery: site.delivery, vat: site.vat, total: site.total },
      'invoice = what the customer saw',
    );
    // The lines add up to the subtotal, and the invoice arithmetic closes.
    assert.equal(Math.round(invoice.lines.reduce((sum, line) => sum + line.amount, 0) * 100) / 100, invoice.totals.subtotal);
    assert.equal(Math.round((invoice.totals.taxable + invoice.totals.vat) * 100) / 100, invoice.totals.total);
    const beforeVat = Math.round((invoice.totals.subtotal - invoice.totals.discount + invoice.totals.delivery) * 100) / 100;
    assert.equal(c.tax.pricesInclude ? invoice.totals.total : invoice.totals.taxable, beforeVat);
  });
}
