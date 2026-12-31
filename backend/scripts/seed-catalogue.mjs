// Imports the bundled catalogue (backend/data/categories.json + products.json) into PostgreSQL.
//
//   npm run db:seed:dry                      what would happen; never writes
//   npm run db:seed                          import into the database in DATABASE_URL
//   npm run db:seed -- --with-variants       also add the 22 products' sizes/colours from the
//                                            original store export (reports/product-data/source-catalogue.json)
//   npm run db:seed -- --confirm-host=<host> required when DATABASE_URL is not on this computer
//
// Safe to run again: it only CREATES categories, products and wholesale prices that are missing
// (matched by handle). Anything already in the database (edited in the dashboard, stock, prices)
// is left exactly as it is, and customers, staff, orders and every other table are never touched.
// All writes happen in one transaction: either the whole import is saved or none of it.
//
// It uses the backend's own catalogue code (normalizeProduct, the wholesale-price split and the
// PostgreSQL store), so the rows are exactly what the dashboard's own import would write.
// DATABASE_URL comes from the environment (a value set in the shell wins over backend/.env).
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeCategory, normalizeProduct } from '../lib/product.js';
import { WHOLESALE_PRICES, splitWholesalePrices } from '../lib/productData.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const WITH_VARIANTS = args.includes('--with-variants');
const confirmHost = args.find((arg) => arg.startsWith('--confirm-host='))?.split('=')[1] ?? '';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const line = (text = '') => console.log(text);

// ---- The source data -----------------------------------------------------------------------

const sourceCategories = readJson('data/categories.json');
const sourceProducts = readJson('data/products.json');
const warnings = [];

// Every product carries rating 4.8 and 12 reviews: placeholders from the first import, not real
// reviews. They are not imported (the store must not show invented ratings).
const PLACEHOLDER_FIELDS = ['rating', 'reviews_count'];

/** Sizes/colours with their own prices, from the original store export, by product handle. */
function storeVariants() {
  const file = path.join(root, '..', 'reports', 'product-data', 'source-catalogue.json');
  if (!fs.existsSync(file)) return new Map();
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const list = Array.isArray(data) ? data : data.products ?? Object.values(data);
  return new Map(
    list
      .filter((item) => Array.isArray(item.variants) && item.variants.length > 1)
      .map((item) => [
        item.handle,
        item.variants
          .filter((variant) => variant?.name && Number(variant.price) > 0)
          .map((variant) => ({
            name: String(variant.name).trim(),
            ...(variant.sku ? { sku: String(variant.sku).trim() } : {}),
            price: Number(variant.price),
            // Sold out in the old store: no stock until the dashboard sets some.
            ...(variant.available === false ? { stock: 0 } : {}),
          })),
      ]),
  );
}

const variants = storeVariants();

function buildCategories() {
  const seen = new Set();
  return sourceCategories.flatMap((category, order) => {
    if (!category?.handle) return warnings.push('A category without a handle was skipped.'), [];
    if (seen.has(category.handle)) return warnings.push(`Duplicate category "${category.handle}" skipped.`), [];
    seen.add(category.handle);
    return [{ ...normalizeCategory(category, order), id: category.handle }];
  });
}

function buildProducts(categoryHandles, stamp) {
  const seen = new Set();
  return sourceProducts.flatMap((raw) => {
    if (!raw?.handle) return warnings.push('A product without a handle was skipped.'), [];
    if (seen.has(raw.handle)) return warnings.push(`Duplicate product "${raw.handle}" skipped.`), [];
    seen.add(raw.handle);
    const source = Object.fromEntries(Object.entries(raw).filter(([key]) => !PLACEHOLDER_FIELDS.includes(key)));
    if (WITH_VARIANTS && variants.has(raw.handle)) source.variants = variants.get(raw.handle);
    const product = normalizeProduct(source);
    for (const key of PLACEHOLDER_FIELDS) delete product[key];
    if (!categoryHandles.has(product.category)) warnings.push(`"${product.handle}" is in unknown category "${product.category}".`);
    // The public record and, for wholesale products, the private price record (as the dashboard does).
    const { public: open, prices } = splitWholesalePrices({ ...product, createdAt: stamp, updatedAt: stamp });
    return [{ open: { ...open, id: open.handle }, prices: prices && { ...prices, id: open.handle, updatedAt: stamp } }];
  });
}

