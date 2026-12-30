// Admin dashboard data layer (src/admin/firebaseAdmin.js) against the Firebase Emulators, with
// firestore.rules enforced. Run from frontend/: npm run test:emulator (see tests/emulator/run.mjs).
//
// Each step calls the same `call(path, { method, body })` the dashboard pages use, signed in as a
// real Auth account. Setup records (staff roles, a sample order, a customer profile, an enquiry)
// are written with the Admin SDK, as the order server or the Firebase console would.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createAdminApi, readStaff } from '../../src/admin/firebaseAdmin.js';
import { PROJECT_ID, loadFirestore, loadStorage, signInAs, signOutAll } from './firebase-emulator.js';

// firebase-admin is a backend dependency; load it from there.
const requireBackend = createRequire(path.resolve(process.env.BACKEND_DIR, 'package.json'));
const { initializeApp, deleteApp } = requireBackend('firebase-admin/app');
const { getAuth } = requireBackend('firebase-admin/auth');
const { getFirestore } = requireBackend('firebase-admin/firestore');

assert.ok(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST, 'Run inside `firebase emulators:exec` (npm run test:emulator).');
assert.ok(PROJECT_ID.startsWith('demo-'), 'Tests must use a demo- project.');

const owner = initializeApp({ projectId: PROJECT_ID }, 'owner');
const ownerAuth = getAuth(owner);
const ownerDb = getFirestore(owner);
// Throwaway accounts that exist only inside this emulator run; a fresh random password each time.
const PASSWORD = randomBytes(18).toString('base64url');

const accounts = {};
async function account(key, role) {
  const email = `${key}@test.ideal`;
  const user = await ownerAuth.createUser({ email, password: PASSWORD, displayName: key });
  if (role) await ownerDb.doc(`admins/${user.uid}`).set({ role, email, active: true, updatedAt: new Date().toISOString(), updatedBy: 'test' });
  accounts[key] = { uid: user.uid, email, role };
}

/** The dashboard's API for one account, signed in on the shared client app. */
async function as(key) {
  const user = await signInAs(accounts[key].email, PASSWORD);
  const staff = await readStaff(user);
  return { user, staff, call: staff ? createAdminApi(user, staff) : null };
}

const refused = (promise, pattern) => assert.rejects(promise, pattern);
let admin;
let sampleImage;

before(async () => {
  await account('admin', 'admin');
  await account('products', 'product_manager');
  await account('orders', 'order_manager');
  await account('customer', null);
  admin = (await as('admin')).call;
});

after(async () => {
  await deleteApp(owner);
});

test('catalogue import copies the bundled products and categories into Firestore', async () => {
  const before = await admin('/products');
  assert.equal(before.inDatabase, false);
  await admin('/catalogue/import', { method: 'POST' });
  const list = await admin('/products');
  assert.equal(list.inDatabase, true);
  assert.ok(list.products.length > 300, `imported ${list.products.length} products`);
  sampleImage = list.products.find((product) => product.image)?.image;
  assert.ok(sampleImage);
});

test('products: create, edit, duplicate, archive and delete', async () => {
  const { categories } = await admin('/products');
  const category = categories.find((item) => !item.parent).handle;
  const body = { title: 'Emulator Test Cup', sku: 'EMU-CUP-1', channel: 'retail', status: 'active', category, regularPrice: '10', stock: '20', images: [sampleImage] };
  const created = await admin('/products', { method: 'POST', body });
  assert.equal(created.handle, 'emulator-test-cup');
  assert.equal(created.price, 10);

  await refused(admin('/products', { method: 'POST', body: { ...body, title: 'Another Cup', handle: 'another-cup' } }), /SKU EMU-CUP-1 is already used/);
  await refused(admin('/products', { method: 'POST', body: { ...body, title: 'Bad', handle: 'bad', sku: '', regularPrice: '10', salePrice: '12' } }), /sale price must be lower/);

  const edited = await admin('/products/emulator-test-cup', { method: 'PUT', body: { ...body, regularPrice: '12', salePrice: '9', stock: '25' } });
  assert.equal(edited.price, 9);
  assert.equal(edited.compare_at_price, 12);
  const moves = await admin('/inventory/movements?handle=emulator-test-cup');
  assert.ok(moves.some((move) => move.handle === 'emulator-test-cup' && move.before === 20 && move.after === 25), 'stock edit is recorded');

  const copy = await admin('/products/emulator-test-cup/duplicate', { method: 'POST' });
  assert.equal(copy.handle, 'emulator-test-cup-copy');
  assert.equal(copy.status, 'draft');
  assert.equal(copy.sku, '');

  await admin('/products/emulator-test-cup-copy', { method: 'DELETE' });
  assert.equal((await admin('/products')).products.find((product) => product.handle === 'emulator-test-cup-copy').status, 'archived');
  await admin('/products/emulator-test-cup-copy?permanent=true', { method: 'DELETE' });
  assert.equal((await admin('/products')).products.some((product) => product.handle === 'emulator-test-cup-copy'), false);
});

test('bulk: feature, unfeature and change prices by a percentage', async () => {
  await admin('/products/bulk', { method: 'POST', body: { handles: ['emulator-test-cup'], action: 'feature' } });
  let cup = (await admin('/products')).products.find((product) => product.handle === 'emulator-test-cup');
  assert.equal(cup.flags.featured, true);
  await admin('/products/bulk', { method: 'POST', body: { handles: ['emulator-test-cup'], action: 'unfeature' } });

  const result = await admin('/products/bulk', { method: 'POST', body: { handles: ['emulator-test-cup'], action: 'price', percent: 10, target: 'retail' } });
  assert.equal(result.count, 1);
  cup = (await admin('/products')).products.find((product) => product.handle === 'emulator-test-cup');
  assert.equal(cup.flags.featured, false);
  assert.equal(cup.price, 9.9);
  assert.equal(cup.compare_at_price, 13.2);

  await refused(admin('/products/bulk', { method: 'POST', body: { handles: ['emulator-test-cup'], action: 'price', percent: 10, target: 'wholesale' } }), /has a wholesale price/);
  await refused(admin('/products/bulk', { method: 'POST', body: { handles: ['emulator-test-cup'], action: 'price', percent: 0, target: 'retail' } }), /Enter a percentage/);
});

