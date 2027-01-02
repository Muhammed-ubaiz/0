// Loaded before every test file (package.json "test"). Tests use the file store unless the run
// asks for PostgreSQL (npm run test:pg), so a STORE_DRIVER=postgres in backend/.env can never
// point a normal test run at the development database. dotenv never overrides a value set here.
process.env.STORE_DRIVER ??= 'file';
// Tests never use the REDIS_URL in backend/.env; tests/redis.test.mjs uses REDIS_TEST_URL when it is set.
process.env.REDIS_URL = '';
// The website allowed to call the API (server.js CORS); production sets its own.
process.env.FRONTEND_URL = 'https://shop.idealpack.example';
process.env.CORS_ORIGINS = '';
// Card payments stay off unless a test turns them on with its own fake key (tests/stripe.test.mjs).
process.env.STRIPE_SECRET_KEY = '';
process.env.STRIPE_WEBHOOK_SECRET = '';
process.env.STRIPE_API_BASE = '';
if (process.env.STORE_DRIVER === 'postgres' && !/\/[^/?]+_test(\?|$)/.test(process.env.DATABASE_URL ?? '')) {
  throw new Error('PostgreSQL test runs need DATABASE_URL to point at a database ending in _test (use npm run test:pg).');
}
