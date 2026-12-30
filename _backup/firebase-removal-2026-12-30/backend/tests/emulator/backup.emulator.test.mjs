// Backup and restore (scripts/backup.js) on the Firestore emulator under a demo- project.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Run inside `firebase emulators:exec` (npm run test:emulator).');
const PROJECT = 'demo-idealpack-backup';
Object.assign(process.env, { FIREBASE_PROJECT_ID: PROJECT, GCLOUD_PROJECT: PROJECT, FIREBASE_SERVICE_ACCOUNT_KEY: path.join(os.tmpdir(), 'no-key.json') });
const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const script = path.join(backend, 'scripts', 'backup.js');
const { admin } = await import('../../firebaseConfig.js');
const db = admin.firestore();
const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: backend, env: process.env, encoding: 'utf8' });
const snapshot = async (name) => Object.fromEntries((await db.collection(name).get()).docs.map((d) => [d.id, d.data()]));

test('export, damage, restore: products, categories, orders and customers come back exactly', async () => {
  const seed = {
    products: { cup: { title: 'Cup', price: 5, stock: 9, images: ['https://idealpackstore.com/a.png'], flags: { featured: true } }, lid: { title: 'Lid', price: 1.25, stock: null } },
    categories: { cups: { name: 'Cups', order: 1, visibility: { retail: true, wholesale: false } } },
    orders: { 'IP-BK-1': { orderStatus: 'delivered', totalAmount: 40, items: [{ handle: 'cup', quantity: 2, lineTotal: 10 }], customer: { email: 'a@test.ideal' }, invoice: { number: 'INV-000001' } } },
    customers: { 'uid-1': { email: 'a@test.ideal', wholesale: { status: 'approved', businessName: 'Cafe' }, blocked: false } },
    invoices: { 'INV-000001': { number: 'INV-000001', totals: { total: 40 } } },
    counters: { invoice: { next: 2 } },
  };
  for (const [col, docs] of Object.entries(seed)) for (const [id, data] of Object.entries(docs)) await db.doc(`${col}/${id}`).set(data);
  await db.doc('customers/uid-1/cart/cup:retail').set({ handle: 'cup', mode: 'retail', quantity: 2, addedAt: 1 });
  const before = Object.fromEntries(await Promise.all(Object.keys(seed).map(async (col) => [col, await snapshot(col)])));

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-backup-'));
  const exported = run('export', folder);
  assert.equal(exported.status, 0, exported.stderr);
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
  assert.equal(manifest.collections.products.documents, 2);
  assert.equal(manifest.collections.orders.documents, 1);
  assert.equal(manifest.collections['customers/cart'].documents, 1, 'carts are included');
  const carts = JSON.parse(fs.readFileSync(path.join(folder, 'customers.cart.json'), 'utf8'));
  assert.deepEqual(carts, [{ parent: 'uid-1', id: 'cup:retail', data: { handle: 'cup', mode: 'retail', quantity: 2, addedAt: 1 } }]);
  assert.equal(manifest.collections.paymentEvents.documents, 0);
  assert.equal(run('export', folder).status, 1, 'an existing backup is never overwritten');

  // Something goes wrong: a product deleted, an order changed, a customer removed.
  await db.doc('products/cup').delete();
  await db.doc('orders/IP-BK-1').update({ orderStatus: 'cancelled', totalAmount: 0 });
  await db.doc('customers/uid-1').delete();

  assert.equal(run('import', folder).status, 1, 'a restore needs the project id repeated');
  assert.equal(run('import', folder, '--project', 'idealpack-store').status, 1, 'and the right one');
  const restored = run('import', folder, '--project', PROJECT);
  assert.equal(restored.status, 0, restored.stderr);
  for (const col of Object.keys(seed)) assert.deepEqual(await snapshot(col), before[col], col);

  // Only some collections, for example the catalogue.
  await db.doc('products/lid').update({ price: 99 });
  assert.equal(run('import', folder, '--project', PROJECT, '--collections', 'products,categories').status, 0);
  assert.equal((await db.doc('products/lid').get()).data().price, 1.25);

  // A damaged backup is refused, not half-restored.
  const file = path.join(folder, 'orders.json');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('"totalAmount": 40', '"totalAmount": 1'));
  const damaged = run('import', folder, '--project', PROJECT, '--collections', 'orders');
  assert.equal(damaged.status, 1);
  assert.match(damaged.stderr, /checksum/);
  fs.rmSync(folder, { recursive: true, force: true });
});

test('a backup folder inside the repository is refused', () => {
  const result = run('export', path.join(backend, 'tmp-backup'));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /outside the repository/);
  assert.equal(fs.existsSync(path.join(backend, 'tmp-backup')), false);
});