test('bulk: move to a category, and stock for products without a stock count', async () => {
  const find = async () => (await admin('/products')).products.find((product) => product.handle === 'emulator-test-cup');
  const original = await find();
  const { categories } = await admin('/products');
  const target = categories.find((item) => !item.parent && item.handle !== original.category);
  await admin('/products/bulk', { method: 'POST', body: { handles: ['emulator-test-cup'], action: 'category', category: target.handle } });
  assert.equal((await find()).category, target.handle);
  assert.equal((await find()).subcategory ?? null, null);
  await refused(admin('/products/bulk', { method: 'POST', body: { handles: ['emulator-test-cup'], action: 'category', category: 'no-such-category' } }), /Choose a category/);
  await admin('/products/bulk', { method: 'POST', body: { handles: ['emulator-test-cup'], action: 'category', category: original.category } });

  const counted = original.stock != null && original.stock !== '';
  if (counted) {
    await refused(admin('/products/bulk', { method: 'POST', body: { handles: ['emulator-test-cup'], action: 'out-of-stock' } }), /stock count/);
  } else {
    const out = await admin('/products/bulk', { method: 'POST', body: { handles: ['emulator-test-cup'], action: 'out-of-stock' } });
    assert.deepEqual([out.count, out.skipped], [1, 0]);
    assert.equal((await find()).in_stock, false);
    await admin('/products/bulk', { method: 'POST', body: { handles: ['emulator-test-cup'], action: 'in-stock' } });
    assert.equal((await find()).in_stock, true);
  }
});

test('categories: create, edit, reorder and delete', async () => {
  await admin('/categories', { method: 'POST', body: { name: 'Emulator Category', description: 'Test' } });
  let list = await admin('/categories');
  assert.ok(list.some((item) => item.handle === 'emulator-category'));
  await admin('/categories/emulator-category', { method: 'PUT', body: { name: 'Emulator Category Two', handle: 'emulator-category' } });
  list = await admin('/categories');
  assert.equal(list.find((item) => item.handle === 'emulator-category').name, 'Emulator Category Two');
  const order = list.map((item) => item.handle).reverse();
  await admin('/categories/reorder', { method: 'POST', body: { handles: order } });
  await admin('/categories/emulator-category', { method: 'DELETE' });
  assert.equal((await admin('/categories')).some((item) => item.handle === 'emulator-category'), false);
});

test('inventory: add, remove and set with history; never below zero', async () => {
  const add = await admin('/inventory/adjust', { method: 'POST', body: { handle: 'emulator-test-cup', mode: 'add', quantity: 5, reason: 'Delivery received' } });
  assert.deepEqual([add.before, add.after], [25, 30]);
  const remove = await admin('/inventory/adjust', { method: 'POST', body: { handle: 'emulator-test-cup', mode: 'remove', quantity: 28, reason: 'Damaged' } });
  assert.equal(remove.after, 2);
  await refused(admin('/inventory/adjust', { method: 'POST', body: { handle: 'emulator-test-cup', mode: 'remove', quantity: 3, reason: 'Too many' } }), /Only 2 in stock/);
  const set = await admin('/inventory/adjust', { method: 'POST', body: { handle: 'emulator-test-cup', mode: 'set', quantity: 4, reason: 'Stock count', lowStockThreshold: 5 } });
  assert.equal(set.after, 4);
  const cup = (await admin('/products')).products.find((product) => product.handle === 'emulator-test-cup');
  assert.equal(cup.lowStockThreshold, 5);
  assert.ok(cup.stock <= cup.lowStockThreshold, 'shows as low stock');
  const moves = (await admin('/inventory/movements')).filter((move) => move.handle === 'emulator-test-cup');
  assert.ok(moves.length >= 4);
});

test('orders: status flow, refused skips, cancellation restocks once', async () => {
  // As the order server would save it: 2 units taken from stock (4 → 2).
  await ownerDb.doc('products/emulator-test-cup').update({ stock: 2, in_stock: true });
  await ownerDb.doc('orders/IP-TEST-1').set({
    orderId: 'IP-TEST-1',
    orderStatus: 'pending',
    paymentStatus: 'pending',
    paymentMethod: 'cash_on_delivery',
    channel: 'retail',
    items: [{ handle: 'emulator-test-cup', title: 'Emulator Test Cup', sku: 'EMU-CUP-1', mode: 'retail', quantity: 2, price: 9.9, lineTotal: 19.8, stockTracked: true }],
    customer: { name: 'Test Buyer', email: 'buyer@test.ideal', phone: '050 000 0000' },
    shippingAddress: { emirate: 'Dubai', address: 'Street 1' },
    subtotal: 19.8, discount: 0, delivery: 15, vat: 1.66, total: 34.8,
    statusHistory: [{ status: 'pending', at: new Date().toISOString() }],
    createdAt: new Date().toISOString(),
  });
  const list = await admin('/orders');
  assert.ok(list.some((order) => order.id === 'IP-TEST-1'));
  const confirmed = await admin('/orders/IP-TEST-1', { method: 'PATCH', body: { status: 'confirmed' } });
  assert.equal(confirmed.orderStatus, 'confirmed');
  await refused(admin('/orders/IP-TEST-1', { method: 'PATCH', body: { status: 'delivered' } }), /./);
  await admin('/orders/IP-TEST-1', { method: 'PATCH', body: { status: 'cancelled', note: 'Customer asked' } });
  let cup = (await ownerDb.doc('products/emulator-test-cup').get()).data();
  assert.equal(cup.stock, 4, 'stock goes back on cancellation');
  await refused(admin('/orders/IP-TEST-1', { method: 'PATCH', body: { status: 'confirmed' } }), /./);
  cup = (await ownerDb.doc('products/emulator-test-cup').get()).data();
  assert.equal(cup.stock, 4, 'never restocked twice');
  const detail = await admin('/orders/IP-TEST-1');
  assert.equal(detail.restocked, true);
  assert.ok(detail.statusHistory.some((entry) => entry.status === 'cancelled'));
});

