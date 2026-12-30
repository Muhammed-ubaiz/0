// Checks the PostgreSQL connection used by Prisma. Read-only: it creates, changes and deletes
// nothing. Run from backend/: npm run db:check
// The connection string comes from DATABASE_URL in backend/.env (never printed here).
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.ts';

if (!process.env.DATABASE_URL || process.env.DATABASE_URL.includes('USER:PASSWORD')) {
  console.error('DATABASE_URL in backend/.env still has the placeholder USER:PASSWORD. Put your PostgreSQL user and password there first.');
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
try {
  const [info] = await prisma.$queryRaw`SELECT current_database() AS database, current_user AS "user", current_schema() AS schema, version() AS version`;
  const [{ count }] = await prisma.$queryRaw`SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema = current_schema()`;
  console.log('Connected to PostgreSQL');
  console.log(`  database: ${info.database}`);
  console.log(`  user:     ${info.user}`);
  console.log(`  schema:   ${info.schema} (${count} tables)`);
  console.log(`  server:   ${info.version.split(',')[0]}`);
} catch (error) {
  console.error(`Could not connect: ${error.message}`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
