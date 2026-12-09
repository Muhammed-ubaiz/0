// The backend's data layer. Two drivers with the same interface:
//   firestore: production (and any environment with Firebase credentials)
//   file:      local development without credentials; JSON files in backend/.data
// Every route goes through this module, so the rest of the code never cares which is used.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.LOCAL_DATA_DIR || path.join(__dirname, '..', '.data');

export class Conflict extends Error {
  constructor(message = 'Already exists') {
    super(message);
    this.code = 'ALREADY_EXISTS';
  }
}

export const newId = (prefix = '') => `${prefix}${Date.now().toString(36)}${randomBytes(4).toString('hex')}`.toUpperCase();

// ---- Firestore -------------------------------------------------------------------

function firestoreDriver(db) {
  const ref = (col, id) => db.collection(col).doc(String(id));
  const data = (snap) => (snap.exists ? { id: snap.id, ...snap.data() } : null);
  const strip = ({ id, ...rest }) => rest; // eslint-disable-line no-unused-vars

  const txApi = (t) => ({
    get: async (col, id) => data(await t.get(ref(col, id))),
    set: (col, id, doc) => t.set(ref(col, id), strip(doc)),
    update: (col, id, patch) => t.set(ref(col, id), strip(patch), { merge: true }),
    create: (col, id, doc) => t.create(ref(col, id), strip(doc)),
    remove: (col, id) => t.delete(ref(col, id)),
  });

  return {
    name: 'firestore',
    async all(col, { orderBy, limit } = {}) {
      let query = db.collection(col);
      if (orderBy) query = query.orderBy(orderBy, 'desc');
      if (limit) query = query.limit(limit);
      return (await query.get()).docs.map((snap) => ({ id: snap.id, ...snap.data() }));
    },
    async count(col) {
      return (await db.collection(col).count().get()).data().count;
    },
    // Documents whose field equals a value (one equality filter: no composite index needed).
    async find(col, field, value) {
      return (await db.collection(col).where(field, '==', value).get()).docs.map((snap) => ({ id: snap.id, ...snap.data() }));
    },
    get: async (col, id) => data(await ref(col, id).get()),
    set: async (col, id, doc) => void (await ref(col, id).set(strip(doc))),
    update: async (col, id, patch) => void (await ref(col, id).set(strip(patch), { merge: true })),
    async create(col, id, doc) {
      try {
        await ref(col, id).create(strip(doc));
      } catch (err) {
        if (err.code === 6) throw new Conflict(); // gRPC ALREADY_EXISTS
        throw err;
      }
    },
    remove: async (col, id) => void (await ref(col, id).delete()),
    async batchSet(col, docs) {
      for (let i = 0; i < docs.length; i += 400) {
        const batch = db.batch();
        docs.slice(i, i + 400).forEach((doc) => batch.set(ref(col, doc.id), strip(doc), { merge: true }));
        await batch.commit();
      }
    },
    /** Firestore transaction: all reads must come before writes. */
    async transaction(fn) {
      try {
        return await db.runTransaction((t) => fn(txApi(t)));
      } catch (err) {
        if (err.code === 6) throw new Conflict();
        throw err;
      }
    },
  };
}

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

/** Picks the driver: Firestore when credentials (or the emulator) are configured, otherwise local files in development. */
export function createStore({ db, hasCredentials, isProduction }) {
  const choice = process.env.STORE_DRIVER || (hasCredentials || isProduction ? 'firestore' : 'file');
  if (choice === 'firestore') {
    if (!db) throw new Error('Firestore is not configured. Set FIREBASE_SERVICE_ACCOUNT_KEY or GOOGLE_APPLICATION_CREDENTIALS.');
    return firestoreDriver(db);
  }
  if (isProduction) throw new Error('The local file store is for development only.');
  return fileDriver(DATA_DIR);
}
