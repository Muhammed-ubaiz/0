// Local development (0 trusted hops): a forged X-Forwarded-For header changes nothing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-security0-'));
Object.assign(process.env, { STORE_DRIVER: process.env.STORE_DRIVER || 'file', ALLOW_GUEST_ORDERS: '1', LOCAL_DATA_DIR: dir, TRUST_PROXY_HOPS: '0' });
delete process.env.EMAIL_PROVIDER;
let server;
let base;
before(async () => {
  const { app } = await import('../server.js');
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('every forged address counts as the same client (the socket)', async () => {
  const statuses = [];
  for (let i = 0; i < 6; i += 1) {
    const r = await fetch(`${base}/api/inquiries`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.0.0.${i}` }, body: JSON.stringify({ type: 'contact', name: 'Asker', email: `a${i}@example.com`, phone: `+97156${3000000 + i}`, message: 'Please call me back.' }) });
    statuses.push(r.status);
  }
  assert.deepEqual(statuses, [201, 201, 201, 201, 201, 429]);
});
