// The product migration (scripts/migrate-products.mjs) on the Firestore emulator: dry run, guards,
// apply, skipping products edited since, and undoing it from the backup.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Run inside `firebase emulators:exec` (npm run test:emulator).');
const PROJECT = 'demo-idealpack-migration';
Object.assign(process.env, { FIREBASE_PROJECT_ID: PROJECT, GCLOUD_PROJECT: PROJECT, FIREBASE_SERVICE_ACCOUNT_KEY: path.join(os.tmpdir(), 'no-key.json') });
const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { admin } = await import('../../firebaseConfig.js');
const { readRecords } = await import('../../scripts/audit-catalogue.mjs');
const db = admin.firestore();
const run = (script, ...args) => spawnSync(process.execPath, [path.join(backend, 'scripts', script), ...args], { cwd: backend, env: process.env, encoding: 'utf8' });
const all = async () => new Map((await db.collection('products').get()).docs.map((doc) => [doc.id, doc.data()]));
const reports = path.join(backend, '..', 'reports', 'product-data');

test('the real plan applies to a copy of the live catalogue, safely and reversibly', async () => {
  const plan = JSON.parse(fs.readFileSync(path.join(reports, 'migration-plan.json'), 'utf8'));
  const products = readRecords(path.join(reports, 'backup', 'products.json'));
  for (let i = 0; i < products.length; i += 400) {
    const batch = db.batch();
    products.slice(i, i + 400).forEach((product) => batch.set(db.doc(`products/${product.handle}`), product));
    await batch.commit();
  }
  const variants = plan.changes.filter(({ group }) => group === 'variants');
  const edited = variants.find(({ handle }) => handle.startsWith('mojito'));
  await db.doc(`products/${edited.handle}`).update({ variants: [{ name: 'Edited in the admin', price: 12 }] });
  const before = await all();

  const dry = run('migrate-products.mjs');
  assert.equal(dry.status, 0, dry.stderr);
  assert.match(dry.stdout, /nothing was written/);
  assert.deepEqual(await all(), before);

  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-migration-'));
  assert.equal(run('backup.js', 'export', folder, '--collections', 'products').status, 0);
  const args = ['--apply', '--groups', 'variants,channel', '--project', PROJECT, '--backup', folder];
  assert.match(run('migrate-products.mjs', '--apply', '--project', PROJECT, '--backup', folder).stderr, /Name the approved groups/);
  assert.match(run('migrate-products.mjs', ...args.map((arg) => (arg === PROJECT ? 'idealpack-store' : arg))).stderr, /repeat its id/);
  assert.match(run('migrate-products.mjs', ...args.slice(0, 5)).stderr, /fresh backup/);
  // A product changed after the backup: the backup can't undo that, so nothing is written.
  await db.doc('products/extra').set({ title: 'Added later', price: 1 });
  assert.match(run('migrate-products.mjs', ...args).stderr, /out of date/);
  await db.doc('products/extra').delete();
  assert.deepEqual(await all(), before);

  const applied = run('migrate-products.mjs', ...args);
  assert.equal(applied.status, 0, applied.stderr);
  const after = await all();
  assert.equal(after.size, products.length, 'no product is added or deleted');
  const plates = [...after.values()].find(({ handle }) => handle.startsWith('7-inch-bio'));
  assert.deepEqual(plates.variants.map(({ name, price, packQuantity }) => [name, price, packQuantity]), [['10 pcs', 27, 10], ['25 pcs', 32, 25], ['50 pcs', 41, 50]]);
  assert.equal(after.get(edited.handle).variants[0].name, 'Edited in the admin', 'an edited product is left alone');
  const changed = new Set(plan.changes.filter(({ group, handle }) => ['variants', 'channel'].includes(group) && handle !== edited.handle).map(({ handle }) => handle));
  for (const [handle, record] of after) if (!changed.has(handle)) assert.deepEqual(record, before.get(handle));
  assert.equal((await db.collection('auditLogs').get()).size, 1);

  // Running it again (with a new backup) changes nothing.
  const second = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-migration-'));
  assert.equal(run('backup.js', 'export', second, '--collections', 'products').status, 0);
  assert.match(run('migrate-products.mjs', ...args.map((arg) => (arg === folder ? second : arg))).stdout, new RegExp(`Done\\. .*done: \\d+`));
  assert.deepEqual(await all(), after);

  // The first backup undoes the migration.
  assert.equal(run('backup.js', 'import', folder, '--project', PROJECT, '--collections', 'products').status, 0);
  assert.deepEqual(await all(), before);
});
