// Prisma configuration (prisma generate / prisma migrate deploy, run with --config prisma7.config.ts).
import "dotenv/config";
import { defineConfig } from "prisma/config";

// `prisma generate` (npm run build on the host) doesn't connect to the database, so it must work
// before DATABASE_URL is available to the build. `prisma migrate deploy` does need it and stops
// with a clear error when it is empty. (Read through globalThis: no Node type definitions here.)
const databaseUrl = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.DATABASE_URL ?? "";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: databaseUrl,
  },
});
