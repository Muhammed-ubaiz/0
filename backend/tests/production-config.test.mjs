// Production start-up: CORS comes from FRONTEND_URL / CORS_ORIGINS only (never localhost), and
// missing settings are reported without printing any values. Runs server.js in a child process.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const backend = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Starts server.js with `env` on a free port, makes the requests, stops it. */
async function withServer(env, run) {
  const port = 5600 + Math.floor(Math.random() * 300);
  const child = spawn(process.execPath, ['server.js'], {
    cwd: backend,
    // STORE_DRIVER file is refused in production; with no DATABASE_URL the store is simply off.
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, NODE_ENV: 'production', PORT: String(port), DATABASE_URL: '', JWT_ACCESS_SECRET: '', REDIS_URL: '', FRONTEND_URL: '', CORS_ORIGINS: '', DOTENV_CONFIG_PATH: path.join(backend, 'tests', 'no-such.env'), ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  try {
    for (let i = 0; i < 200 && !output.includes('Server running'); i += 1) await new Promise((r) => setTimeout(r, 100));
    assert.match(output, /Server running/, output);
    const origin = async (value) => (await fetch(`http://127.0.0.1:${port}/api/health`, { headers: { Origin: value } })).headers.get('access-control-allow-origin');
    return await run({ origin, output: () => output });
  } finally {
    child.kill();
  }
}

test('production allows only FRONTEND_URL and CORS_ORIGINS, never localhost', async () => {
  await withServer({ FRONTEND_URL: 'https://www.idealpack.example/', CORS_ORIGINS: 'https://idealpack.example, not a url' }, async ({ origin, output }) => {
    assert.equal(await origin('https://www.idealpack.example'), 'https://www.idealpack.example', 'trailing slash in FRONTEND_URL is fine');
    assert.equal(await origin('https://idealpack.example'), 'https://idealpack.example');
    assert.equal(await origin('http://localhost:3000'), null);
    assert.equal(await origin('https://idealpack-store.web.app'), null, 'the old Firebase address is no longer trusted by default');
    assert.doesNotMatch(output(), /FRONTEND_URL \(the website/);
  });
});

test('production start-up names missing settings without printing values', async () => {
  await withServer({ DATABASE_URL: '' }, async ({ origin, output }) => {
    assert.equal(await origin('http://localhost:3000'), null);
    assert.match(output(), /Missing for production: DATABASE_URL \(PostgreSQL\), JWT_ACCESS_SECRET \(sign-in\), FRONTEND_URL/);
    assert.match(output(), /TRUST_PROXY_HOPS is not set/);
  });
});
