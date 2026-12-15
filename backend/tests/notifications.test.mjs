// Emails, invoices and credit notes, on a throwaway local data folder with a fake email
// transport: nothing is ever sent. Run with: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

process.env.LOCAL_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ipstore-mail-'));
const { createStore } = await import('../lib/store.js');
const { createNotifications, notificationSettingsInput } = await import('../lib/notifications.js');
const { buildDocument, documentTitle, issueDocument, renderPdf, sellerDetails } = await import('../lib/invoice.js');
const { templates, sampleData } = await import('../lib/email/templates.js');
const { createTransport } = await import('../lib/email/transports.js');

/** The text drawn on a PDF's pages (pdfkit writes it as hex chunks split by kerning values). */
const pdfPageText = (pdf) => [...pdf.toString('latin1').matchAll(/\[(.*?)\] TJ/g)]
  .map(([, inner]) => [...inner.matchAll(/<([0-9a-f]+)>/g)].map(([, hex]) => Buffer.from(hex, 'hex').toString('latin1')).join(''))
  .join('\n');

const SITE = { companyName: 'Ideal Pack', phone: '+971 6 564 2072', email: 'info@idealpack.test', address: 'Sharjah Industrial Area 12', whatsapp: '+971 54 991 0027', payments: { bankDetails: '' } };
const catalog = { load: async () => ({ settings: SITE }) };

/** A transport that records what it was given and can be told to fail. */
function fakeDelivery() {
  const sent = [];
  const control = { failures: 0 };
  return {
    sent,
    control,
    delivery: {
      from: 'Ideal Pack <orders@idealpack.test>',
      redirectTo: '',
      status: {},
      transport: {
        name: 'fake',
        async send(message) {
          if (control.failures > 0) {
            control.failures -= 1;
            throw new Error('provider unavailable');
          }
          sent.push(message);
          return { providerId: `fake-${sent.length}` };
        },
      },
    },
  };
}

let seq = 0;
function setup({ clock } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ipstore-mail-'));
  process.env.LOCAL_DATA_DIR = dir;
  const store = createStore({ db: null, hasCredentials: false, isProduction: false });
  // createStore reads DATA_DIR at import; give each setup its own collection names instead.
  const prefix = `t${(seq += 1)}-`;
  const scoped = new Proxy(store, {
    get(target, key) {
      const fn = target[key];
      if (key === 'transaction') return (cb) => target.transaction((tx) => cb(new Proxy(tx, { get: (t, k) => (typeof t[k] === 'function' ? (col, ...rest) => t[k](prefix + col, ...rest) : t[k]) })));
      if (typeof fn !== 'function' || key === 'name') return fn;
      return (col, ...rest) => fn.call(target, prefix + col, ...rest);
    },
  });
  const fake = fakeDelivery();
  const notifications = createNotifications({ store: scoped, catalog, delivery: fake.delivery, log: { error() {}, warn() {} }, clock });
  return { store: scoped, notifications, ...fake };
}

const baseOrder = (id, extra = {}) => ({
  orderId: id,
  createdAt: '2026-12-15T08:00:00.000Z',
  customerUid: 'cust-1',
  customer: { name: 'Sara Ahmed', email: 'sara@cafe.test', phone: '050 123 4567' },
  shippingAddress: { emirate: 'Dubai', city: 'Dubai', address: 'Street 12, Al Barsha', buildingVilla: 'Villa 3' },
  items: [{ handle: 'cup', title: 'Paper Cup 8oz', sku: 'PC-8', mode: 'retail', price: 12.5, quantity: 2, lineTotal: 25 }],
  subtotal: 25, discount: 0, coupon: null, deliveryFee: 15, vatIncluded: 1.9, vatRate: 5, pricesIncludeVat: true, totalAmount: 40,
  paymentMethod: 'cash_on_delivery', paymentStatus: 'pending', orderStatus: 'pending', channel: 'retail',
  statusHistory: [{ status: 'pending', at: '2026-12-15T08:00:00.000Z' }],
  ...extra,
});