test('orders: security rules stop direct order creation and fake payments', async () => {
  const fs = await loadFirestore();
  await refused(fs.setDoc(fs.doc(fs.db, 'orders', 'IP-FAKE'), { orderStatus: 'pending' }), /permission/i);
  await refused(fs.updateDoc(fs.doc(fs.db, 'orders', 'IP-TEST-1'), { total: 1 }), /permission/i);
});

test('customers: wholesale approval and blocking', async () => {
  const { uid, email } = accounts.customer;
  await ownerDb.doc(`customers/${uid}`).set({
    uid, email, name: 'Cafe Owner', phone: '050 111 2222', addresses: [], blocked: false,
    wholesale: { status: 'pending', businessName: 'Test Cafe', contactName: 'Cafe Owner', phone: '050 111 2222', emirate: 'Sharjah', area: 'Industrial 12', address: 'Shop 4' },
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  });
  const customers = await admin('/customers');
  assert.equal(customers.find((row) => row.uid === uid).wholesale.status, 'pending');
  const approved = await admin(`/customers/${uid}/wholesale`, { method: 'PATCH', body: { status: 'approved', note: 'Welcome' } });
  assert.equal(approved.status, 'approved');
  await admin(`/customers/${uid}`, { method: 'PATCH', body: { blocked: true } });
  assert.equal((await ownerDb.doc(`customers/${uid}`).get()).data().blocked, true);
  await admin(`/customers/${uid}`, { method: 'PATCH', body: { blocked: false } });
});

test('marketing: banners, coupons, homepage and enquiries', async () => {
  const banner = await admin('/banners', { method: 'POST', body: { placement: 'wholesale', heading: 'Emulator banner', desktopImage: sampleImage, active: true } });
  assert.ok(banner.id);
  await admin(`/banners/${banner.id}`, { method: 'PUT', body: { placement: 'wholesale', heading: 'Emulator banner two', desktopImage: sampleImage, active: false } });
  assert.equal((await admin('/banners')).find((item) => item.id === banner.id).heading, 'Emulator banner two');
  await admin(`/banners/${banner.id}`, { method: 'DELETE' });

  await admin('/coupons', { method: 'POST', body: { code: 'EMU10', type: 'percent', value: '10', channel: 'retail' } });
  await refused(admin('/coupons', { method: 'POST', body: { code: 'EMU10', type: 'percent', value: '10' } }), /./);
  await admin('/coupons/EMU10', { method: 'PATCH', body: { active: false } });
  assert.equal((await admin('/coupons')).find((item) => item.code === 'EMU10').active, false);
  await admin('/coupons/EMU10', { method: 'DELETE' });

  const home = await admin('/homepage');
  await admin('/homepage', { method: 'PUT', body: { ...home, announcements: ['Emulator announcement'] } });
  assert.deepEqual((await admin('/homepage')).announcements, ['Emulator announcement']);

  await ownerDb.doc('inquiries/ENQ-1').set({ type: 'wholesale', name: 'Buyer', email: 'b@test.ideal', message: 'Need 50 cartons', status: 'new', createdAt: new Date().toISOString() });
  const enquiry = await admin('/enquiries/ENQ-1', { method: 'PATCH', body: { status: 'replied', note: 'Sent a quote' } });
  assert.equal(enquiry.status, 'replied');
  assert.equal(enquiry.notes.length, 1);
});

test('settings: save, persist and refuse invalid values', async () => {
  const current = await admin('/settings');
  await admin('/settings', { method: 'PUT', body: { ...current, minOrder: 50, businessHours: 'Sat–Thu 8am–6pm', whatsapp: '+971 50 000 0000', delivery: { fee: 20, freeFrom: 250 } } });
  const saved = await admin('/settings');
  assert.equal(saved.minOrder, 50);
  assert.equal(saved.businessHours, 'Sat–Thu 8am–6pm');
  assert.equal(saved.delivery.fee, 20);
  await refused(admin('/settings', { method: 'PUT', body: { ...current, tax: { vatRate: 80, pricesInclude: true } } }), /VAT rate/);
});

test('roles: managers only reach their own areas, and the rules agree', async () => {
  const productManager = await as('products');
  assert.equal(productManager.staff.role, 'product_manager');
  await refused(productManager.call('/orders'), /role does not allow/);
  await refused(productManager.call('/settings'), /role does not allow/);
  await refused(productManager.call('/products/emulator-test-cup?permanent=true', { method: 'DELETE' }), /role does not allow/);
  const fs = await loadFirestore();
  await refused(fs.getDoc(fs.doc(fs.db, 'orders', 'IP-TEST-1')), /permission/i);

  const orderManager = await as('orders');
  await refused(orderManager.call('/products/bulk', { method: 'POST', body: { handles: ['emulator-test-cup'], action: 'draft' } }), /role does not allow/);
  await refused(fs.updateDoc(fs.doc(fs.db, 'products', 'emulator-test-cup'), { price: 1 }), /permission/i);
  await refused(fs.setDoc(fs.doc(fs.db, 'settings', 'site'), { minOrder: 0 }), /permission/i);

  const customer = await as('customer');
  assert.equal(customer.staff, null, 'a customer has no admin access');
  await refused(fs.getDocs(fs.collection(fs.db, 'orders')), /permission/i);
  await refused(fs.setDoc(fs.doc(fs.db, 'admins', accounts.customer.uid), { role: 'admin', email: accounts.customer.email, active: true }), /permission/i);

  admin = (await as('admin')).call;
});

