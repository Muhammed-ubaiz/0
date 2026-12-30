// One Prisma client for the whole server, created on first use. The connection string comes from
// DATABASE_URL in backend/.env and is never printed.
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.ts';

let client = null;

/** The shared Prisma client, or null when DATABASE_URL is not set. */
export function getPrisma() {
  if (!process.env.DATABASE_URL) return null;
  client ??= new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
  return client;
}

export async function disconnectPrisma() {
  await client?.$disconnect();
  client = null;
}