test('every template renders HTML and a plain-text version, with values escaped', () => {
  const store = { name: 'Ideal Pack', siteUrl: 'https://idealpack-store.web.app', phone: '1', email: 'a@b.test', address: 'Sharjah' };
  const samples = sampleData(store);
  for (const [key, data] of Object.entries(samples)) {
    const email = templates[key](data);
    assert.ok(email.subject.length > 5, key);
    assert.match(email.html, /^<!doctype html>/, key);
    assert.ok(email.html.includes('logo-original.png'), `${key} has the logo`);
    assert.ok(email.text.length > 40 && !/<[a-z][^>]*>/i.test(email.text), `${key} has a plain-text version without HTML`);
  }
  const hostile = templates.orderConfirmation({ store, order: { ...samples.orderConfirmation.order, customer: { name: '<script>alert(1)</script>', email: 'x@y.test' } } });
  assert.ok(!hostile.html.includes('<script>'));
  assert.ok(hostile.html.includes('&lt;script&gt;'));
});

test('order emails show the stored order’s amounts, not recalculated ones', () => {
  const order = baseOrder('IP-T-1', { subtotal: 99.99, discount: 9.99, coupon: 'SAVE', deliveryFee: 0, totalAmount: 90, vatIncluded: 4.29 });
  const email = templates.orderConfirmation({ store: { name: 'Ideal Pack', siteUrl: 'https://x.test' }, order });
  for (const value of ['AED 99.99', 'AED 9.99', 'AED 90.00', 'AED 4.29', 'SAVE']) assert.ok(email.html.includes(value) && email.text.includes(value), value);
});

test('invoice records copy every amount from the order: retail, wholesale, coupon, VAT added on top', () => {
  const seller = sellerDetails(SITE, { legalName: 'Ideal Pack Trading LLC', trn: '100000000000003' });
  const wholesale = baseOrder('IP-T-2', {
    business: { name: 'Sara Cafe LLC', address: 'Shop 4', area: 'Al Majaz', emirate: 'Sharjah' },
    items: [{ title: 'Cup carton', sku: 'CT-1', mode: 'wholesale', price: 80, quantity: 10, lineTotal: 800 }],
    subtotal: 800, discount: 40, coupon: 'TRADE5', deliveryFee: 0, pricesIncludeVat: false, vatIncluded: 38, totalAmount: 798, channel: 'wholesale',
  });
  const doc = buildDocument({ order: wholesale, seller, number: 'INV-000009', issuedAt: '2026-12-15T10:00:00Z' });
  assert.deepEqual(doc.totals, { subtotal: 800, discount: 40, coupon: 'TRADE5', delivery: 0, vatRate: 5, vat: 38, pricesIncludeVat: false, taxable: 760, total: 798, currency: 'AED' });
  assert.deepEqual(doc.lines, [{ description: 'Cup carton', sku: 'CT-1', mode: 'wholesale', quantity: 10, unitPrice: 80, amount: 800 }]);
  assert.equal(doc.buyer.businessName, 'Sara Cafe LLC');
  assert.deepEqual(doc.buyer.billingAddress, ['Shop 4', 'Al Majaz, Sharjah']);
  assert.equal(documentTitle(doc), 'TAX INVOICE');
  assert.equal(documentTitle({ ...doc, seller: { ...seller, trn: '' } }), 'INVOICE');
  // The arithmetic the invoice shows adds up: subtotal − discount + delivery = taxable + VAT = total.
  assert.equal(Math.round((doc.totals.taxable + doc.totals.vat) * 100) / 100, doc.totals.total);
});

test('the PDF is a real PDF with the invoice number, TRN and totals', async () => {
  const seller = sellerDetails(SITE, { trn: '100000000000003', tradeLicence: 'TL-12345' });
  const doc = buildDocument({ order: baseOrder('IP-T-3'), seller, number: 'INV-000123', issuedAt: '2026-12-15T10:00:00Z' });
  const pdf = await renderPdf(doc, { compress: false });
  assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
  const body = pdfPageText(pdf);
  for (const value of ['INV-000123', 'TAX INVOICE', 'TRN: 100000000000003', 'Trade licence: TL-12345', '40.00', 'IP-T-3', 'Paper Cup 8oz', 'PC-8', 'VAT 5%', '1.90']) assert.ok(body.includes(value), `PDF page shows ${value}`);
});

