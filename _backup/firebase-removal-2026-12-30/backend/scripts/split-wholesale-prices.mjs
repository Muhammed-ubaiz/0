// One-time move of wholesale prices out of the public product records into wholesalePrices/{handle}
// (see lib/productData.js, splitWholesalePrices). Until a product is moved, the security rules keep
// it out of the public storefront; afterwards anyone can read the record, without wholesale prices.
//
//   node scripts/split-wholesale-prices.mjs              report only: counts, nothing is written
//   node scripts/split-wholesale-prices.mjs --apply      move them (emulator or a test project)
//
// - No price is deleted: each product's prices are written to wholesalePrices/{handle} in the same
//   batch that empties them in the public record, so a failure leaves a product either as it was or
//   fully moved. Running it again skips products already moved.
// - Production (idealpack-store) is refused unless ALLOW_PRODUCTION_MIGRATION=yes is set and
//   --backup <folder> names a Firestore backup made by scripts/backup.js export (its manifest
//   must list the products).
// - Only counts are printed, never product data or prices.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WHOLESALE_PRICES, splitWholesalePrices } from '../lib/productData.js';

const PRODUCTION = 'idealpack-store';
const PRODUCTS_PER_BATCH = 200; // two writes each, under Firestore's 500 per batch

/** The writes for one stored product record, or null when it has already been moved. */
export function planProduct(record, existingPrices) {
  const { id, ...stored } = record; // eslint-disable-line no-unused-vars
  const { public: open, prices } = splitWholesalePrices(stored);
  const alreadyPublic = stored.wholesalePricesPrivate === true && JSON.stringify(open) === JSON.stringify({ ...stored, channel: open.channel });
  if (alreadyPublic) return null;
  // Prices already moved earlier are kept unless this record still carries its own.
  return { open, prices: prices ?? existingPrices ?? null };
}

export async function splitAll(db, { apply = false, log = console.log } = {}) {
  const [productSnap, priceSnap] = await Promise.all([db.collection('products').get(), db.collection(WHOLESALE_PRICES).get()]);
  const existing = new Map(priceSnap.docs.map((doc) => [doc.id, doc.data()]));
  const plans = [];
  for (const doc of productSnap.docs) {
    const plan = planProduct({ id: doc.id, ...doc.data() }, existing.get(doc.id));
    if (plan) plans.push({ id: doc.id, ...plan });
  }
  const summary = { products: productSnap.size, toMove: plans.length, withWholesalePrices: plans.filter((plan) => plan.prices).length, alreadyMoved: productSnap.size - plans.length, written: 0 };
  log(`Products: ${summary.products}. Already moved: ${summary.alreadyMoved}. To move: ${summary.toMove} (${summary.withWholesalePrices} with wholesale prices).`);
  if (!apply || !plans.length) return summary;

  for (let i = 0; i < plans.length; i += PRODUCTS_PER_BATCH) {
    const batch = db.batch();
    for (const { id, open, prices } of plans.slice(i, i + PRODUCTS_PER_BATCH)) {
      if (prices) batch.set(db.collection(WHOLESALE_PRICES).doc(id), { ...prices, updatedAt: new Date().toISOString() });
      batch.set(db.collection('products').doc(id), open);
    }
    await batch.commit();
    summary.written += Math.min(PRODUCTS_PER_BATCH, plans.length - i);
    log(`Moved ${summary.written} of ${plans.length}.`);
  }
  return summary;
}

function backupHasProducts(folder) {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
    const entry = manifest.collections?.products ?? manifest.products;
    return Number(entry?.documents ?? entry) > 0;
  } catch {
    return false;
  }
}

async function main(argv) {
  const apply = argv.includes('--apply');
  const backupAt = argv.indexOf('--backup');
  const backup = backupAt >= 0 ? argv[backupAt + 1] : null;
  const { db, hasCredentials, projectId } = await import('../firebaseConfig.js');
  if (!db || !hasCredentials) throw new Error('No Firestore connection: set FIRESTORE_EMULATOR_HOST, or FIREBASE_SERVICE_ACCOUNT_KEY for a real project.');
  const target = process.env.FIRESTORE_EMULATOR_HOST ? `emulator (${projectId})` : projectId;
  if (apply && !process.env.FIRESTORE_EMULATOR_HOST && projectId === PRODUCTION) {
    if (process.env.ALLOW_PRODUCTION_MIGRATION !== 'yes') throw new Error('Refusing to change production. Set ALLOW_PRODUCTION_MIGRATION=yes after the owner approves it.');
    if (!backup || !backupHasProducts(backup)) throw new Error('Refusing to change production without --backup <folder> holding a backup.js export of the products.');
  }
  console.log(`${apply ? 'Moving' : 'Report only (add --apply to move)'}: ${target}`);
  const summary = await splitAll(db, { apply });
  console.log(apply ? `Done: ${summary.written} products moved.` : 'Nothing was written.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
