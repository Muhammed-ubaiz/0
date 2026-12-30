// The one-time wholesale price move (scripts/split-wholesale-prices.mjs) on the Firestore emulator
// under a demo- project, with records shaped like the live catalogue.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

assert.ok(process.env.FIRESTORE_EMULATOR_HOST, 'Run inside `firebase emulators:exec` (npm run test:emulator).');
const PROJECT = 'demo-idealpack-prices';
Object.assign(process.env, { FIREBASE_PROJECT_ID: PROJECT, GCLOUD_PROJECT: PROJECT, FIREBASE_SERVICE_ACCOUNT_KEY: path.join(os.tmpdir(), 'no-key.json') });
const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const script = path.join(backend, 'scripts', 'split-wholesale-prices.mjs');
const { admin } = await import('../../firebaseConfig.js');
const { splitAll } = await import('../../scripts/split-wholesale-prices.mjs');
const db = admin.firestore();
const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: backend, env: process.env, encoding: 'utf8' });
const read = async (col) => Object.fromEntries((await db.collection(col).get()).docs.map((doc) => [doc.id, doc.data()]));

test('wholesale prices move to wholesalePrices once, nothing is lost, and only counts are printed', async () => {
  // As in the live data: wholesale-only packs carry the wholesale price in `price`, wholesale.price is empty.
  const seed = {
    'soup-cups-500-pack-wholesale': { handle: 'soup-cups-500-pack-wholesale', title: 'Soup Cups – 500 Pack Wholesale', channel: 'wholesale', status: 'active', category: 'paper', price: 377.06, compare_at_price: null, wholesale: { price: null, moq: 1, cartonQty: null, tiers: [], quote: true, available: true } },
    'paper-cup': { handle: 'paper-cup', title: 'Paper Cup 8oz', channel: 'retail', status: 'active', category: 'paper', price: 16, compare_at_price: null, wholesale: { price: null, moq: 1, tiers: [] } },
    'foil-tray': { handle: 'foil-tray', title: 'Foil Tray', channel: 'both', status: 'draft', category: 'foil', price: 12, wholesale: { price: 9, moq: 5, tiers: [{ minQty: 50, price: 8 }] } },
    'legacy-bulk': { handle: 'legacy-bulk', title: 'Clear Bowls – 1000 Pack Bulk', status: 'active', category: 'plastic', price: 199.5 },
  };
  for (const [id, data] of Object.entries(seed)) await db.doc(`products/${id}`).set(data);

  // Report only: counts, nothing written.
  const report = run();
  assert.equal(report.status, 0, report.stderr);
  assert.match(report.stdout, /Products: 4\. Already moved: 0\. To move: 4 \(3 with wholesale prices\)/);
  assert.match(report.stdout, /Nothing was written/);
  assert.ok(!/377|199\.5|soup-cups/.test(report.stdout + report.stderr), 'no product data or prices are printed');
  assert.deepEqual(await read('products'), seed);
  assert.deepEqual(await read('wholesalePrices'), {});

  const moved = run('--apply');
  assert.equal(moved.status, 0, moved.stderr);
  assert.match(moved.stdout, /Done: 4 products moved/);
  assert.ok(!/377|199\.5/.test(moved.stdout));

  const products = await read('products');
  const prices = await read('wholesalePrices');
  assert.deepEqual([products['soup-cups-500-pack-wholesale'].price, products['soup-cups-500-pack-wholesale'].wholesalePricesPrivate], [null, true]);
  assert.equal(prices['soup-cups-500-pack-wholesale'].price, 377.06);
  assert.deepEqual([products['legacy-bulk'].channel, products['legacy-bulk'].price, prices['legacy-bulk'].price], ['wholesale', null, 199.5]);
  assert.deepEqual([products['foil-tray'].price, products['foil-tray'].wholesale.price, products['foil-tray'].wholesale.tiers], [12, null, []]);
  assert.deepEqual([prices['foil-tray'].wholesalePrice, prices['foil-tray'].tiers], [9, [{ minQty: 50, price: 8 }]]);
  assert.deepEqual([products['paper-cup'].price, products['paper-cup'].wholesalePricesPrivate, prices['paper-cup']], [16, true, undefined]);
  // Everything else is exactly as before.
  for (const [id, before] of Object.entries(seed)) {
    for (const key of ['title', 'status', 'category', 'handle']) assert.equal(products[id][key], before[key], `${id}.${key}`);
  }

  // A second run finds nothing to do and changes nothing.
  const summary = await splitAll(db, { apply: true, log: () => {} });
  assert.deepEqual([summary.toMove, summary.written], [0, 0]);
  assert.deepEqual(await read('wholesalePrices'), prices);

  // Production is refused without the owner's go-ahead and a backup.
  const refused = spawnSync(process.execPath, [script, '--apply'], { cwd: backend, encoding: 'utf8', env: { ...process.env, FIRESTORE_EMULATOR_HOST: '', GOOGLE_APPLICATION_CREDENTIALS: '', K_SERVICE: '', FIREBASE_PROJECT_ID: 'idealpack-store', GCLOUD_PROJECT: 'idealpack-store' } });
  assert.notEqual(refused.status, 0);
  for (const id of Object.keys(seed)) await db.doc(`products/${id}`).delete();
  for (const id of Object.keys(prices)) await db.doc(`wholesalePrices/${id}`).delete();
});