test('invoice numbers are sequential and unique, and an order is invoiced only once', async () => {
  const { store } = setup();
  for (let i = 1; i <= 6; i += 1) await store.set('orders', `IP-N-${i}`, baseOrder(`IP-N-${i}`, { orderStatus: 'delivered' }));
  const seller = sellerDetails(SITE, {});
  const issued = await Promise.all([1, 2, 3, 4, 5, 6].map((i) => issueDocument(store, { orderId: `IP-N-${i}`, seller, prefix: 'INV' })));
  const numbers = issued.map((result) => result.document.number).sort();
  assert.deepEqual(numbers, ['INV-000001', 'INV-000002', 'INV-000003', 'INV-000004', 'INV-000005', 'INV-000006']);
  const again = await issueDocument(store, { orderId: 'IP-N-1', seller, prefix: 'INV' });
  assert.equal(again.created, false);
  assert.equal(again.document.number, issued[0].document.number);
  assert.equal((await store.get('counters', 'invoice')).next, 7);
});

test('a later price change does not change an issued invoice', async () => {
  const { store, notifications } = setup();
  await store.set('orders', 'IP-P-1', baseOrder('IP-P-1', { orderStatus: 'shipped' }));
  await store.set('products', 'cup', { handle: 'cup', price: 12.5 });
  const { invoice } = await notifications.issueInvoice('IP-P-1');
  await store.update('products', 'cup', { price: 99 });
  const { document } = await notifications.documentPdf(invoice.number);
  assert.equal(document.lines[0].unitPrice, 12.5);
  assert.equal(document.totals.total, 40);
});

test('order placed: customer confirmation and staff notification, never twice', async () => {
  const { store, notifications, sent } = setup();
  const order = baseOrder('IP-O-1');
  await store.set('orders', order.orderId, order);
  const first = await notifications.orderPlaced(order);
  assert.deepEqual(first.map((r) => r.status), ['sent', 'sent']);
  assert.deepEqual(sent.map((m) => m.to), [['sara@cafe.test'], ['info@idealpack.test']]);
  const second = await notifications.orderPlaced(order);
  assert.deepEqual(second.map((r) => r.status), ['duplicate', 'duplicate']);
  assert.equal(sent.length, 2);
});

test('status emails, the invoice at delivery and a credit note on return', async () => {
  const { store, notifications, sent } = setup();
  const order = baseOrder('IP-S-1');
  await store.set('orders', order.orderId, order);
  const step = async (status, extra = {}) => {
    await store.update('orders', order.orderId, { orderStatus: status, ...extra });
    return notifications.orderUpdated(order.orderId);
  };

  for (const status of ['confirmed', 'processing', 'packed']) assert.equal((await step(status)).emails[0].status, 'sent');
  const shipped = await step('shipped', { tracking: { carrier: 'Aramex', number: 'AWB123', url: 'https://track.test/AWB123' } });
  assert.equal(shipped.invoice, null, 'no invoice before the tax point');
  assert.ok(sent.at(-1).html.includes('AWB123') && sent.at(-1).text.includes('https://track.test/AWB123'), 'shipped email has tracking');

  const delivered = await step('delivered', { paymentStatus: 'paid' });
  assert.equal(delivered.invoice.number, 'INV-000001');
  const invoiceEmail = sent.at(-1);
  assert.match(invoiceEmail.subject, /invoice INV-000001/);
  assert.equal(invoiceEmail.attachments[0].filename, 'INV-000001.pdf');
  assert.equal(invoiceEmail.attachments[0].content.subarray(0, 5).toString(), '%PDF-');

  const count = sent.length;
  const repeat = await notifications.orderUpdated(order.orderId);
  assert.equal(repeat.emails.every((r) => r.status === 'duplicate'), true);
  assert.equal(sent.length, count, 'calling it again sends nothing new');

  const returned = await step('returned');
  assert.equal(returned.creditNote.number, 'CN-000001');
  const credit = await store.get('invoices', 'CN-000001');
  assert.equal(credit.relatesTo, 'INV-000001');
  assert.equal(credit.totals.total, 40);
  assert.equal(sent.at(-1).attachments[0].filename, 'CN-000001.pdf');
  assert.ok(await store.get('invoices', 'INV-000001'), 'the invoice itself is kept');
});

test('a cancelled order that was never invoiced gets no invoice or credit note', async () => {
  const { store, notifications, sent } = setup();
  await store.set('orders', 'IP-C-1', baseOrder('IP-C-1', { orderStatus: 'cancelled' }));
  const result = await notifications.orderUpdated('IP-C-1');
  assert.equal(result.invoice, null);
  assert.equal(result.creditNote, null);
  assert.match(sent.at(-1).subject, /cancelled/);
  await assert.rejects(notifications.issueInvoice('IP-C-1'), /can’t be invoiced/);
});