test('emails, invoices, counters and private settings are server-only, even for admins', async () => {
  await ownerDb.doc('emails/test-email').set({ to: ['a@test.ideal'], status: 'sent' });
  await ownerDb.doc('invoices/INV-TEST').set({ number: 'INV-TEST', totals: { total: 1 } });
  await ownerDb.doc('counters/invoice').set({ next: 2 });
  await ownerDb.doc('privateSettings/notifications').set({ email: { adminRecipients: ['ops@test.ideal'] } });
  const fs = await loadFirestore();
  for (const key of ['admin', 'customer']) {
    await as(key);
    for (const [col, id] of [['emails', 'test-email'], ['invoices', 'INV-TEST'], ['counters', 'invoice'], ['privateSettings', 'notifications']]) {
      await refused(fs.getDoc(fs.doc(fs.db, col, id)), /permission/i);
      await refused(fs.setDoc(fs.doc(fs.db, col, id), { forged: true }), /permission/i);
    }
  }
  admin = (await as('admin')).call;
});

test('the old first-admin account can no longer make itself admin', async () => {
  // The UID that firestore.rules used to pin for first-admin setup (rule removed).
  const pinned = await ownerAuth.createUser({ uid: 'hXHqJuiehNPhuHABobgruWqv2uC3', email: 'owner@test.ideal', password: PASSWORD });
  await signInAs('owner@test.ideal', PASSWORD);
  const fs = await loadFirestore();
  await refused(fs.setDoc(fs.doc(fs.db, 'admins', pinned.uid), { role: 'admin', email: 'owner@test.ideal', active: true, updatedAt: new Date().toISOString(), updatedBy: 'first-admin-setup' }), /permission/i);
  assert.equal((await ownerDb.doc(`admins/${pinned.uid}`).get()).exists, false);
  admin = (await as('admin')).call;
});

test('order managers can only put stock back, never take it away', async () => {
  await as('orders');
  const fs = await loadFirestore();
  const before = (await ownerDb.doc('products/emulator-test-cup').get()).data().stock;
  await fs.updateDoc(fs.doc(fs.db, 'products', 'emulator-test-cup'), { stock: before + 1, in_stock: true, updatedAt: new Date().toISOString() });
  await refused(fs.updateDoc(fs.doc(fs.db, 'products', 'emulator-test-cup'), { stock: 0, in_stock: false, updatedAt: new Date().toISOString() }), /permission/i);
  await refused(fs.updateDoc(fs.doc(fs.db, 'products', 'emulator-test-cup'), { stock: 'lots', updatedAt: new Date().toISOString() }), /permission/i);
  admin = (await as('admin')).call;
});

