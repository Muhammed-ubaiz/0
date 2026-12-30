// PostgreSQL connection pool. The connection string comes from DATABASE_URL in backend/.env
// and is never printed. Creating the pool opens no connection: connectDatabase() checks it.
import 'dotenv/config';
import pg from 'pg';

const { Pool } = pg;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Let the process exit when nothing is using the database (scripts, tests).
  allowExitOnIdle: true,
});

// A dropped idle connection must not crash the server.
pool.on('error', (error) => {
  console.error(`[PostgreSQL] Idle connection error: ${error.message}`);
});

// Opens one connection, runs a trivial query and gives it back. Logs the result; never throws.
export async function connectDatabase() {
  if (!process.env.DATABASE_URL) {
    console.error('[PostgreSQL] Connection failed: DATABASE_URL is not set in backend/.env');
    return false;
  }
  let client;
  try {
    client = await pool.connect();
    await client.query('SELECT 1');
    console.log('PostgreSQL Connected Successfully!');
    return true;
  } catch (error) {
    // A refused connection is an AggregateError with an empty message: show its code instead.
    const reason = error.message || error.code || error.errors?.[0]?.message || String(error);
    console.error(`[PostgreSQL] Connection failed: ${reason}`);
    return false;
  } finally {
    client?.release();
  }
}