test('bank transfer paid before delivery is invoiced at payment', async () => {
  const { store, notifications } = setup();
  await store.set('orders', 'IP-B-1', baseOrder('IP-B-1', { paymentMethod: 'bank_transfer', orderStatus: 'confirmed', paymentStatus: 'paid' }));
  const result = await notifications.orderUpdated('IP-B-1');
  assert.ok(result.invoice?.number);
});

test('failed emails are kept, retried after a wait, and a failure never throws', async () => {
  let now = new Date('2026-12-15T10:00:00Z');
  const { store, notifications, sent, control } = setup({ clock: () => now });
  await store.set('orders', 'IP-F-1', baseOrder('IP-F-1'));
  control.failures = 2;
  const [confirmation] = await notifications.orderPlaced(baseOrder('IP-F-1'));
  assert.equal(confirmation.status, 'failed');
  let record = await store.get('emails', 'order-IP-F-1-confirmation');
  assert.equal(record.status, 'failed');
  assert.equal(record.attempts, 1);
  assert.equal(record.lastError, 'provider unavailable');
  assert.equal(record.nextAttemptAt, '2026-12-15T10:01:00.000Z');

  assert.equal((await notifications.mailer.processDue()).length, 0, 'not retried before the wait');
  now = new Date('2026-12-15T10:02:00Z');
  await notifications.mailer.processDue();
  record = await store.get('emails', 'order-IP-F-1-confirmation');
  assert.equal(record.status, 'sent');
  assert.equal(record.attempts, 2);
  assert.ok(sent.some((m) => m.id === 'order-IP-F-1-confirmation'));
  // A sent email is never sent again, even by a manual retry.
  const before = sent.length;
  await notifications.mailer.retry('order-IP-F-1-confirmation');
  assert.equal(sent.length, before);
});

test('automatic retries stop after 5 attempts; staff can still retry', async () => {
  let now = new Date('2026-12-15T10:00:00Z');
  const { store, notifications, control } = setup({ clock: () => now });
  control.failures = 99;
  await notifications.welcome({ uid: 'u-9', email: 'new@customer.test' }, 'New');
  for (let i = 0; i < 6; i += 1) {
    now = new Date(now.getTime() + 3 * 3600 * 1000);
    await notifications.mailer.processDue();
  }
  const record = await store.get('emails', 'welcome-u-9');
  assert.equal(record.attempts, 5);
  assert.equal(record.nextAttemptAt, null);
  control.failures = 0;
  assert.equal((await notifications.mailer.retry('welcome-u-9')).status, 'sent');
});

test('switched-off templates are not sent; the welcome email goes once per account', async () => {
  const { store, notifications, sent } = setup();
  await notifications.saveSettings({ email: { templates: { welcome: true, orderConfirmation: false } } });
  await store.set('orders', 'IP-D-1', baseOrder('IP-D-1'));
  const [confirmation, staff] = await notifications.orderPlaced(baseOrder('IP-D-1'));
  assert.equal(confirmation.status, 'disabled');
  assert.equal(staff.status, 'sent');
  await notifications.welcome({ uid: 'u-1', email: 'Me@Customer.test' }, 'Me');
  await notifications.welcome({ uid: 'u-1', email: 'Me@Customer.test' }, 'Me');
  assert.equal(sent.filter((m) => m.id === 'welcome-u-1').length, 1);
  assert.deepEqual(sent.find((m) => m.id === 'welcome-u-1').to, ['me@customer.test']);
});

test('wholesale decisions email once per decision; enquiries notify staff; newsletter sign-ups get nothing', async () => {
  const { store, notifications, sent } = setup();
  await store.set('customers', 'u-w', { email: 'shop@cafe.test', name: 'Cafe', wholesale: { status: 'approved', businessName: 'Cafe LLC', reviewedAt: '2026-12-15T09:00:00Z' } });
  assert.equal((await notifications.wholesaleDecision('u-w')).status, 'sent');
  assert.equal((await notifications.wholesaleDecision('u-w')).status, 'duplicate');
  assert.match(sent.at(-1).subject, /approved/);
  await store.update('customers', 'u-w', { wholesale: { status: 'rejected', businessName: 'Cafe LLC', note: 'Missing licence', reviewedAt: '2026-12-15T11:00:00Z' } });
  assert.equal((await notifications.wholesaleDecision('u-w')).status, 'sent');
  assert.ok(sent.at(-1).html.includes('Missing licence'));

  await store.set('inquiries', 'INQ-1', { type: 'wholesale', name: 'Buyer', email: 'b@test.test', phone: '050', message: 'Need 50 cartons' });
  assert.equal((await notifications.enquiry({ id: 'INQ-1', type: 'wholesale' })).status, 'sent');
  assert.equal((await notifications.enquiry({ id: 'NEWS-1', type: 'newsletter' })).status, 'skipped');
});