test('customers: own profile only; no self-approval, no unblocking, no private collections', async () => {
  const { uid, email } = accounts.customer;
  await ownerDb.doc(`customers/${uid}`).set({ uid, email, name: 'Cafe Owner', phone: '', addresses: [], blocked: true, wholesale: { status: 'pending', businessName: 'Test Cafe', phone: '050 111 2222', emirate: 'Sharjah', area: 'Industrial 12', address: 'Shop 4, Street 9', requestedAt: new Date().toISOString() }, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' });
  await as('customer');
  const fs = await loadFirestore();
  const own = fs.doc(fs.db, 'customers', uid);
  const current = (await fs.getDoc(own)).data();
  await refused(fs.setDoc(own, { ...current, wholesale: { ...current.wholesale, status: 'approved' }, updatedAt: new Date().toISOString() }), /permission/i);
  await refused(fs.setDoc(own, { ...current, blocked: false, updatedAt: new Date().toISOString() }), /permission/i);
  await refused(fs.setDoc(own, { ...current, email: 'someone.else@test.ideal', updatedAt: new Date().toISOString() }), /permission/i);
  await refused(fs.setDoc(own, { ...current, role: 'admin', updatedAt: new Date().toISOString() }), /permission/i);
  await refused(fs.getDoc(fs.doc(fs.db, 'customers', accounts.admin.uid)), /permission/i);
  for (const col of ['coupons', 'couponUses', 'couponRedemptions', 'inquiries', 'orders', 'inventoryMovements', 'auditLogs', 'admins']) {
    await refused(fs.getDocs(fs.collection(fs.db, col)), /permission/i);
  }
  await refused(fs.setDoc(fs.doc(fs.db, 'inquiries', 'FAKE'), { type: 'newsletter', email: email }), /permission/i);
  // Signed out: only the public catalogue and settings.
  await signOutAll();
  await refused(fs.getDocs(fs.collection(fs.db, 'customers')), /permission/i);
  assert.ok((await fs.getDoc(fs.doc(fs.db, 'settings', 'site'))).exists());
  await ownerDb.doc(`customers/${uid}`).update({ blocked: false });
  admin = (await as('admin')).call;
});

test('account types: customer and wholesale accounts stay apart', async () => {
  await account('shopper', null);
  await account('trader', null);
  const fs = await loadFirestore();
  const stamp = () => new Date().toISOString();
  const request = { status: 'pending', businessName: 'Trade Cafe', contactName: 'Owner', phone: '050 111 2222', emirate: 'Dubai', area: 'Al Quoz', address: 'Shop 4, Street 9', tradeLicense: '', requestedAt: stamp() };
  const base = (key, extra) => ({ uid: accounts[key].uid, email: accounts[key].email, name: key, phone: '', addresses: [], createdAt: '2026-12-01T00:00:00.000Z', updatedAt: stamp(), ...extra });

  // A customer account can never send a wholesale request or turn itself into a wholesale account.
  await as('shopper');
  const shopper = fs.doc(fs.db, 'customers', accounts.shopper.uid);
  await fs.setDoc(shopper, base('shopper', { accountType: 'customer', wholesale: { status: 'none' } }));
  await refused(fs.setDoc(shopper, base('shopper', { accountType: 'customer', wholesale: request })), /permission/i);
  await refused(fs.setDoc(shopper, base('shopper', { accountType: 'wholesale', wholesale: { status: 'none' } })), /permission/i);
  await refused(fs.setDoc(shopper, base('shopper', { accountType: 'wholesale', wholesale: request })), /permission/i);
  await refused(fs.setDoc(shopper, base('shopper', { wholesale: request })), /permission/i, 'dropping the type does not help');
  await refused(fs.setDoc(shopper, base('shopper', { accountType: 'staff', wholesale: { status: 'none' } })), /permission/i);
  await fs.setDoc(shopper, base('shopper', { accountType: 'customer', wholesale: { status: 'none' }, name: 'Shopper Two' }));

  // A wholesale account applies at sign-up, can withdraw and re-apply, but stays wholesale.
  await as('trader');
  const trader = fs.doc(fs.db, 'customers', accounts.trader.uid);
  await fs.setDoc(trader, base('trader', { accountType: 'wholesale', wholesale: request }));
  await refused(fs.setDoc(trader, base('trader', { accountType: 'customer', wholesale: request })), /permission/i);
  await refused(fs.setDoc(trader, base('trader', { accountType: 'wholesale', wholesale: { ...request, status: 'approved' } })), /permission/i);
  await refused(fs.setDoc(trader, base('trader', { wholesale: { status: 'none' } })), /permission/i, 'withdrawing never turns it into a customer');
  await fs.setDoc(trader, base('trader', { accountType: 'wholesale', wholesale: { status: 'none' } }));
  await fs.setDoc(trader, base('trader', { accountType: 'wholesale', wholesale: { ...request, requestedAt: stamp() } }));

  // Admins approve wholesale accounts only, and never change an account's type.
  admin = (await as('admin')).call;
  await refused(admin(`/customers/${accounts.shopper.uid}/wholesale`, { method: 'PATCH', body: { status: 'approved', note: '' } }), /./);
  assert.equal((await admin(`/customers/${accounts.trader.uid}/wholesale`, { method: 'PATCH', body: { status: 'approved', note: '' } })).status, 'approved');
  await refused(fs.updateDoc(fs.doc(fs.db, 'customers', accounts.trader.uid), { accountType: 'customer', updatedAt: stamp() }), /permission/i);

  // Wholesale packs in the cart: approved wholesale accounts only.
  const line = { handle: 'paper-cup', mode: 'wholesale', quantity: 2, addedAt: 1 };
  await as('trader');
  await fs.setDoc(fs.doc(fs.db, 'customers', accounts.trader.uid, 'cart', 'paper-cup:wholesale'), line);
  await fs.deleteDoc(fs.doc(fs.db, 'customers', accounts.trader.uid, 'cart', 'paper-cup:wholesale'));
  // Even a customer account an admin wrongly marked approved can't add wholesale packs.
  await ownerDb.doc(`customers/${accounts.shopper.uid}`).update({ wholesale: { status: 'approved' } });
  await as('shopper');
  await refused(fs.setDoc(fs.doc(fs.db, 'customers', accounts.shopper.uid, 'cart', 'paper-cup:wholesale'), line), /permission/i);

  // Older profiles without a type: one that applied for wholesale counts as wholesale.
  await ownerDb.doc(`customers/${accounts.shopper.uid}`).set(base('shopper', { wholesale: { ...request, status: 'rejected' } }));
  await fs.setDoc(shopper, base('shopper', { accountType: 'wholesale', wholesale: { status: 'none' } }));
  await refused(fs.setDoc(shopper, base('shopper', { accountType: 'customer', wholesale: { status: 'none' } })), /permission/i);
  admin = (await as('admin')).call;
});

test('wholesale prices: only approved wholesale accounts and staff can read them', async () => {
  admin = (await as('admin')).call;
  const { categories } = await admin('/products');
  const category = categories.find((item) => !item.parent && item.visibility.wholesale).handle;
  const image = sampleImage;
  // A wholesale-only pack (its `price` is a wholesale price) and a product sold both ways.
  await admin('/products', { method: 'POST', body: { title: 'Emu Trade Box', sku: 'EMU-TRADE-1', channel: 'wholesale', status: 'active', category, images: [image], wholesale: { price: '120', moq: '2', tiers: [{ minQty: '10', price: '110' }] } } });
  await admin('/products', { method: 'POST', body: { title: 'Emu Both Cup', sku: 'EMU-BOTH-1', channel: 'both', status: 'active', category, images: [image], regularPrice: '10', wholesale: { price: '8' } } });

  // Stored apart: the public record has no wholesale price, the private one has all of them.
  const stored = (await ownerDb.doc('products/emu-trade-box').get()).data();
  assert.deepEqual([stored.price, stored.compare_at_price, stored.wholesale.price, stored.wholesale.tiers, stored.wholesalePricesPrivate], [null, null, null, [], true]);
  assert.equal(stored.wholesale.moq, 2, 'the minimum order stays public');
  const hidden = (await ownerDb.doc('wholesalePrices/emu-trade-box').get()).data();
  assert.deepEqual([hidden.price, hidden.wholesalePrice, hidden.tiers.map((tier) => tier.price)], [120, 120, [110]]);
  const both = (await ownerDb.doc('products/emu-both-cup').get()).data();
  assert.deepEqual([both.price, both.wholesale.price], [10, null], 'the retail price stays public');
  assert.equal((await ownerDb.doc('wholesalePrices/emu-both-cup').get()).data().wholesalePrice, 8);
  // Staff see them together.
  const joined = (await admin('/products')).products.find((product) => product.handle === 'emu-trade-box');
  assert.deepEqual([joined.price, joined.wholesale.price, joined.wholesale.tiers.length], [120, 120, 1]);

  // A record still holding wholesale prices (not moved yet) is never public.
  await ownerDb.doc('products/emu-legacy-pack').set({ handle: 'emu-legacy-pack', title: 'Emu Legacy Pack Wholesale', channel: 'wholesale', status: 'active', category, price: 99 });

  const fs = await loadFirestore();
  const priceDoc = () => fs.getDoc(fs.doc(fs.db, 'wholesalePrices', 'emu-trade-box'));
  const priceList = () => fs.getDocs(fs.collection(fs.db, 'wholesalePrices'));
  const storefront = () => fs.getDocs(fs.query(fs.collection(fs.db, 'products'), fs.where('status', '==', 'active'), fs.where('wholesalePricesPrivate', '==', true)));
  const noWholesalePrice = (product) => (product.channel !== 'wholesale' || (product.price == null && product.compare_at_price == null)) && (product.wholesale?.price ?? null) === null && !(product.wholesale?.tiers ?? []).length;

  // Signed-out visitors: the storefront query works and carries no wholesale price; nothing else does.
  await signOutAll();
  const open = await storefront();
  assert.ok(open.size > 300, `public catalogue: ${open.size} products`);
  assert.ok(open.docs.every((doc) => noWholesalePrice(doc.data())), 'no public record holds a wholesale price');
  assert.ok(open.docs.some((doc) => doc.id === 'emu-trade-box'));
  assert.ok(!open.docs.some((doc) => doc.id === 'emu-legacy-pack'));
  await refused(fs.getDocs(fs.query(fs.collection(fs.db, 'products'), fs.where('status', '==', 'active'))), /permission/i, 'the old query would include unmoved records');
  await refused(fs.getDoc(fs.doc(fs.db, 'products', 'emu-legacy-pack')), /permission/i);
  await refused(priceDoc(), /permission/i);
  await refused(priceList(), /permission/i);

  // Customer and wholesale accounts in every state; only an approved, unblocked wholesale account gets the prices.
  const request = { businessName: 'Emu Trading', contactName: 'Owner', phone: '050 111 2222', emirate: 'Dubai', area: 'Al Quoz', address: 'Shop 4, Street 9', requestedAt: '2026-12-01T00:00:00.000Z' };
  const profiles = {
    retailBuyer: { accountType: 'customer', wholesale: { status: 'none' } },
    pendingTrader: { accountType: 'wholesale', wholesale: { ...request, status: 'pending' } },
    approvedTrader: { accountType: 'wholesale', wholesale: { ...request, status: 'approved' } },
    rejectedTrader: { accountType: 'wholesale', wholesale: { ...request, status: 'rejected' } },
    blockedTrader: { accountType: 'wholesale', wholesale: { ...request, status: 'approved' }, blocked: true },
    // A customer account an admin wrongly marked approved is still not a wholesale account.
    markedCustomer: { accountType: 'customer', wholesale: { status: 'approved' } },
  };
  for (const [key, profile] of Object.entries(profiles)) {
    await account(key, null);
    await ownerDb.doc(`customers/${accounts[key].uid}`).set({ uid: accounts[key].uid, email: accounts[key].email, name: key, phone: '', addresses: [], createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', ...profile });
  }
  for (const key of ['retailBuyer', 'pendingTrader', 'rejectedTrader', 'blockedTrader', 'markedCustomer']) {
    await as(key);
    await refused(priceDoc(), /permission/i, `${key} reads one price`);
    await refused(priceList(), /permission/i, `${key} lists prices`);
    assert.ok((await storefront()).docs.every((doc) => noWholesalePrice(doc.data())), `${key} sees the public catalogue only`);
  }
  await as('approvedTrader');
  assert.equal((await priceDoc()).data().wholesalePrice, 120);
  assert.ok((await priceList()).docs.some((doc) => doc.id === 'emu-both-cup'));
  // Nobody outside staff can write them, an approved account included.
  await refused(fs.setDoc(fs.doc(fs.db, 'wholesalePrices', 'emu-trade-box'), { wholesalePrice: 1 }), /permission/i);
  // Once no longer approved, the prices are closed again.
  await ownerDb.doc(`customers/${accounts.approvedTrader.uid}`).update({ 'wholesale.status': 'rejected' });
  await refused(priceDoc(), /permission/i, 'approval withdrawn');

  // Staff: every role that can see products reads them; only product staff write them, and never into a public record.
  for (const key of ['admin', 'products', 'orders']) {
    await as(key);
    assert.equal((await priceDoc()).data().price, 120, `${key} reads prices`);
  }
  await as('orders');
  await refused(fs.setDoc(fs.doc(fs.db, 'wholesalePrices', 'emu-trade-box'), { wholesalePrice: 1 }), /permission/i, 'order managers can not set prices');
  await as('products');
  const record = (await fs.getDoc(fs.doc(fs.db, 'products', 'emu-trade-box'))).data();
  await refused(fs.setDoc(fs.doc(fs.db, 'products', 'emu-trade-box'), { ...record, price: 120 }), /permission/i, 'a wholesale price in the public record');
  await refused(fs.setDoc(fs.doc(fs.db, 'products', 'emu-trade-box'), { ...record, wholesale: { ...record.wholesale, price: 120 } }), /permission/i);
  await refused(fs.setDoc(fs.doc(fs.db, 'products', 'emu-trade-box'), { ...record, wholesale: { ...record.wholesale, tiers: [{ minQty: 10, price: 110 }] } }), /permission/i);
  await refused(fs.setDoc(fs.doc(fs.db, 'products', 'emu-trade-box'), { ...record, wholesalePricesPrivate: false }), /permission/i);
  await refused(fs.setDoc(fs.doc(fs.db, 'wholesalePrices', 'emu-trade-box'), { ...hidden, note: 'x' }), /permission/i, 'only price fields');

  // Dashboard actions keep the split: switching channels, repricing, duplicating and deleting.
  admin = (await as('admin')).call;
  await admin('/products/bulk', { method: 'POST', body: { action: 'channel-wholesale', handles: ['emu-both-cup'] } });
  assert.deepEqual([(await ownerDb.doc('products/emu-both-cup').get()).data().price, (await ownerDb.doc('wholesalePrices/emu-both-cup').get()).data().price], [null, 10], 'now wholesale-only: its price is private');
  await admin('/products/bulk', { method: 'POST', body: { action: 'channel-both', handles: ['emu-both-cup'] } });
  assert.equal((await ownerDb.doc('products/emu-both-cup').get()).data().price, 10, 'sold retail again: the retail price is public again');
  await admin('/products/bulk', { method: 'POST', body: { action: 'price', handles: ['emu-trade-box'], percent: 10, target: 'wholesale' } });
  assert.equal((await ownerDb.doc('wholesalePrices/emu-trade-box').get()).data().wholesalePrice, 132);
  assert.equal((await ownerDb.doc('products/emu-trade-box').get()).data().wholesale.price, null);
  const copy = await admin('/products/emu-trade-box/duplicate', { method: 'POST' });
  assert.equal((await ownerDb.doc(`wholesalePrices/${copy.handle}`).get()).data().wholesalePrice, 132);
  assert.equal((await ownerDb.doc(`products/${copy.handle}`).get()).data().wholesale.price, null);
  for (const handle of ['emu-trade-box', 'emu-both-cup', copy.handle]) await admin(`/products/${handle}?permanent=true`, { method: 'DELETE' });
  assert.equal((await ownerDb.doc('wholesalePrices/emu-trade-box').get()).exists, false, 'deleted with its product');
  await ownerDb.doc('products/emu-legacy-pack').delete();
});

test('storage rules: staff images only, right roles, right types and sizes, public reading', async () => {
  const st = await loadStorage();
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const upload = (path, data = png, contentType = 'image/png') => st.uploadBytes(st.ref(st.storage, path), data, { contentType });

  await as('products');
  await upload('catalog/products/rule-test.png');
  await refused(upload('catalog/brand/logo.png'), /unauthorized|permission/i, 'only admins change the logo');
  await refused(upload('catalog/products/evil.svg', new TextEncoder().encode('<svg onload="alert(1)"/>'), 'image/svg+xml'), /unauthorized|permission/i);
  await refused(upload('catalog/products/big.png', new Uint8Array(5 * 1024 * 1024 + 10)), /unauthorized|permission/i);
  await refused(upload('elsewhere/file.png'), /unauthorized|permission/i);
  await refused(st.deleteObject(st.ref(st.storage, 'catalog/products/rule-test.png')), /unauthorized|permission/i, 'only admins delete');

  await as('orders');
  await refused(upload('catalog/products/by-order-manager.png'), /unauthorized|permission/i);
  await as('customer');
  await refused(upload('catalog/products/by-customer.png'), /unauthorized|permission/i);
  await signOutAll();
  await refused(upload('catalog/products/anonymous.png'), /unauthorized|permission/i);
  assert.match(await st.getDownloadURL(st.ref(st.storage, 'catalog/products/rule-test.png')), /rule-test\.png/, 'anyone can view store images');

  await as('admin');
  await upload('catalog/brand/logo.png');
  await st.deleteObject(st.ref(st.storage, 'catalog/products/rule-test.png'));
  admin = (await as('admin')).call;
});

test('carts: each customer reaches only their own, with valid items only', async () => {
  await account('cartb', null);
  const a = accounts.customer.uid;
  const b = accounts.cartb.uid;
  const fs = await loadFirestore();
  const line = { handle: 'paper-cup', mode: 'retail', quantity: 2, addedAt: 1 };
  const at = (uid, id = 'paper-cup:retail') => fs.doc(fs.db, 'customers', uid, 'cart', id);
  const list = (uid) => fs.getDocs(fs.collection(fs.db, 'customers', uid, 'cart'));

  await as('customer');
  await fs.setDoc(at(a), line);
  await fs.setDoc(at(a), { ...line, quantity: 3 });
  assert.equal((await list(a)).size, 1, 'the same product stays one line');
  for (const bad of [{ quantity: 0 }, { quantity: 1000 }, { quantity: 1.5 }, { quantity: '2' }, { mode: 'free' }, { handle: 'other' }, { price: 0.01 }, { uid: b }]) {
    await refused(fs.setDoc(at(a), { ...line, ...bad }), /permission/i);
  }
  await refused(fs.setDoc(at(a, 'second-copy'), line), /permission/i);
  // A size or colour is part of the document's ID.
  await fs.setDoc(at(a, 'paper-cup:retail:12-oz'), { ...line, variant: '12-oz' });
  await refused(fs.setDoc(at(a, 'paper-cup:retail:8-oz'), { ...line, variant: '12-oz' }), /permission/i);
  await refused(fs.setDoc(at(a), { ...line, variant: '12-oz' }), /permission/i);
  await fs.deleteDoc(at(a, 'paper-cup:retail:12-oz'));
  await refused(fs.setDoc(at(b), line), /permission/i);

  const strangersAreRefused = async () => {
    await refused(fs.getDoc(at(a)), /permission/i);
    await refused(list(a), /permission/i);
    await refused(fs.setDoc(at(a), line), /permission/i);
    await refused(fs.deleteDoc(at(a)), /permission/i);
    await refused(fs.getDocs(fs.collectionGroup(fs.db, 'cart')), /permission/i);
  };
  await as('cartb');
  await strangersAreRefused();
  assert.equal((await list(b)).size, 0);
  for (const staff of ['admin', 'orders', 'products']) {
    await as(staff);
    await strangersAreRefused();
  }
  await signOutAll();
  await strangersAreRefused();

  await as('customer');
  assert.equal((await fs.getDoc(at(a))).data().quantity, 3, 'nobody else changed it');
  // Wholesale packs: only while the account is approved, whatever the browser claims.
  const pack = { ...line, mode: 'wholesale' };
  const packAt = at(a, 'paper-cup:wholesale');
  const profile = ownerDb.doc(`customers/${a}`);
  const before = (await profile.get()).data() ?? null;
  for (const status of [null, 'none', 'pending', 'rejected']) {
    if (status) await profile.set({ uid: a, wholesale: { status } });
    else await profile.delete();
    await refused(fs.setDoc(packAt, pack), /permission/i);
  }
  await profile.set({ uid: a, wholesale: { status: 'approved' } });
  await fs.setDoc(packAt, pack);
  await profile.set({ uid: a, wholesale: { status: 'rejected' } });
  await refused(fs.setDoc(packAt, { ...pack, quantity: 5 }), /permission/i);
  await fs.deleteDoc(packAt); // can always be removed
  if (before) await profile.set(before);
  else await profile.delete();
  await fs.deleteDoc(at(a));
  admin = (await as('admin')).call;
});

test('a CSV import keeps variants and descriptions the file leaves out, and refuses bad rows', async () => {
  const body = { title: 'Import Plates 10,25,50 pcs', handle: 'import-plates', channel: 'retail', status: 'active', category: 'plastic-products', sku: 'EMU-IMP-1', description: 'Kept text', regularPrice: '27', variants: [{ name: '10 pcs', price: '27', packQuantity: '10', stock: '' }, { name: '50 pcs', price: '41', packQuantity: '50', stock: '3' }], wholesale: {} };
  const saved = await admin('/products', { method: 'POST', body });
  assert.deepEqual(saved.variants.map((variant) => variant.packQuantity), [10, 50]);
  const done = await admin('/products/import', { method: 'POST', body: { rows: [{ handle: 'import-plates', stock: '8', wholesale: {}, flags: {}, seo: {} }] } });
  assert.deepEqual([done.imported, done.updates, done.creates], [1, 1, 0]);
  const { products } = await admin('/products');
  const after = products.find((product) => product.handle === 'import-plates');
  assert.deepEqual([after.variants.length, after.description, after.stock, after.price, after.sku], [2, 'Kept text', 8, 27, 'EMU-IMP-1']);
  const bad = await admin('/products/import', { method: 'POST', body: { rows: [{ ...body, handle: 'import-two', sku: 'emu-imp-1' }, { ...body, handle: 'import-three', sku: '', packQuantity: '10,25,50' }] } });
  assert.deepEqual(bad.errors.map(({ row }) => row), [2, 3]);
  assert.match(bad.errors[0].error, /already used/);
  assert.ok(!(await admin('/products')).products.some((product) => product.handle === 'import-two'), 'nothing is saved while a row is wrong');
  await admin('/products/import-plates', { method: 'DELETE' });
});

test('order managers can put variant stock back, and change nothing else about variants', async () => {
  const fs = await loadFirestore();
  const at = fs.doc(fs.db, 'products', 'rules-variants');
  const variants = Array.from({ length: 30 }, (_, i) => ({ name: `Size ${i}`, sku: `S${i}`, price: 5, stock: i ? 3 : null }));
  await as('admin');
  await fs.setDoc(at, { handle: 'rules-variants', title: 'Rules variants', channel: 'retail', wholesalePricesPrivate: true, status: 'active', category: 'x', price: 5, stock: 4, variants });
  await as('orders');
  const changed = (index, patch) => variants.map((variant, i) => (i === index ? { ...variant, ...patch } : variant));
  await refused(fs.updateDoc(at, { variants: changed(29, { stock: 2 }) }), /permission/i);
  await refused(fs.updateDoc(at, { variants: changed(29, { price: 0.01 }) }), /permission/i);
  await refused(fs.updateDoc(at, { variants: variants.slice(1) }), /permission/i);
  await refused(fs.updateDoc(at, { stock: 3 }), /permission/i);
  await fs.updateDoc(at, { variants: changed(29, { stock: 5 }), stock: 6, in_stock: true });
  // Rules stop at 1000 expressions per request: one order may put back many sizes of a product at once.
  let most = 0;
  for (let count = 2; count < 30; count += 1) {
    await as('admin');
    await fs.updateDoc(at, { variants });
    await as('orders');
    try {
      await fs.updateDoc(at, { variants: variants.map((variant, i) => (i && i <= count ? { ...variant, stock: 9 } : variant)) });
      most = count;
    } catch { break; }
  }
  console.log(`variants restocked at once: ${most}`);
  assert.ok(most >= 8, `only ${most}`);
  await as('customer');
  await refused(fs.updateDoc(at, { variants: changed(1, { stock: 9 }) }), /permission/i);
  await as('admin');
  await fs.deleteDoc(at);
  admin = (await as('admin')).call;
});

test('team and audit log', async () => {
  await admin('/team', { method: 'POST', body: { uid: accounts.customer.uid, email: accounts.customer.email, role: 'order_manager' } });
  assert.equal((await admin('/team')).find((member) => member.uid === accounts.customer.uid).role, 'order_manager');
  await admin('/team', { method: 'POST', body: { uid: accounts.customer.uid, role: null } });
  await refused(admin('/team', { method: 'POST', body: { uid: accounts.admin.uid, role: 'order_manager' } }), /your own role/);
  const log = await admin('/audit');
  for (const action of ['product.create', 'product.bulk.price', 'inventory.adjust', 'order.update', 'customer.wholesale.approved', 'settings.update', 'team.role']) {
    assert.ok(log.some((entry) => entry.action === action), `audit log has ${action}`);
  }
});
