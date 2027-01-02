// Runs the API test suites against PostgreSQL instead of the file store: npm run test:pg
// (notifications.test.mjs is left out: it scopes collections with name prefixes, a file-store-only
// trick; its invoice and email flows are covered on PostgreSQL by tests/api-postgres.test.mjs.)
// Uses a throwaway database, idealpack_api_test (created, migrated and emptied here; each test file
// then loads its own fixtures into it). The development database is never touched.
import { spawnSync } from 'node:child_process';
import { testDatabase } from '../tests/helpers/pg.mjs';

const SUITES = process.argv.slice(2).length ? process.argv.slice(2) : ['tests/api.test.mjs', 'tests/admin.test.mjs', 'tests/coupons.test.mjs', 'tests/email-api.test.mjs', 'tests/email-failure.test.mjs', 'tests/payments.test.mjs', 'tests/security-api.test.mjs', 'tests/security-local.test.mjs', 'tests/stripe.test.mjs', 'tests/variants.test.mjs', 'tests/wholesale-prices.test.mjs'];
const database = await testDatabase('idealpack_api_test');
if (database.skip) {
  console.error(`Skipped: ${database.skip}`);
  process.exit(1);
}
const result = spawnSync(process.execPath, ['--import', './tests/helpers/env.mjs', '--test', '--test-concurrency=1', ...SUITES], {
  stdio: 'inherit',
  env: { ...process.env, STORE_DRIVER: 'postgres', STORE_TEST_FIXTURES: '1', DATABASE_URL: database.url },
});
process.exit(result.status ?? 1);
