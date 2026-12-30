// PostgreSQL driver for the store interface (lib/store.js): all, count, find, get, set, update,
// create, remove, batchSet, transaction. Same behaviour as the file driver, so every route works
// unchanged; documents are spread over typed columns and child tables (lib/store/mappings.js).
//
// Guarantees:
// - A saved document reads back exactly (values that don't fit a column stay in its JSON column).
// - Writes that belong together (a document and its child rows; everything inside transaction())
//   are applied in one database transaction, SERIALIZABLE and retried on a conflict, so stock and
//   counters can't be double-counted by concurrent requests.
// - Columns this store doesn't own (passwords, sign-in counters) are never read or written.
import { randomUUID } from 'node:crypto';
import { Conflict } from '../store.js';
import { COLLECTIONS, ENUMS } from './mappings.js';

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const INT_MAX = 2147483647;
const q = (name) => `"${String(name).replace(/"/g, '""')}"`;
const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
const clone = (value) => (value == null ? value : structuredClone(value));

// ---- Values: does a value fit its column, and how it goes in and comes out --------------------

const decimalFits = (limit) => (v) => typeof v === 'number' && Number.isFinite(v) && !Object.is(v, -0) && Math.abs(v) < limit && Math.round(v * 100) / 100 === v;
const TYPES = {
  text: { fits: (v) => typeof v === 'string' && !v.includes('\u0000'), cast: 'text', out: (v) => v },
  int: { fits: (v) => Number.isInteger(v) && Math.abs(v) <= INT_MAX && !Object.is(v, -0), cast: 'int', out: (v) => v },
  bool: { fits: (v) => typeof v === 'boolean', cast: 'boolean', out: (v) => v },
  decimal: { fits: decimalFits(1e8), cast: 'numeric', out: (v) => Number(v) },
  decimal5: { fits: decimalFits(1e3), cast: 'numeric', out: (v) => Number(v) },
  timestamp: { fits: (v) => typeof v === 'string' && ISO.test(v) && new Date(v).toISOString() === v, cast: 'timestamptz', out: (v) => (v instanceof Date ? v.toISOString() : new Date(v).toISOString()) },
  json: { fits: (v) => v !== undefined && v !== null && !JSON.stringify(v).includes('\\u0000'), cast: 'jsonb', in: (v) => JSON.stringify(v), out: (v) => v },
};
function typeOf(type) {
  if (TYPES[type]) return TYPES[type];
  const [, name] = type.split(':');
  const values = ENUMS[name];
  if (!values) throw new Error(`Unknown column type ${type}`);
  return { fits: (v) => typeof v === 'string' && values.includes(v), cast: q(name), out: (v) => v };
}

function getPath(doc, path) {
  let value = doc;
  for (const part of path) {
    if (!isPlainObject(value) || !Object.hasOwn(value, part)) return undefined;
    value = value[part];
  }
  return value;
}
function deletePath(doc, path) {
  let parent = doc;
  for (const part of path.slice(0, -1)) parent = parent[part];
  delete parent[path.at(-1)];
}
function setPath(doc, path, value) {
  let parent = doc;
  for (const part of path.slice(0, -1)) {
    if (!isPlainObject(parent[part])) parent[part] = {};
    parent = parent[part];
  }
  parent[path.at(-1)] = value;
}

/** Collection settings with the column types resolved. */
function compile(spec) {
  const field = ([path, column, type, options = {}]) => ({ path: path.split('.'), column, type: typeOf(type), ...options });
  return {
    ...spec,
    extra: spec.extra ?? 'extra',
    fields: spec.fields.map(field),
    derived: (spec.derived ?? []).map(([column, type, fn]) => ({ column, type: typeOf(type), fn })),
    children: (spec.children ?? []).map((child) => ({ ...child, extra: child.extra ?? 'extra', fields: child.fields.map(field) })),
  };
}

/**
 * Splits a document into column values and the rest. Returns { values: [{column, value, cast}],
 * rest }: values that fit go to their columns; null, missing or unfitting values stay in `rest`.
 */
function split(fields, doc) {
  const rest = clone(doc);
  const values = [];
  for (const f of fields) {
    const value = getPath(rest, f.path);
    const fits = value !== undefined && value !== null && f.type.fits(value);
    if (fits) deletePath(rest, f.path);
    // keep / insertOnly columns are only written with a real value; others are cleared too.
    if (fits) values.push({ f, value: f.type.in ? f.type.in(value) : value });
    else if (!f.keep && !f.insertOnly) values.push({ f, value: null });
  }
  return { values, rest };
}

/** Builds the document back from a row: the JSON column first, then every filled column on top. */
function join(fields, row, extraColumn) {
  const doc = isPlainObject(row[extraColumn]) ? clone(row[extraColumn]) : {};
  for (const f of fields) {
    const value = row[f.column];
    if (value !== null && value !== undefined) setPath(doc, f.path, f.type.out(value));
  }
  return doc;
}

