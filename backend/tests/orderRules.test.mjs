import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { buildOrder } from '../lib/orders.js';
import { NEXT_STATUS, PAYMENT_NEXT, paymentProblem, statusProblem } from '../lib/orderRules.js';
import { settingsInput } from '../lib/validate.js';

test('order statuses: failed deliveries can be sent again, returned or cancelled', () => {
  assert.equal(statusProblem('shipped', 'delivery_failed'), null);
  assert.equal(statusProblem('delivery_failed', 'shipped'), null);
  assert.equal(statusProblem('delivery_failed', 'cancelled'), null);
  assert.equal(statusProblem('pending', 'delivery_failed').status, 409);
  assert.equal(statusProblem('delivered', 'delivery_failed').status, 409);
  assert.equal(statusProblem('shipped', 'lost').status, 400);
});

test('payments: never marked paid without proof', () => {
  const cod = { method: 'cash_on_delivery', current: 'pending', next: 'paid' };
  assert.match(paymentProblem({ ...cod, orderStatus: 'shipped' }).message, /mark the order delivered first/);
  assert.equal(paymentProblem({ ...cod, orderStatus: 'delivered' }), null);
  assert.equal(paymentProblem({ ...cod, orderStatus: 'shipped', reference: 'RCPT-1' }), null);
  const bank = { method: 'bank_transfer', current: 'pending', next: 'paid', orderStatus: 'confirmed' };
  assert.match(paymentProblem(bank).message, /bank transfer reference/);
  assert.equal(paymentProblem({ ...bank, reference: 'FT123' }), null);
  // Online payments come only from the provider.
  assert.equal(paymentProblem({ method: 'card', current: 'pending', next: 'paid', reference: 'x', orderStatus: 'delivered' }).status, 409);
});

test('payments: statuses follow pending → paid/failed → refunded', () => {
  const base = { method: 'bank_transfer', reference: 'FT1', orderStatus: 'delivered' };
  assert.equal(paymentProblem({ ...base, current: 'pending', next: 'failed' }), null);
  assert.equal(paymentProblem({ ...base, current: 'failed', next: 'paid' }), null);
  assert.equal(paymentProblem({ ...base, current: 'paid', next: 'refunded' }), null);
  assert.equal(paymentProblem({ ...base, current: 'pending', next: 'refunded' }).status, 409);
  assert.equal(paymentProblem({ ...base, current: 'refunded', next: 'paid' }).status, 409);
  assert.equal(paymentProblem({ ...base, current: 'pending', next: 'settled' }).status, 400);
});

test('checkout refuses a payment method switched off in the settings', () => {
  const product = { handle: 'cup', title: 'Cup', sku: 'C1', price: 10, channel: 'retail', status: 'active', in_stock: true };
  const body = {
    items: [{ handle: 'cup', quantity: 2 }],
    customer: { name: 'Test Buyer', email: 'buyer@example.com', phone: '+971501234567' },
    shippingAddress: { emirate: 'Dubai', address: 'Street 1, Area' },
  };
  assert.throws(() => buildOrder({ ...body, paymentMethod: 'bank_transfer' }, () => product, { paymentMethods: ['cash_on_delivery'] }), /not available/);
  assert.equal(buildOrder({ ...body, paymentMethod: 'cash_on_delivery' }, () => product, { paymentMethods: ['cash_on_delivery'] }).paymentMethod, 'cash_on_delivery');
});

test('settings: payment methods and the sales launch date are checked', () => {
  const base = { companyName: 'Ideal Pack', phone: '+971 6 564 2072', email: 'a@b.co', delivery: { fee: 10, freeFrom: 100 }, tax: { vatRate: 5 } };
  assert.deepEqual(settingsInput(base).payments, { cashOnDelivery: true, bankTransfer: true, bankDetails: '' });
  assert.throws(() => settingsInput({ ...base, payments: { cashOnDelivery: false, bankTransfer: false } }), /at least one payment method/);
  assert.equal(settingsInput({ ...base, salesStartDate: '2026-12-01' }).salesStartDate, '2026-12-01');
  assert.throws(() => settingsInput({ ...base, salesStartDate: '01/12/2026' }), /must be a date/);
});

test('firestore.rules enforce the same order and payment steps', () => {
  const rules = fs.readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  const table = (fn) => {
    const body = rules.slice(rules.indexOf(`function ${fn}()`));
    const literal = body.slice(body.indexOf('let next = {') + 'let next = '.length, body.indexOf('};') + 1);
    return JSON.parse(literal.replace(/'/g, '"'));
  };
  const orders = table('orderStatusOk');
  delete orders.received; // old records' name for pending
  const expected = Object.fromEntries(Object.entries(NEXT_STATUS).filter(([, next]) => next.length));
  assert.deepEqual(orders, expected);
  const payments = table('paymentOk');
  assert.deepEqual(payments, Object.fromEntries(Object.entries(PAYMENT_NEXT).filter(([, next]) => next.length)));
});

test('the dashboard copy of the order rules matches the backend', () => {
  const strip = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\r\n/g, '\n').split('\n').filter((line) => !line.includes('Keep in step with')).join('\n');
  assert.equal(strip('../../frontend/src/admin/shared/orderRules.js'), strip('../lib/orderRules.js'));
});
