// Loads the bundled catalogue (data/products.json, data/categories.json) into the backend's store:
// local JSON files in backend/.data during development (lib/store.js). Existing records with the
// same handle are merged, not replaced. TODO(postgres): seeds PostgreSQL once that store exists.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import 'dotenv/config';
import { DATA_DIR, createStore } from './lib/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const read = (file) => JSON.parse(fs.readFileSync(path.join(__dirname, 'data', file), 'utf8'));

async function seed() {
  const store = createStore({ isProduction: process.env.NODE_ENV === 'production' });
  const products = read('products.json');
  const categories = read('categories.json');

  console.log(`Seeding ${categories.length} categories and ${products.length} products into ${DATA_DIR}...`);
  await store.batchSet('categories', categories.map((category) => ({ ...category, id: category.handle })));
  await store.batchSet('products', products.map((product) => ({ ...product, id: product.handle })));
  console.log('Seed completed.');
}

seed().catch((err) => {
  console.error('Error during seed:', err.message);
  process.exit(1);
});
