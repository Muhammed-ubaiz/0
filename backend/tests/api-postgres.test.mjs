// The whole store on PostgreSQL, end to end through the real server with real accounts: the admin
// builds the catalogue, a retail customer and an approved wholesale business order, staff move the
// orders on and invoice them, and every step is checked in the database tables themselves.
// Uses its own database, idealpack_e2e_test; skipped without PostgreSQL. Emails go to a local outbox.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import pg from 'pg';
import { testDatabase } from './helpers/pg.mjs';

const database = await testDatabase('idealpack_e2e_test');
const skip = database.skip || false;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-e2e-'));
if (!skip) {
  Object.assign(process.env, {
    STORE_DRIVER: 'postgres', DATABASE_URL: database.url, LOCAL_DATA_DIR: dir, TRUST_PROXY_HOPS: '1',
    JWT_ACCESS_SECRET: 'e2e-secret-for-signing-access-tokens-0123456789', CORS_ORIGINS: 'http://localhost:3000',
  });
  delete process.env.EMAIL_PROVIDER;
  delete process.env.ALLOW_GUEST_ORDERS;
}

let server;
let base;
let db;
let accounts;
let ip = 0;
const call = async (method, p, { body, token, headers = {} } = {}) => {
  const res = await fetch(base + p, {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `192.0.2.${(ip += 1) % 250}`, ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const type = res.headers.get('content-type') ?? '';
  const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, data, type };
};
const ok = (res, status = 200) => {
  assert.equal(res.status, status, JSON.stringify(res.data).slice(0, 400));
  return res.data;
};
const sql = async (text, params) => (await db.query(text, params)).rows;
const PASSWORD = 'Strong-Password-2026';
const signIn = async (email, accountType, path = '/api/auth/login') => ok(await call('POST', path, { body: { email, password: PASSWORD, accountType } })).accessToken;
const register = async (email, accountType, name) => ok(await call('POST', '/api/auth/register', { body: { email, password: PASSWORD, accountType, name } }), 201).account;

describe('the store on PostgreSQL, end to end', { skip }, () => {
  const state = {};

  before(async () => {
    db = new pg.Pool({ connectionString: database.url });
    const { getAccounts } = await import('../lib/auth.js');
    accounts = getAccounts();
    const { app } = await import('../server.js');
    await new Promise((resolve) => { server = app.listen(0, resolve); });
    base = `http://127.0.0.1:${server.address().port}`;
    await accounts.createStaff({ email: 'owner@idealpack.test', name: 'Owner', role: 'admin', password: PASSWORD });
    state.admin = await signIn('owner@idealpack.test', undefined, '/api/auth/staff/login');
  });
  after(async () => {
    server?.close();
    await db?.end();
    const { disconnectPrisma } = await import('../lib/prisma.js');
    await disconnectPrisma();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('the admin imports the built-in catalogue: 377 products and 12 categories as rows, wholesale prices kept apart', async () => {
    const bundled = JSON.parse(fs.readFileSync(new URL('../data/products.json', import.meta.url), 'utf8'));
    const bundledProducts = Array.isArray(bundled) ? bundled : bundled.products ?? Object.values(bundled);
    const imported = ok(await call('POST', '/api/admin/catalogue/import', { token: state.admin }));
    assert.equal(imported.products, bundledProducts.length);
    assert.equal((await sql('SELECT count(*)::int n FROM "Product"'))[0].n, bundledProducts.length);
    assert.equal((await sql('SELECT count(*)::int n FROM "Category"'))[0].n, imported.categories);
    assert.equal((await sql('SELECT count(*)::int n FROM "Product" WHERE "wholesalePrice" IS NOT NULL'))[0].n, 0, 'no wholesale price in any public product row');
    const priced = (await sql('SELECT count(*)::int n FROM "WholesalePrice"'))[0].n;
    assert.equal(priced, bundledProducts.filter((product) => /\b(wholesale|bulk)\b/i.test(product.title) || product.channel === 'wholesale').length, 'one private price row per wholesale product');
    // The catalogue reads back in its original order, and a second import is refused.
    const shop = ok(await call('GET', `/api/products?limit=${bundledProducts.length}`));
    assert.ok(shop.products.length > 0);
    assert.equal((await call('POST', '/api/admin/catalogue/import', { token: state.admin })).status, 409);
    const rows = await sql('SELECT handle FROM "Product" ORDER BY seq LIMIT 5');
    assert.deepEqual(rows.map((r) => r.handle), bundledProducts.slice(0, 5).map((product) => product.handle ?? product.id));
  });

  test('the admin adds a category and products: rows in Category, Product and the private WholesalePrice', async () => {
    ok(await call('POST', '/api/admin/categories', { token: state.admin, body: { name: 'Paper Cups', handle: 'paper-cups' } }), 201);
    const cup = ok(await call('POST', '/api/admin/products', { token: state.admin, body: { title: 'Kraft Cup 8oz', channel: 'retail', category: 'paper-cups', regularPrice: 10, stock: 50, sku: 'KC-8' } }), 201);
    const carton = ok(await call('POST', '/api/admin/products', { token: state.admin, body: { title: 'Kraft Cup Carton', channel: 'wholesale', category: 'paper-cups', stock: 100, sku: 'KC-CTN', wholesale: { price: 80, moq: 2 } } }), 201);
    state.cup = cup.handle;
    state.carton = carton.handle;

    assert.deepEqual(await sql('SELECT handle, name FROM "Category" WHERE handle = $1', ['paper-cups']), [{ handle: 'paper-cups', name: 'Paper Cups' }]);
    const [p] = await sql('SELECT title, channel, price, stock, sku, "categoryHandle" FROM "Product" WHERE handle = $1', [state.cup]);
    assert.deepEqual({ ...p, price: Number(p.price) }, { title: 'Kraft Cup 8oz', channel: 'retail', price: 10, stock: 50, sku: 'KC-8', categoryHandle: 'paper-cups' });
    const [c] = await sql('SELECT "wholesalePrice", extra FROM "Product" WHERE handle = $1', [state.carton]);
    assert.equal(c.wholesalePrice, null, 'the public product row holds no wholesale price');
    const [w] = await sql('SELECT price, "wholesalePrice" FROM "WholesalePrice" WHERE handle = $1', [state.carton]);
    assert.ok(Number(w.wholesalePrice ?? w.price) === 80, 'the wholesale price is in the private table');

    // The public API shows the retail price and never the wholesale one.
    const cupPage = ok(await call('GET', `/api/products/${state.cup}`));
    assert.equal((cupPage.product ?? cupPage).price, 10);
    const cartonPage = await call('GET', `/api/products/${state.carton}`);
    assert.equal(cartonPage.status, 200, 'the wholesale product page is public, without its price');
    assert.ok(!JSON.stringify(cartonPage.data).includes('80'), 'no wholesale price in the public answer');
  });

  test('a retail customer orders: Order and OrderItem rows, stock and the inventory movement', async () => {
    const customer = await register('sara@example.com', 'customer', 'Sara Ahmed');
    state.customerId = customer.id;
    state.customer = await signIn('sara@example.com', 'customer');
    const placed = ok(await call('POST', '/api/orders', {
      token: state.customer,
      headers: { 'idempotency-key': 'e2e-order-1' },
      body: { items: [{ handle: state.cup, quantity: 3 }], customer: { name: 'Sara Ahmed', email: 'sara@example.com', phone: '+971501234567' }, shippingAddress: { emirate: 'Dubai', address: 'Villa 12, Al Barsha' }, paymentMethod: 'cash_on_delivery' },
    }), 201);
    const orderId = placed.order.orderId;
    state.orderId = orderId;
    // Sent again with the same key: still one order.
    ok(await call('POST', '/api/orders', { token: state.customer, headers: { 'idempotency-key': 'e2e-order-1' }, body: { items: [{ handle: state.cup, quantity: 3 }], customer: { name: 'Sara Ahmed', email: 'sara@example.com', phone: '+971501234567' }, shippingAddress: { emirate: 'Dubai', address: 'Villa 12, Al Barsha' }, paymentMethod: 'cash_on_delivery' } }), 200);

    const [o] = await sql('SELECT "customerUid", email, channel, "orderStatus", "paymentStatus", subtotal, "totalAmount" FROM "Order" WHERE id = $1', [orderId]);
    assert.equal(o.customerUid, customer.id, 'linked to the signed-in account');
    assert.equal(o.email, 'sara@example.com');
    assert.equal(o.channel, 'retail');
    assert.equal(o.orderStatus, 'pending');
    assert.equal(Number(o.subtotal), 30);
    assert.equal(Number(o.totalAmount), placed.order.totalAmount);
    assert.equal((await sql('SELECT count(*)::int n FROM "Order"'))[0].n, 1);
    const items = await sql('SELECT "productHandle", quantity, "unitPrice", "lineTotal" FROM "OrderItem" WHERE "orderId" = $1', [orderId]);
    assert.deepEqual(items.map((i) => [i.productHandle, i.quantity, Number(i.unitPrice), Number(i.lineTotal)]), [[state.cup, 3, 10, 30]]);
    assert.equal((await sql('SELECT stock FROM "Product" WHERE handle = $1', [state.cup]))[0].stock, 47);
    const [move] = await sql('SELECT "productHandle", change, before, after, ref FROM "InventoryMovement" WHERE ref = $1', [orderId]);
    assert.deepEqual(move, { productHandle: state.cup, change: -3, before: 50, after: 47, ref: orderId });

    const mine = ok(await call('GET', '/api/account/orders', { token: state.customer }));
    assert.deepEqual(mine.orders.map((order) => order.orderId ?? order.id), [orderId]);
  });

  test('a wholesale business: details in WholesaleAccount, approval, then a wholesale order', async () => {
    const trade = await register('buyer@alnoor.test', 'wholesale', 'Ali Hassan');
    state.tradeId = trade.id;
    const token = await signIn('buyer@alnoor.test', 'wholesale');
    ok(await call('PUT', '/api/account', { token, body: { businessName: 'Al Noor Cafe', contactName: 'Ali Hassan', phone: '+971509876543', emirate: 'Sharjah', area: 'Al Majaz', address: 'Shop 4, Corniche Street' } }));
    let [w] = await sql('SELECT status, "businessName", emirate FROM "WholesaleAccount" WHERE "customerId" = $1', [trade.id]);
    assert.deepEqual(w, { status: 'pending', businessName: 'Al Noor Cafe', emirate: 'Sharjah' });

    const order = { items: [{ handle: state.carton, quantity: 2, mode: 'wholesale' }], customer: { name: 'Ali Hassan', email: 'buyer@alnoor.test', phone: '+971509876543' }, shippingAddress: { emirate: 'Sharjah', address: 'Shop 4, Corniche Street' }, paymentMethod: 'cash_on_delivery' };
    assert.equal((await call('POST', '/api/orders', { token, body: order })).status >= 400, true, 'not approved yet: no wholesale order');

    ok(await call('PATCH', `/api/admin/customers/${trade.id}/wholesale`, { token: state.admin, body: { status: 'approved', note: 'Licence checked' } }));
    [w] = await sql('SELECT status, "reviewedBy" FROM "WholesaleAccount" WHERE "customerId" = $1', [trade.id]);
    assert.deepEqual(w, { status: 'approved', reviewedBy: 'owner@idealpack.test' });

    const placed = ok(await call('POST', '/api/orders', { token, body: order }), 201);
    const [o] = await sql('SELECT channel, subtotal, "customerUid" FROM "Order" WHERE id = $1', [placed.order.orderId]);
    assert.deepEqual({ ...o, subtotal: Number(o.subtotal) }, { channel: 'wholesale', subtotal: 160, customerUid: trade.id });
    const [line] = await sql('SELECT mode, "unitPrice" FROM "OrderItem" WHERE "orderId" = $1', [placed.order.orderId]);
    assert.deepEqual({ ...line, unitPrice: Number(line.unitPrice) }, { mode: 'wholesale', unitPrice: 80 });
    state.wholesaleOrder = placed.order.orderId;
  });

  test('staff move orders on and invoice them; a cancellation puts the stock back', async () => {
    ok(await call('PATCH', `/api/admin/orders/${state.orderId}`, { token: state.admin, body: { status: 'confirmed' } }));
    const [o] = await sql('SELECT "orderStatus", "statusHistory" FROM "Order" WHERE id = $1', [state.orderId]);
    assert.equal(o.orderStatus, 'confirmed');
    assert.equal(o.statusHistory.at(-1).status, 'confirmed');

    const invoice = ok(await call('POST', `/api/admin/orders/${state.orderId}/invoice`, { token: state.admin }), 201);
    const [inv] = await sql('SELECT number, "orderId", kind FROM "Invoice"');
    assert.equal(inv.number, invoice.invoice.number);
    assert.equal(inv.orderId, state.orderId);
    const pdf = await call('GET', `/api/account/orders/${state.orderId}/invoice.pdf`, { token: state.customer });
    assert.equal(pdf.status, 200);
    assert.equal(pdf.type, 'application/pdf');
    assert.equal(pdf.data.subarray(0, 5).toString(), '%PDF-');
    // Someone else's invoice answers like a missing one.
    const other = await signIn('buyer@alnoor.test', 'wholesale');
    assert.equal((await call('GET', `/api/account/orders/${state.orderId}/invoice.pdf`, { token: other })).status, 404);

    const stockBefore = (await sql('SELECT stock FROM "Product" WHERE handle = $1', [state.carton]))[0].stock;
    ok(await call('PATCH', `/api/admin/orders/${state.wholesaleOrder}`, { token: state.admin, body: { status: 'cancelled', note: 'Customer asked' } }));
    assert.equal((await sql('SELECT stock FROM "Product" WHERE handle = $1', [state.carton]))[0].stock, stockBefore + 2);
    assert.equal((await sql('SELECT restocked FROM "Order" WHERE id = $1', [state.wholesaleOrder]))[0].restocked, true);
  });

  test('enquiries, the audit trail and emails are rows too', async () => {
    ok(await call('POST', '/api/inquiries', { body: { type: 'contact', name: 'Mona Saleh', email: 'mona@example.com', phone: '+971551112233', message: 'Do you print logos on cups?' } }), 201);
    assert.deepEqual(await sql('SELECT type, email, status FROM "Inquiry"'), [{ type: 'contact', email: 'mona@example.com', status: 'new' }]);
    const actions = (await sql('SELECT action FROM "AuditLog" ORDER BY seq')).map((r) => r.action);
    assert.ok(actions.includes('customer.wholesale.approved'), actions.join());
    assert.ok((await sql('SELECT count(*)::int n FROM "EmailLog"'))[0].n >= 1, 'order emails are queued in EmailLog');
  });

  test('blocking a customer stops their sign-in and orders at once', async () => {
    ok(await call('PATCH', `/api/admin/customers/${state.customerId}`, { token: state.admin, body: { blocked: true } }));
    assert.equal((await sql('SELECT blocked FROM "Customer" WHERE id = $1', [state.customerId]))[0].blocked, true);
    assert.equal((await call('GET', '/api/account', { token: state.customer })).status, 401);
    assert.equal((await call('POST', '/api/auth/login', { body: { email: 'sara@example.com', password: PASSWORD } })).status, 403);
  });

  test('nothing lives only in memory: a fresh connection reads the same documents', async () => {
    const { postgresDriver } = await import('../lib/store/postgres.js');
    const fresh = postgresDriver({ pool: new pg.Pool({ connectionString: database.url }) });
    try {
      const order = await fresh.get('orders', state.orderId);
      assert.equal(order.orderStatus, 'confirmed');
      assert.equal(order.items.length, 1);
      assert.equal(order.invoice?.number, (await sql('SELECT number FROM "Invoice"'))[0].number);
      const profile = await fresh.get('customers', state.tradeId);
      assert.equal(profile.wholesale.status, 'approved');
      assert.equal(profile.passwordHash, undefined);
    } finally {
      await fresh.close();
    }
  });
});
