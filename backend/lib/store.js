// The backend's data layer. Every route goes through this interface (all, count, find, get, set,
// update, create, remove, batchSet, transaction), so the rest of the code never cares where data lives.
//   postgres: PostgreSQL through lib/store/postgres.js (DATABASE_URL); required in production
//   file:     local development and tests; JSON files in backend/.data
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { pool } from '../db.js';
import { importDirectory, resetTestDatabase } from './store/importer.js';
import { postgresDriver } from './store/postgres.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.LOCAL_DATA_DIR || path.join(__dirname, '..', '.data');

export class Conflict extends Error {
  constructor(message = 'Already exists') {
    super(message);
    this.code = 'ALREADY_EXISTS';
  }
}

export const newId = (prefix = '') => `${prefix}${Date.now().toString(36)}${randomBytes(4).toString('hex')}`.toUpperCase();

// ---- Local JSON files (development) ----------------------------------------------

function fileDriver(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const cache = new Map();
  const file = (col) => path.join(dir, `${col}.json`);
  const load = (col) => {
    if (!cache.has(col)) {
      const full = file(col);
      cache.set(col, fs.existsSync(full) ? JSON.parse(fs.readFileSync(full, 'utf8')) : {});
    }
    return cache.get(col);
  };
  const flush = (col) => {
    const tmp = `${file(col)}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(load(col), null, 1));
    fs.renameSync(tmp, file(col));
  };
  const clone = (value) => (value == null ? null : structuredClone(value));
  const strip = ({ id, ...rest }) => rest; // eslint-disable-line no-unused-vars

  // Transactions run one at a time, so a read-then-write can't interleave with another.
  let lock = Promise.resolve();
  const exclusive = (fn) => {
    const run = lock.then(fn, fn);
    lock = run.catch(() => {});
    return run;
  };

  const ops = {
    get: async (col, id) => {
      const doc = load(col)[id];
      return doc ? { id: String(id), ...clone(doc) } : null;
    },
    set: async (col, id, doc) => {
      load(col)[id] = clone(strip(doc));
      flush(col);
    },
    update: async (col, id, patch) => {
      load(col)[id] = { ...(load(col)[id] ?? {}), ...clone(strip(patch)) };
      flush(col);
    },
    create: async (col, id, doc) => {
      if (load(col)[id]) throw new Conflict();
      load(col)[id] = clone(strip(doc));
      flush(col);
    },
    remove: async (col, id) => {
      delete load(col)[id];
      flush(col);
    },
  };

  return {
    name: 'file',
    async all(col, { orderBy, limit } = {}) {
      let list = Object.entries(load(col)).map(([id, doc]) => ({ id, ...clone(doc) }));
      if (orderBy) list.sort((a, b) => String(b[orderBy] ?? '').localeCompare(String(a[orderBy] ?? '')));
      return limit ? list.slice(0, limit) : list;
    },
    count: async (col) => Object.keys(load(col)).length,
    find: async (col, field, value) => Object.entries(load(col)).filter(([, doc]) => doc[field] === value).map(([id, doc]) => ({ id, ...clone(doc) })),
    get: (col, id) => exclusive(() => ops.get(col, id)),
    set: (col, id, doc) => exclusive(() => ops.set(col, id, doc)),
    update: (col, id, patch) => exclusive(() => ops.update(col, id, patch)),
    create: (col, id, doc) => exclusive(() => ops.create(col, id, doc)),
    remove: (col, id) => exclusive(() => ops.remove(col, id)),
    batchSet: (col, docs) =>
      exclusive(() => {
        const map = load(col);
        docs.forEach((doc) => (map[doc.id] = { ...(map[doc.id] ?? {}), ...clone(strip(doc)) }));
        flush(col);
      }),
    // Writes are staged and applied together at the end, so a failed check leaves nothing half-done.
    transaction: (fn) =>
      exclusive(async () => {
        const staged = [];
        const result = await fn({
          get: ops.get,
          set: (col, id, doc) => staged.push(() => ops.set(col, id, doc)),
          update: (col, id, patch) => staged.push(() => ops.update(col, id, patch)),
          create: (col, id, doc) => {
            if (load(col)[id]) throw new Conflict();
            staged.push(() => ops.create(col, id, doc));
          },
          remove: (col, id) => staged.push(() => ops.remove(col, id)),
        });
        for (const write of staged) await write();
        return result;
      }),
  };
}

/**
 * Picks the driver from STORE_DRIVER: 'postgres' or 'file'. Production always uses PostgreSQL;
 * development defaults to the file store unless STORE_DRIVER=postgres.
 */
export function createStore({ isProduction, env = process.env } = {}) {
  const choice = env.STORE_DRIVER || (isProduction ? 'postgres' : 'file');
  if (choice === 'file') {
    if (isProduction) throw new Error('The local file store is for development only: set STORE_DRIVER=postgres and DATABASE_URL in production.');
    return fileDriver(DATA_DIR);
  }
  if (choice !== 'postgres') throw new Error(`Unknown STORE_DRIVER "${choice}". Use "postgres" or "file".`);
  if (!env.DATABASE_URL) throw new Error('STORE_DRIVER=postgres needs DATABASE_URL in backend/.env.');
  const driver = postgresDriver({ pool });
  // Tests only: empty a *_test database and load the JSON fixtures from LOCAL_DATA_DIR first.
  if (env.STORE_TEST_FIXTURES === '1' && !isProduction) {
    return afterSetup(driver, (async () => {
      await resetTestDatabase(pool);
      await importDirectory(driver, DATA_DIR);
    })());
  }
  return driver;
}

/** The same driver, with every call waiting until `ready` has finished. */
function afterSetup(driver, ready) {
  ready.catch(() => {});
  const wrapped = { ...driver, ready };
  for (const [key, value] of Object.entries(driver)) {
    if (typeof value === 'function') wrapped[key] = async (...args) => {
      await ready;
      return value(...args);
    };
  }
  return wrapped;
}