// ---- Report helpers --------------------------------------------------------------------------

function imageBreakdown(products, categories) {
  const publicDir = path.join(root, '..', 'frontend', 'public');
  const out = { references: 0, unique: new Set(), hosts: {}, firebaseStorage: 0, dataUri: 0, local: 0, empty: 0, missingFiles: [] };
  const check = (url) => {
    out.references += 1;
    if (!url) return void (out.empty += 1);
    out.unique.add(url);
    if (/^data:/i.test(url)) return void (out.dataUri += 1);
    if (/firebasestorage\.googleapis\.com|\.appspot\.com\//.test(url)) return void (out.firebaseStorage += 1);
    const hosted = url.match(/^https:\/\/idealpack-store\.(?:web\.app|firebaseapp\.com)(\/img\/[^?#]+)$/);
    const host = url.match(/^https?:\/\/([^/]+)/)?.[1];
    if (host) out.hosts[host] = (out.hosts[host] ?? 0) + 1;
    else if (url.startsWith('/')) out.local += 1;
    // Photos are served by the website from frontend/public/img (lib/catalog.js imageUrl()).
    const file = hosted?.[1] ?? (url.startsWith('/img/') ? url : null);
    if (file && !fs.existsSync(path.join(publicDir, decodeURIComponent(file)))) out.missingFiles.push(url);
  };
  for (const { open } of products) for (const url of open.images?.length ? open.images : [open.image]) check(url);
  for (const category of categories) check(category.image);
  return out;
}

function databaseLabel(url) {
  try {
    const parsed = new URL(url);
    return { host: parsed.hostname, label: `${parsed.hostname}:${parsed.port || 5432}/${parsed.pathname.slice(1)}` };
  } catch {
    return { host: '', label: '(DATABASE_URL is not a valid URL)' };
  }
}

// ---- Run -------------------------------------------------------------------------------------

const stamp = new Date().toISOString();
const categories = buildCategories();
const products = buildProducts(new Set(categories.map((category) => category.handle)), stamp);
const priced = products.filter(({ prices }) => prices);
const withVariants = products.filter(({ open }) => open.variants?.length);
const images = imageBreakdown(products, categories);
const duplicateSkus = Object.entries(products.reduce((acc, { open }) => ((acc[open.sku] = (acc[open.sku] ?? 0) + 1), acc), {})).filter(([sku, n]) => sku && n > 1);

line(`Catalogue import ${DRY ? '(DRY RUN: nothing is written)' : ''}`);
line('Source: backend/data/categories.json, backend/data/products.json');
line(`  categories ${categories.length} | products ${products.length} (retail ${products.filter(({ open }) => open.channel === 'retail').length}, wholesale ${products.filter(({ open }) => open.channel === 'wholesale').length}, both ${products.filter(({ open }) => open.channel === 'both').length})`);
line(`  wholesale price records ${priced.length} | products with variants ${withVariants.length} (${withVariants.reduce((n, { open }) => n + open.variants.length, 0)} variants)${WITH_VARIANTS ? '' : `; ${variants.size} more available with --with-variants`}`);
line(`  not imported: ${PLACEHOLDER_FIELDS.join(', ')} (placeholder values on every product, not real reviews)`);
line(`  SKUs shared by more than one product: ${duplicateSkus.length} (products are matched by handle, never by SKU)`);
line(`Images: ${images.references} references, ${images.unique.size} unique | hosts ${JSON.stringify(images.hosts)} | local paths ${images.local} | Firebase Storage ${images.firebaseStorage} | data URIs ${images.dataUri} | empty ${images.empty} | files missing from frontend/public ${images.missingFiles.length}`);
for (const warning of warnings) line(`  warning: ${warning}`);

if (DRY) {
  line('\nSample product records (as saved):');
  const samples = [products.find(({ open }) => open.channel === 'retail'), products.find(({ prices }) => prices)].filter(Boolean);
  for (const { open, prices } of samples) line(JSON.stringify({ product: open, wholesalePrices: prices ?? null }, null, 2));
}

const url = process.env.DATABASE_URL;
if (!url) {
  line(`\nDATABASE_URL is not set: ${DRY ? 'compared with nothing (no database to read).' : 'nothing imported.'}`);
  process.exit(DRY ? 0 : 1);
}
const target = databaseLabel(url);
line(`\nDatabase: ${target.label}`);
if (!DRY && !LOCAL_HOSTS.has(target.host) && confirmHost !== target.host) {
  line(`Refusing to write to a database that isn't on this computer without --confirm-host=${target.host}`);
  process.exit(1);
}

const { pool } = await import('../db.js');
const { createStore } = await import('../lib/store.js');
let exitCode = 0;
try {
  const store = createStore({ isProduction: true, env: { ...process.env, STORE_DRIVER: 'postgres' } });
  const existing = {
    categories: new Set((await store.all('categories')).map((doc) => doc.id)),
    products: new Set((await store.all('products')).map((doc) => doc.id)),
    prices: new Set((await store.all(WHOLESALE_PRICES)).map((doc) => doc.id)),
  };
  const newCategories = categories.filter((category) => !existing.categories.has(category.id));
  const newProducts = products.filter(({ open }) => !existing.products.has(open.id));
  // Price records only go with products created now; an existing product's prices are left alone.
  const newPrices = newProducts.filter(({ prices }) => prices && !existing.prices.has(prices.id));
  line(`Already in the database: ${existing.categories.size} categories, ${existing.products.size} products, ${existing.prices.size} wholesale price records`);
  line(`${DRY ? 'Would create' : 'Creating'}: ${newCategories.length} categories, ${newProducts.length} products, ${newPrices.length} wholesale price records (existing ones are not changed)`);

  if (!DRY && newCategories.length + newProducts.length + newPrices.length > 0) {
    await store.transaction(async (tx) => {
      for (const category of newCategories) tx.create('categories', category.id, category);
      for (const { open } of newProducts) tx.create('products', open.id, open);
      for (const { prices } of newPrices) tx.create(WHOLESALE_PRICES, prices.id, prices);
    });
    const after = { categories: await store.count('categories'), products: await store.count('products'), prices: await store.count(WHOLESALE_PRICES) };
    line(`Saved. Now in the database: ${after.categories} categories, ${after.products} products, ${after.prices} wholesale price records`);
    await refreshCaches();
  } else if (!DRY) {
    line('Nothing to import: everything is already in the database.');
  }
} catch (error) {
  exitCode = 1;
  line(`Import failed, nothing was saved: ${error.code ?? ''} ${error.message}`.trim());
} finally {
  await pool.end().catch(() => {});
}
process.exit(exitCode);

/** Tells running servers to reload the catalogue (Redis), or says how long they keep their copy. */
async function refreshCaches() {
  if (!process.env.REDIS_URL) {
    line('Redis not configured: running servers show the new catalogue within a minute (or restart them).');
    return;
  }
  const { createRedis } = await import('../lib/redis.js');
  const { VERSION_KEY } = await import('../lib/catalog.js');
  const redis = createRedis(process.env.REDIS_URL, { prefix: process.env.REDIS_PREFIX || 'idealpack:', log: { warn: () => {}, log: () => {} } });
  try {
    await redis.incr(VERSION_KEY);
    line('Redis: catalogue version increased; every server reloads within 10 seconds.');
  } catch (error) {
    line(`Redis unreachable (${error.code ?? error.message}): servers show the new catalogue within a minute.`);
  } finally {
    redis.disconnect();
  }
}