test('settings: TRN, recipients and prefixes are checked', () => {
  assert.throws(() => notificationSettingsInput({ invoice: { trn: '12345' } }), /15 digits/);
  assert.throws(() => notificationSettingsInput({ email: { adminRecipients: 'ok@test.test, not-an-email' } }), /not a valid email/);
  assert.throws(() => notificationSettingsInput({ invoice: { prefix: 'IN-V' } }), /letters and numbers/);
  const clean = notificationSettingsInput({ email: { adminRecipients: 'A@Test.test b@test.test' }, invoice: { trn: '100 000 000 000 003', prefix: 'ip' } });
  assert.deepEqual(clean.email.adminRecipients, ['a@test.test', 'b@test.test']);
  assert.equal(clean.invoice.trn, '100000000000003');
  assert.equal(clean.invoice.prefix, 'IP');
});

test('transport choice: outbox in development, nothing in production without a provider, redirect for testing', () => {
  const dev = createTransport({ env: {}, dataDir: os.tmpdir(), isProduction: false });
  assert.equal(dev.transport.name, 'outbox');
  assert.equal(dev.status.live, false);
  const prod = createTransport({ env: {}, dataDir: os.tmpdir(), isProduction: true });
  assert.equal(prod.transport.name, 'none');
  assert.equal(prod.status.configured, false);
  const noKey = createTransport({ env: { EMAIL_PROVIDER: 'brevo', EMAIL_FROM: 'a@b.test' }, dataDir: os.tmpdir(), isProduction: true });
  assert.equal(noKey.transport.name, 'none');
  assert.match(noKey.status.problem, /BREVO_API_KEY/);
  const noFrom = createTransport({ env: { EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'x' }, dataDir: os.tmpdir(), isProduction: true });
  assert.match(noFrom.status.problem, /EMAIL_FROM/);
  const redirected = createTransport({ env: { EMAIL_REDIRECT_TO: 'qa@test.test' }, dataDir: os.tmpdir(), isProduction: false });
  assert.equal(redirected.redirectTo, 'qa@test.test');
  assert.equal(JSON.stringify(createTransport({ env: { EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'secret-key-123', EMAIL_FROM: 'a@b.test' }, dataDir: os.tmpdir(), isProduction: true }).status).includes('secret-key-123'), false, 'status never shows the key');
});

test('a later staff update retries failed emails that are due', async () => {
  let now = new Date('2026-12-15T10:00:00Z');
  const { store, notifications, control } = setup({ clock: () => now });
  await store.set('orders', 'IP-R-1', baseOrder('IP-R-1'));
  control.failures = 1;
  await notifications.orderPlaced(baseOrder('IP-R-1'));
  assert.equal((await store.get('emails', 'order-IP-R-1-confirmation')).status, 'failed');
  now = new Date('2026-12-15T10:05:00Z');
  await store.update('orders', 'IP-R-1', { orderStatus: 'confirmed' });
  const result = await notifications.orderUpdated('IP-R-1');
  assert.equal(result.retried, 1);
  assert.equal((await store.get('emails', 'order-IP-R-1-confirmation')).status, 'sent');
});

test('email records are deleted after the retention period; invoices are kept', async () => {
  let now = new Date('2026-01-01T10:00:00Z');
  const { store, notifications } = setup({ clock: () => now });
  await store.set('orders', 'IP-K-1', baseOrder('IP-K-1', { orderStatus: 'delivered' }));
  await notifications.orderPlaced(baseOrder('IP-K-1'));
  await notifications.orderUpdated('IP-K-1');
  now = new Date('2027-02-01T10:00:00Z');
  await notifications.welcome({ uid: 'u-new', email: 'new@test.test' }, 'New');
  await assert.rejects(notifications.mailer.purge({ days: 7 }), /at least 30 days/);
  const removed = await notifications.mailer.purge({ days: 365 });
  assert.equal(removed, 4, 'confirmation, staff, delivered and invoice emails from a year ago');
  assert.ok(await store.get('emails', 'welcome-u-new'), 'recent emails stay');
  assert.ok(await store.get('invoices', 'INV-000001'), 'the invoice record stays');
});