// ---- The driver -------------------------------------------------------------------------------

const RETRY_CODES = new Set(['40001', '40P01']); // serialization failure, deadlock
const MAX_ATTEMPTS = 10;

export function postgresDriver({ pool, collections = COLLECTIONS, log = console }) {
  const specs = new Map(Object.entries(collections).map(([name, spec]) => [name, compile(spec)]));
  const specOf = (col) => {
    const spec = specs.get(col);
    if (!spec) throw new Error(`The PostgreSQL store has no table for the "${col}" collection.`);
    return spec;
  };

  /** Runs fn(client) in one SERIALIZABLE transaction, retrying when PostgreSQL reports a conflict. */
  async function inTransaction(fn) {
    for (let attempt = 1; ; attempt += 1) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
        const result = await fn(client);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        if (RETRY_CODES.has(err.code) && attempt < MAX_ATTEMPTS) {
          await new Promise((resolve) => setTimeout(resolve, 5 + Math.random() * 20 * attempt));
          continue;
        }
        throw err;
      } finally {
        client.release();
      }
    }
  }

  async function attachChildren(db, spec, docs, keys) {
    if (!docs.length) return;
    for (const child of spec.children) {
      const { rows } = await db.query(`SELECT * FROM ${q(child.table)} WHERE ${q(child.fk)} = ANY($1::text[]) ORDER BY ${q(child.fk)}, ${child.one ? q('id') : q('position')}`, [keys]);
      const byParent = new Map();
      for (const row of rows) {
        const list = byParent.get(row[child.fk]) ?? [];
        list.push(join(child.fields, row, child.extra));
        byParent.set(row[child.fk], list);
      }
      docs.forEach((doc, i) => {
        const found = byParent.get(keys[i]);
        if (found) doc[child.field] = child.one ? found[0] : found;
      });
    }
  }

  async function readRows(db, spec, rows) {
    const docs = rows.map((row) => join(spec.fields, row, spec.extra));
    const keys = rows.map((row) => row[spec.key]);
    await attachChildren(db, spec, docs, keys);
    return docs.map((doc, i) => ({ id: String(keys[i]), ...doc }));
  }

  async function getDoc(db, col, id) {
    const spec = specOf(col);
    const { rows } = await db.query(`SELECT * FROM ${q(spec.table)} WHERE ${q(spec.key)} = $1`, [String(id)]);
    if (!rows.length) return null;
    return (await readRows(db, spec, rows))[0];
  }

  /** Writes a whole document (insert, or replace when `mode` is 'upsert'). */
  async function writeDoc(db, col, id, input, { mode }) {
    const spec = specOf(col);
    const { id: ignored, ...doc } = input ?? {}; // eslint-disable-line no-unused-vars
    const body = clone(doc);
    // Child rows come out of the document first.
    const childRows = [];
    for (const child of spec.children) {
      const value = body[child.field];
      const usable = child.one ? isPlainObject(value) : Array.isArray(value) && value.length > 0 && value.every(isPlainObject);
      if (usable) {
        childRows.push({ child, items: child.one ? [value] : value });
        delete body[child.field];
      } else {
        childRows.push({ child, items: [] });
      }
    }
    const { values, rest } = split(spec.fields, body);
    const columns = [{ column: spec.key, value: String(id), cast: 'text' }];
    for (const { f, value } of values) columns.push({ column: f.column, value, cast: f.type.cast, insertOnly: f.insertOnly });
    for (const d of spec.derived) {
      const value = d.fn(doc);
      columns.push({ column: d.column, value: value != null && d.type.fits(value) ? value : null, cast: d.type.cast });
    }
    columns.push({ column: spec.extra, value: JSON.stringify(rest), cast: 'jsonb' });

    const names = columns.map((c) => q(c.column)).join(', ');
    const params = columns.map((c, i) => `$${i + 1}::${c.cast}`).join(', ');
    let sql = `INSERT INTO ${q(spec.table)} (${names}) VALUES (${params})`;
    if (mode === 'upsert') {
      const updates = columns.filter((c) => c.column !== spec.key && !c.insertOnly).map((c) => `${q(c.column)} = EXCLUDED.${q(c.column)}`);
      sql += ` ON CONFLICT (${q(spec.key)}) DO UPDATE SET ${updates.join(', ')}`;
    }
    try {
      await db.query(sql, columns.map((c) => c.value));
    } catch (err) {
      if (err.code === '23505' && mode === 'insert' && String(err.constraint).endsWith('_pkey')) throw new Conflict();
      throw err;
    }

    for (const { child, items } of childRows) {
      await db.query(`DELETE FROM ${q(child.table)} WHERE ${q(child.fk)} = $1`, [String(id)]);
      for (const [position, item] of items.entries()) {
        const split2 = split(child.fields, item);
        const cols = [
          { column: 'id', value: randomUUID(), cast: 'text' },
          { column: child.fk, value: String(id), cast: 'text' },
          ...(child.one ? [] : [{ column: 'position', value: position, cast: 'int' }]),
          ...split2.values.map(({ f, value }) => ({ column: f.column, value, cast: f.type.cast })),
          { column: child.extra, value: JSON.stringify(split2.rest), cast: 'jsonb' },
        ];
        await db.query(`INSERT INTO ${q(child.table)} (${cols.map((c) => q(c.column)).join(', ')}) VALUES (${cols.map((c, i) => `$${i + 1}::${c.cast}`).join(', ')})`, cols.map((c) => c.value));
      }
    }
    // A missing or empty list is remembered in the JSON column (rest), so it reads back as it was.
  }

  async function mergeDoc(db, col, id, patch) {
    const existing = await getDoc(db, col, id);
    const { id: ignored, ...current } = existing ?? {}; // eslint-disable-line no-unused-vars
    const { id: ignored2, ...changes } = patch ?? {}; // eslint-disable-line no-unused-vars
    await writeDoc(db, col, id, { ...current, ...clone(changes) }, { mode: 'upsert' });
  }

  async function removeDoc(db, col, id) {
    const spec = specOf(col);
    await db.query(`DELETE FROM ${q(spec.table)} WHERE ${q(spec.key)} = $1`, [String(id)]);
  }

  return {
    name: 'postgres',
    pool,

    async all(col, { orderBy, limit } = {}) {
      const spec = specOf(col);
      const { rows } = await pool.query(`SELECT * FROM ${q(spec.table)} ORDER BY ${q('seq')}`);
      let list = await readRows(pool, spec, rows);
      // Same order as the file store: newest first by the field, as text; ties keep save order.
      if (orderBy) list = list.map((doc, i) => [doc, i]).sort(([a, i], [b, j]) => String(b[orderBy] ?? '').localeCompare(String(a[orderBy] ?? '')) || i - j).map(([doc]) => doc);
      return limit ? list.slice(0, limit) : list;
    },

    async count(col) {
      const spec = specOf(col);
      const { rows } = await pool.query(`SELECT count(*)::int AS n FROM ${q(spec.table)}`);
      return rows[0].n;
    },

    async find(col, field, value) {
      const spec = specOf(col);
      const mapped = spec.fields.find((f) => f.path.length === 1 && f.path[0] === field);
      let rows;
      if (mapped && value !== null && value !== undefined && mapped.type.fits(value)) {
        ({ rows } = await pool.query(`SELECT * FROM ${q(spec.table)} WHERE ${q(mapped.column)} = $1::${mapped.type.cast} ORDER BY ${q('seq')}`, [mapped.type.in ? mapped.type.in(value) : value]));
      } else if (value === undefined) {
        return [];
      } else {
        // Null, or a value that doesn't fit the column, is kept in the JSON column.
        ({ rows } = await pool.query(`SELECT * FROM ${q(spec.table)} WHERE ${q(spec.extra)} -> $1 = $2::jsonb ORDER BY ${q('seq')}`, [field, JSON.stringify(value)]));
      }
      // The match must be exact, as in the file store (=== on the stored value).
      return (await readRows(pool, spec, rows)).filter((doc) => doc[field] === value);
    },

    get: (col, id) => getDoc(pool, col, id),
    set: (col, id, doc) => inTransaction((db) => writeDoc(db, col, id, doc, { mode: 'upsert' })),
    update: (col, id, patch) => inTransaction((db) => mergeDoc(db, col, id, patch)),
    create: (col, id, doc) => inTransaction((db) => writeDoc(db, col, id, doc, { mode: 'insert' })),
    remove: (col, id) => inTransaction((db) => removeDoc(db, col, id)),
    batchSet: (col, docs) =>
      inTransaction(async (db) => {
        for (const doc of docs) await mergeDoc(db, col, doc.id, doc);
      }),

    // Like the file store: reads happen as fn runs; writes are collected and applied together at the
    // end, inside the same database transaction. A conflict anywhere undoes all of it.
    transaction: (fn) =>
      inTransaction(async (db) => {
        const staged = [];
        const result = await fn({
          get: (col, id) => getDoc(db, col, id),
          set: (col, id, doc) => void staged.push(() => writeDoc(db, col, id, clone(doc), { mode: 'upsert' })),
          update: (col, id, patch) => void staged.push(() => mergeDoc(db, col, id, clone(patch))),
          create: (col, id, doc) => void staged.push(() => writeDoc(db, col, id, clone(doc), { mode: 'insert' })),
          remove: (col, id) => void staged.push(() => removeDoc(db, col, id)),
        });
        for (const write of staged) await write();
        return result;
      }),

    async close() {
      await pool.end().catch((err) => log.warn?.(`[Store] Closing the database pool: ${err.message}`));
    },
  };
}
