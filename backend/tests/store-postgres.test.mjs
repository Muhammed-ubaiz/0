// The PostgreSQL store driver: the same behaviour as the file store (one contract run against both),
// documents read back exactly, typed columns and child rows are filled, and sign-in columns are
// never exposed or changed. Uses its own database, idealpack_store_test; skipped without PostgreSQL.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import pg from 'pg';
import { testDatabase } from './helpers/pg.mjs';

const database = await testDatabase('idealpack_store_test');
const skip = database.skip || false;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-store-'));
process.env.LOCAL_DATA_DIR = dir;

let pool;
let drivers = {};
let Conflict;

before(async () => {
  ({ Conflict } = await import('../lib/store.js'));
  const { createStore } = await import('../lib/store.js');
  drivers.file = createStore({ isProduction: false, env: { STORE_DRIVER: 'file' } });
  if (!skip) {
    const { postgresDriver } = await import('../lib/store/postgres.js');
    pool = new pg.Pool({ connectionString: database.url, max: 10 });
    drivers.postgres = postgresDriver({ pool });
  }
});
after(async () => {
  await pool?.end();
  fs.rmSync(dir, { recursive: true, force: true });
});

let seq = 0;
const uid = (label) => `${label}-${(seq += 1)}`;

// ---- One contract, both drivers -------------------------------------------------------------------

for (const name of ['file', 'postgres']) {
  describe(`store contract: ${name}`, { skip: name === 'postgres' ? skip : false }, () => {
    const store = () => drivers[name];

    test('get, set (replace), update (merge), create (conflict), remove', async () => {
      const id = uid('banner');
      assert.equal(await store().get('banners', id), null);
      await store().set('banners', id, { heading: 'Summer', order: 2, extraField: { a: [1, 2] } });
      assert.deepEqual(await store().get('banners', id), { id, heading: 'Summer', order: 2, extraField: { a: [1, 2] } });
      await store().set('banners', id, { heading: 'Winter' });
      assert.deepEqual(await store().get('banners', id), { id, heading: 'Winter' }, 'set replaces the whole document');
      await store().update('banners', id, { order: 5, active: false });
      assert.deepEqual(await store().get('banners', id), { id, heading: 'Winter', order: 5, active: false }, 'update merges');
      const created = uid('banner');
      await store().update('banners', created, { heading: 'New' });
      assert.deepEqual(await store().get('banners', created), { id: created, heading: 'New' }, 'update creates a missing document');
      await assert.rejects(store().create('banners', id, { heading: 'Again' }), (err) => err instanceof Conflict);
      await store().remove('banners', id);
      assert.equal(await store().get('banners', id), null);
      await store().remove('banners', id); // removing twice is fine
    });

    test('all keeps save order; orderBy sorts newest first; limit; count; find', async () => {
      const col = 'inquiries';
      const before = await store().count(col);
      const ids = [uid('inq'), uid('inq'), uid('inq')];
      await store().create(col, ids[0], { type: 'contact', email: 'a@example.com', createdAt: '2026-12-01T10:00:00.000Z', vip: true });
      await store().create(col, ids[1], { type: 'contact', email: 'b@example.com', createdAt: '2026-12-03T10:00:00.000Z', vip: null });
      await store().create(col, ids[2], { type: 'newsletter', email: 'a@example.com', createdAt: '2026-12-02T10:00:00.000Z' });
      assert.equal(await store().count(col), before + 3);
      const mine = (list) => list.map((doc) => doc.id).filter((id) => ids.includes(id));
      assert.deepEqual(mine(await store().all(col)), ids, 'save order');
      assert.deepEqual(mine(await store().all(col, { orderBy: 'createdAt' })), [ids[1], ids[2], ids[0]]);
      assert.equal((await store().all(col, { orderBy: 'createdAt', limit: 1 })).length, 1);
      // An update keeps the document's place.
      await store().update(col, ids[0], { status: 'read' });
      assert.deepEqual(mine(await store().all(col)), ids);
      assert.deepEqual(mine(await store().find(col, 'email', 'a@example.com')), [ids[0], ids[2]], 'by a column');
      assert.deepEqual(mine(await store().find(col, 'vip', true)), [ids[0]], 'by a field without a column');
      assert.deepEqual(mine(await store().find(col, 'vip', null)), [ids[1]], 'an explicit null');
      assert.deepEqual(await store().find(col, 'email', 'nobody@example.com'), []);
    });

    test('batchSet merges many documents at once', async () => {
      const a = uid('cat');
      const b = uid('cat');
      await store().set('categories', a, { name: 'Cups', order: 1, keep: 'me' });
      await store().batchSet('categories', [{ id: a, order: 7 }, { id: b, name: 'Lids' }]);
      assert.deepEqual(await store().get('categories', a), { id: a, name: 'Cups', order: 7, keep: 'me' });
      assert.deepEqual(await store().get('categories', b), { id: b, name: 'Lids' });
    });

    test('transactions: all or nothing; writes apply at the end; a conflict undoes everything', async () => {
      const counter = uid('counter');
      await store().set('counters', counter, { next: 1 });
      await assert.rejects(
        store().transaction(async (tx) => {
          const current = await tx.get('counters', counter);
          tx.set('counters', counter, { next: current.next + 1 });
          throw new Error('stop');
        }),
        /stop/,
      );
      assert.equal((await store().get('counters', counter)).next, 1, 'a failed transaction writes nothing');

      const taken = uid('use');
      await store().create('couponUses', taken, { code: 'X' });
      await assert.rejects(
        store().transaction(async (tx) => {
          tx.update('counters', counter, { next: 99 });
          tx.create('couponUses', taken, { code: 'Y' });
        }),
        (err) => err instanceof Conflict,
      );
      assert.equal((await store().get('counters', counter)).next, 1, 'the conflict undid the other write');

      const seen = await store().transaction(async (tx) => {
        tx.update('counters', counter, { next: 2 });
        return (await tx.get('counters', counter)).next;
      });
      assert.equal(seen, 1, 'staged writes are applied at the end');
      assert.equal((await store().get('counters', counter)).next, 2);
    });

    test('concurrent transactions never lose an increment', async () => {
      const counter = uid('counter');
      await store().set('counters', counter, { next: 0 });
      await Promise.all(Array.from({ length: 25 }, () => store().transaction(async (tx) => {
        const current = await tx.get('counters', counter);
        tx.set('counters', counter, { next: current.next + 1 });
      })));
      assert.equal((await store().get('counters', counter)).next, 25);
    });
  });
}

