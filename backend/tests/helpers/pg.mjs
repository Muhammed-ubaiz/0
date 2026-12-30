// A migrated, empty PostgreSQL test database for one test file, on the server from backend/.env.
// Only databases whose names end in _test are ever created or emptied here.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Returns { url } for a ready database, or { skip: reason } when PostgreSQL isn't reachable. */
export async function testDatabase(name) {
  if (!name.endsWith('_test')) throw new Error('Test database names must end in _test.');
  const envFile = path.join(backend, '.env');
  const devUrl = process.env.DATABASE_URL || (fs.existsSync(envFile) ? dotenv.parse(fs.readFileSync(envFile)).DATABASE_URL : null);
  if (!devUrl) return { skip: 'DATABASE_URL is not set' };
  const url = new URL(devUrl);
  url.pathname = `/${name}`;
  const admin = new URL(devUrl);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString(), connectionTimeoutMillis: 3000 });
  try {
    await client.connect();
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (!exists.rowCount) await client.query(`CREATE DATABASE "${name}"`);
  } catch (err) {
    return { skip: `PostgreSQL unavailable (${err.code || 'error'})` };
  } finally {
    await client.end().catch(() => {});
  }
  execFileSync(process.execPath, [path.join(backend, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy', '--config', 'prisma7.config.ts'], { cwd: backend, env: { ...process.env, DATABASE_URL: url.toString() }, stdio: 'pipe' });
  // Empty every table except Prisma's migration record.
  const db = new pg.Client({ connectionString: url.toString() });
  await db.connect();
  const { rows } = await db.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'");
  if (rows.length) await db.query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(', ')} CASCADE`);
  await db.end();
  return { url: url.toString() };
}
