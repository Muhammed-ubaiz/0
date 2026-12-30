// Copies store documents from JSON files ({ "<id>": { ...document } } per collection, the file
// store's format) into another store. Used to load test fixtures into a PostgreSQL test database;
// the starting point for the Firebase import (phase 6).
import fs from 'node:fs';
import path from 'node:path';
import { COLLECTIONS } from './mappings.js';

// Parents before the rows that point at them (orders → customers, invoices → orders).
export const IMPORT_ORDER = ['customers', 'admins', 'categories', 'products', 'wholesalePrices', 'orders', 'invoices', ...Object.keys(COLLECTIONS)].filter((name, i, all) => all.indexOf(name) === i);

/** Imports every <collection>.json found in `dir`. Returns { collection: count }. Never deletes. */
export async function importDirectory(store, dir) {
  const counts = {};
  for (const col of IMPORT_ORDER) {
    const file = path.join(dir, `${col}.json`);
    if (!fs.existsSync(file)) continue;
    const docs = Object.entries(JSON.parse(fs.readFileSync(file, 'utf8'))).map(([id, doc]) => ({ ...doc, id }));
    if (docs.length) await store.batchSet(col, docs);
    counts[col] = docs.length;
  }
  return counts;
}

/** Empties every store table of a TEST database (name ending in _test). Refuses anything else. */
export async function resetTestDatabase(pool) {
  const { rows } = await pool.query('SELECT current_database() AS name');
  if (!rows[0].name.endsWith('_test')) throw new Error(`Refusing to empty "${rows[0].name}": only databases ending in _test can be reset.`);
  const tables = [...new Set(Object.values(COLLECTIONS).flatMap((spec) => [spec.table, ...(spec.children ?? []).map((child) => child.table)]))];
  await pool.query(`TRUNCATE ${tables.map((t) => `"${t}"`).join(', ')}, "RefreshToken", "AccountToken" CASCADE`);
}