// ---- PostgreSQL only: exact round trips, columns, child rows, sign-in columns -----------------------

describe('PostgreSQL documents and columns', { skip }, () => {
  const store = () => drivers.postgres;
  const roundTrip = async (col, id, doc) => {
    await store().set(col, id, doc);
    assert.deepEqual(await store().get(col, id), { id, ...structuredClone(doc) }, `${col}/${id} reads back exactly`);
  };
  const row = async (sql, params) => (await pool.query(sql, params)).rows;

  test('orders: every field back exactly; totals, status and items in typed columns and rows', async () => {
    const { buildOrder } = await import('../lib/orders.js');
    const products = new Map([
      ['cup', { handle: 'cup', title: 'Paper Cup 8oz', price: 12.5, channel: 'retail', status: 'active', in_stock: true, sku: 'CUP-8' }],
      ['box', { handle: 'box', title: 'Pizza Box', price: 3.25, channel: 'wholesale', status: 'active', in_stock: true, wholesale: { price: 3.25, moq: 10 } }],
    ]);
    const order = buildOrder(
      { items: [{ handle: 'cup', quantity: 3 }, { handle: 'box', quantity: 20, mode: 'wholesale' }], customer: { name: 'Test Buyer', email: 'Buyer@Example.com', phone: '+971501234567' }, shippingAddress: { emirate: 'Dubai', address: 'Street 1, Al Quoz' }, paymentMethod: 'cash_on_delivery' },
      (handle) => products.get(handle),
      { now: new Date('2026-12-30T08:00:00.000Z') },
    );
    const doc = { ...order, customerUid: null, statusHistory: [{ status: 'pending', at: order.createdAt }], invoice: { number: 'INV-1', issuedAt: order.createdAt }, odd: { createdAtText: 'yesterday' } };
    await roundTrip('orders', order.orderId, doc);
    const [o] = await row('SELECT * FROM "Order" WHERE id = $1', [order.orderId]);
    assert.equal(Number(o.totalAmount), order.totalAmount);
    assert.equal(o.orderStatus, 'pending');
    assert.equal(o.channel, order.channel);
    assert.equal(o.email, 'buyer@example.com', 'searchable email column');
    assert.equal(o.createdAt.toISOString(), order.createdAt);
    const items = await row('SELECT * FROM "OrderItem" WHERE "orderId" = $1 ORDER BY position', [order.orderId]);
    assert.equal(items.length, 2);
    assert.equal(items[0].productHandle, 'cup');
    assert.equal(Number(items[0].unitPrice), 12.5);
    assert.equal(items[1].mode, 'wholesale');

    // A status change through update keeps everything else, and the item rows.
    await store().update('orders', order.orderId, { orderStatus: 'shipped', updatedAt: '2026-12-31T09:00:00.000Z' });
    const back = await store().get('orders', order.orderId);
    assert.deepEqual(back, { id: order.orderId, ...doc, orderStatus: 'shipped', updatedAt: '2026-12-31T09:00:00.000Z' });
    assert.equal((await row('SELECT count(*)::int n FROM "OrderItem" WHERE "orderId" = $1', [order.orderId]))[0].n, 2);
    assert.deepEqual((await store().find('orders', 'orderStatus', 'shipped')).map((d) => d.id), [order.orderId]);
  });

  test('products: nested wholesale fields and variants in columns and rows, odd values kept as they were', async () => {
    const { normalizeProduct } = await import('../lib/product.js');
    const product = normalizeProduct({
      handle: 'clear-cup', title: 'Clear Cup &amp; Lid', price: 2.5, compare_at_price: 3, channel: 'both', category: 'cups', sku: 'CC-1', stock: 40,
      images: ['/img/a.webp', '/img/b.webp'], wholesale: { price: 1.75, moq: 50, cartonQty: 1000, tiers: [{ minQty: 100, price: 1.6 }] },
      variants: [{ name: '12oz', price: 2.75, stock: 10, sku: 'CC-12', colour: 'clear' }, { name: '16oz', stock: null }],
      flags: { featured: true }, createdAt: '2026-12-29T10:00:00.000Z',
    });
    await roundTrip('products', 'clear-cup', product);
    const [p] = await row('SELECT * FROM "Product" WHERE handle = $1', ['clear-cup']);
    assert.equal(Number(p.price), 2.5);
    assert.equal(p.channel, 'both');
    assert.equal(Number(p.wholesalePrice), 1.75);
    assert.equal(p.moq, 50);
    assert.equal(p.stock, 40);
    const variants = await row('SELECT * FROM "ProductVariant" WHERE "productHandle" = $1 ORDER BY position', ['clear-cup']);
    assert.deepEqual(variants.map((v) => [v.name, v.stock]), [['12oz', 10], ['16oz', null]]);

    // Values that don't fit a column are kept exactly, in the JSON column.
    const odd = { title: 'Odd', price: 1.235, stock: 2.5, status: 'hidden', createdAt: '30/12/2026', images: [], variants: [], wholesale: null, channel: 'retail' };
    await roundTrip('products', 'odd', odd);
    const [o] = await row('SELECT price, stock, status, "createdAt", extra FROM "Product" WHERE handle = $1', ['odd']);
    assert.equal(o.price, null);
    assert.equal(o.extra.price, 1.235);
    assert.equal(o.status, null);
    assert.equal(o.createdAt, null);
    await roundTrip('products', 'bare', { title: 'Only a title' });
  });

  test('customer profiles: wholesale details and addresses in their tables; passwords never seen or changed', async () => {
    await pool.query(`INSERT INTO "Customer" (id, email, "passwordHash", "accountType", name, "updatedAt") VALUES ('cust-1', 'shop@example.com', '$argon2id$secret-hash', 'wholesale', 'Shop Owner', now())`);
    const profile = {
      uid: 'cust-1', name: 'Shop Owner', phone: '050 111 2222', blocked: false,
      wholesale: { status: 'pending', businessName: 'Al Noor Cafe', emirate: 'Dubai', area: 'Deira', address: 'Shop 3', contactName: 'Ali', requestedAt: '2026-12-30T07:00:00.000Z', tradeLicense: '' },
      addresses: [{ fullName: 'Ali', phone: '050 111 2222', emirate: 'Dubai', city: 'Dubai', address: 'Shop 3', isDefault: true, landmark: 'near the park' }],
      updatedAt: '2026-12-30T07:00:00.000Z',
    };
    await store().update('customers', 'cust-1', profile);
    const back = await store().get('customers', 'cust-1');
    assert.equal(back.email, 'shop@example.com');
    assert.equal(back.accountType, 'wholesale');
    assert.deepEqual(back.wholesale, profile.wholesale);
    assert.deepEqual(back.addresses, profile.addresses);
    for (const secret of ['passwordHash', 'tokenVersion', 'failedLogins', 'lockedUntil', 'lastLoginAt', 'emailVerifiedAt']) assert.equal(back[secret], undefined, `${secret} is never read`);

    // Approval by the dashboard (same shape as routes/admin.js) lands in the WholesaleAccount row.
    await store().update('customers', 'cust-1', { wholesale: { ...back.wholesale, status: 'approved', reviewedBy: 'admin@example.com' }, email: 'attacker@example.com', accountType: 'customer' });
    const [w] = await row('SELECT status, "businessName", "reviewedBy" FROM "WholesaleAccount" WHERE "customerId" = $1', ['cust-1']);
    assert.deepEqual(w, { status: 'approved', businessName: 'Al Noor Cafe', reviewedBy: 'admin@example.com' });
    const [c] = await row('SELECT email, "accountType", "passwordHash" FROM "Customer" WHERE id = $1', ['cust-1']);
    assert.deepEqual(c, { email: 'shop@example.com', accountType: 'wholesale', passwordHash: '$argon2id$secret-hash' }, 'the store cannot change email, account type or password');
    assert.equal((await row('SELECT count(*)::int n FROM "WholesaleAccount" WHERE "customerId" = $1', ['cust-1']))[0].n, 1);
    assert.deepEqual((await store().find('customers', 'blocked', false)).map((d) => d.id), ['cust-1']);
  });

  test('every other collection reads back exactly', async () => {
    await roundTrip('emails', 'order-1-confirmation', { type: 'order_confirmation', template: 'order', to: ['buyer@example.com'], refs: { orderId: 'ORD-1' }, orderId: 'ORD-1', status: 'pending', attempts: 0, lastError: '', createdAt: '2026-12-30T08:00:00.000Z', updatedAt: '2026-12-30T08:00:00.000Z', sentAt: null, nextAttemptAt: null, claimedAt: null, subject: '', provider: null, providerId: null, attachments: [] });
    assert.equal((await row('SELECT recipient FROM "EmailLog" WHERE id = $1', ['order-1-confirmation']))[0].recipient, 'buyer@example.com');
    await roundTrip('inquiries', 'INQ-1', { id: 'INQ-1', type: 'contact', name: 'Sara', email: 'sara@example.com', phone: '+971501112233', message: 'Do you deliver to Ajman?', status: 'new', notes: [], createdAt: '2026-12-30T08:00:00.000Z' });
    await roundTrip('settings', 'site', { storeName: 'Ideal Pack', delivery: { fee: 15, freeOver: 200 }, payments: { cashOnDelivery: true }, tax: { rate: 5, included: true }, updatedAt: '2026-12-30T08:00:00.000Z' });
    await roundTrip('privateSettings', 'notifications', { ownerEmails: ['owner@example.com'], updatedAt: '2026-12-30T08:00:00.000Z' });
    await roundTrip('invoices', 'INV-2026-0001', { number: 'INV-2026-0001', type: 'invoice', orderId: null, issuedAt: '2026-12-30T08:00:00.000Z', lines: [{ title: 'Cup', qty: 3, total: 37.5 }], totals: { total: 37.5 } });
    await roundTrip('coupons', 'WELCOME10', { code: 'WELCOME10', type: 'percent', value: 10, minOrder: 50, active: true, used: 0, channels: ['retail'], perCustomerLimit: 1, endsAt: '2027-01-31T19:59:59.000Z', createdAt: '2026-12-30T08:00:00.000Z' });
    await roundTrip('couponUses', 'ORD-1', { code: 'WELCOME10', orderId: 'ORD-1', at: '2026-12-30T08:00:00.000Z', discount: 5, customerEmail: 'buyer@example.com', customerUid: null });
    await roundTrip('couponRedemptions', 'WELCOME10:buyer@example.com', { code: 'WELCOME10', count: 1, lastOrderId: 'ORD-1', updatedAt: '2026-12-30T08:00:00.000Z' });
    await roundTrip('inventoryMovements', 'mv-1', { handle: 'cup', sku: 'CUP-8', change: -3, before: 40, after: 37, reason: 'Order placed', ref: 'ORD-1', at: '2026-12-30T08:00:00.000Z' });
    await roundTrip('auditLogs', 'log-1', { at: '2026-12-30T08:00:00.000Z', action: 'product.update', target: 'cup', details: { fields: ['price'] }, uid: 'staff-1', email: 'admin@example.com', role: 'admin', ip: '127.0.0.1' });
    await roundTrip('paymentEvents', 'test:evt_1', { provider: 'test', eventId: 'evt_1', type: 'payment.succeeded', orderId: 'ORD-1', amount: 37.5, currency: 'AED', applied: true, receivedAt: '2026-12-30T08:00:00.000Z' });
    await roundTrip('rateLimits', 'order-ip:1.2.3.4', { count: 3, resetAt: '2026-12-30T08:10:00.000Z', expiresAt: '2026-12-30T08:20:00.000Z' });
    await roundTrip('wholesalePrices', 'box', { price: 3.25, compare_at_price: null, variantPrices: {}, wholesalePrice: 3.25, tiers: [{ minQty: 100, price: 3 }], updatedAt: '2026-12-30T08:00:00.000Z' });
    await roundTrip('categories', 'cups', { handle: 'cups', name: 'Cups', description: '', image: '', parent: null, order: 0, active: true, visibility: { retail: true, wholesale: true }, featured: false });
    await roundTrip('banners', 'hero-1', { placement: 'home', eyebrow: '', heading: 'Eco packaging', subheading: 'Made for UAE kitchens', buttonText: 'Shop', buttonLink: '/shop', desktopImage: '/img/hero.webp', mobileImage: null, theme: 'dark', active: true, order: 0, createdAt: '2026-12-30T08:00:00.000Z', updatedAt: '2026-12-30T08:00:00.000Z' });
    await roundTrip('banners', 'unicode', { heading: 'عبوات صديقة للبيئة ✓', note: 'line\nbreak "quotes"' });
  });

  test('roles on staff rows: passwords untouched, a role change is seen at once', async () => {
    await pool.query(`INSERT INTO "StaffMember" (id, email, name, "passwordHash", role, "updatedAt") VALUES ('staff-9', 'manager@example.com', 'Manager', '$argon2id$staff-hash', 'product_manager', now())`);
    const before = await store().get('admins', 'staff-9');
    assert.equal(before.role, 'product_manager');
    assert.equal(before.passwordHash, undefined);
    await store().update('admins', 'staff-9', { role: 'order_manager', email: 'other@example.com', active: true, updatedBy: 'staff-1', updatedAt: '2026-12-30T08:00:00.000Z' });
    const [s] = await row('SELECT email, role, "passwordHash" FROM "StaffMember" WHERE id = $1', ['staff-9']);
    assert.deepEqual(s, { email: 'manager@example.com', role: 'order_manager', passwordHash: '$argon2id$staff-hash' });
  });

  test('test fixtures can only reset databases whose names end in _test', async () => {
    const { resetTestDatabase } = await import('../lib/store/importer.js');
    const fake = { query: async () => ({ rows: [{ name: 'idealpack_db' }] }) };
    await assert.rejects(resetTestDatabase(fake), /only databases ending in _test/);
  });
});
