// Sign-in with Argon2id passwords and JWT, through the real server and a real PostgreSQL database.
// Uses its own database, idealpack_test, on the server from backend/.env (created and migrated here,
// emptied before the run), so the development database idealpack_db is never touched.
// Skipped when PostgreSQL can't be reached.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, test } from 'node:test';
import dotenv from 'dotenv';
import pg from 'pg';

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const devUrl = process.env.DATABASE_URL || dotenv.parse(fs.existsSync(path.join(backend, '.env')) ? fs.readFileSync(path.join(backend, '.env')) : '').DATABASE_URL;
const testUrl = (() => {
  if (!devUrl) return null;
  const url = new URL(devUrl);
  url.pathname = '/idealpack_test';
  return url.toString();
})();

async function prepareDatabase() {
  if (!testUrl) return 'DATABASE_URL is not set';
  const admin = new URL(testUrl);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString(), connectionTimeoutMillis: 3000 });
  try {
    await client.connect();
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', ['idealpack_test']);
    if (!exists.rowCount) await client.query('CREATE DATABASE idealpack_test');
  } catch (err) {
    return `PostgreSQL unavailable (${err.code || err.message})`;
  } finally {
    await client.end().catch(() => {});
  }
  execFileSync(process.execPath, [path.join(backend, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy', '--config', 'prisma7.config.ts'], { cwd: backend, env: { ...process.env, DATABASE_URL: testUrl }, stdio: 'pipe' });
  const db = new pg.Client({ connectionString: testUrl });
  await db.connect();
  await db.query('TRUNCATE "RefreshToken", "AccountToken", "WholesaleAccount", "Customer", "StaffMember" CASCADE');
  await db.end();
  return null;
}

const skip = await prepareDatabase().catch((err) => `setup failed: ${err.message}`);
if (skip) console.log(`[auth tests] skipped: ${String(skip).replace(/postgres(ql)?:\/\/\S+/g, "[hidden]")}`);
const SECRET = 'test-secret-for-signing-access-tokens-only-0123456789';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idealpack-auth-'));
if (!skip) Object.assign(process.env, { DATABASE_URL: testUrl, JWT_ACCESS_SECRET: SECRET, STORE_DRIVER: 'file', LOCAL_DATA_DIR: dir, TRUST_PROXY_HOPS: '1', CORS_ORIGINS: 'http://localhost:3000', ADMIN_EMAILS: 'owner.listed@example.com' });

let server;
let base;
let prisma;
let accounts;
let jwt;
let disconnect;
let ip = 0;
// A different client address per call, so the per-address limits don't interfere (except where tested).
const nextIp = () => `198.51.100.${(ip += 1) % 250}`;

const call = async (method, p, { body, token, cookie, headers = {}, xff = nextIp() } = {}) => {
  const res = await fetch(base + p, {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': xff, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(cookie ? { cookie } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json, text, headers: res.headers, cookies: res.headers.getSetCookie() };
};
const post = (p, body, extra) => call('POST', p, { body, ...extra });
const sessionCookie = (res, name = 'idealpack_session') => res.cookies.find((c) => c.startsWith(`${name}=`))?.split(';')[0];
const REFRESH = { 'x-auth-refresh': '1' };
const STRONG = 'Correct-Horse-Battery-9';
let n = 0;
const email = (label) => `${label}${(n += 1)}@example.com`;

async function signUp(overrides = {}) {
  const body = { accountType: 'customer', email: email('buyer'), password: STRONG, name: 'Test Buyer', phone: '+971 50 123 4567', ...overrides };
  const res = await post('/api/auth/register', body);
  assert.equal(res.status, 201, res.text);
  return body;
}
async function signIn(person, path = '/api/auth/login') {
  const res = await post(path, { email: person.email, password: person.password, accountType: person.accountType });
  assert.equal(res.status, 200, res.text);
  return { token: res.json.accessToken, cookie: sessionCookie(res, path.includes('staff') ? 'idealpack_staff_session' : 'idealpack_session'), res };
}

describe('sign-in with Argon2id and JWT', { skip: skip || false }, () => {
  before(async () => {
    ({ default: jwt } = await import('jsonwebtoken'));
    const { getPrisma, disconnectPrisma } = await import('../lib/prisma.js');
    const { createAccounts } = await import('../lib/accounts/service.js');
    prisma = getPrisma();
    disconnect = disconnectPrisma;
    accounts = createAccounts({ prisma });
    const { app } = await import('../server.js');
    await new Promise((resolve) => { server = app.listen(0, resolve); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(async () => {
    server?.close();
    await disconnect?.();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('passwords are stored only as Argon2id hashes with the OWASP parameters', async () => {
    const { hashPassword, verifyPassword, passwordProblem } = await import('../lib/accounts/password.js');
    const hash = await hashPassword(STRONG);
    assert.match(hash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    assert.equal(await verifyPassword(hash, STRONG), true);
    assert.equal(await verifyPassword(hash, 'Correct-Horse-Battery-8'), false);
    assert.equal(await verifyPassword('not a hash', STRONG), false);
    assert.notEqual(await hashPassword(STRONG), hash, 'each hash has its own salt');
    assert.ok(passwordProblem('short1'));
    assert.ok(passwordProblem('password123'));
    assert.ok(passwordProblem('aaaaaaaaaa'));
    assert.ok(passwordProblem('someone@example.com', { email: 'someone@example.com' }));
    assert.ok(passwordProblem('x'.repeat(129)));
    assert.equal(passwordProblem(STRONG), null);

    const person = await signUp();
    const row = await prisma.customer.findUnique({ where: { email: person.email } });
    assert.match(row.passwordHash, /^\$argon2id\$/);
    assert.ok(!row.passwordHash.includes(STRONG));
  });

  test('sign-up: retail and wholesale only, checked input, one account per email, no session', async () => {
    const res = await post('/api/auth/register', { accountType: 'customer', email: '  New.Person@Example.COM ', password: STRONG, name: 'New Person' });
    assert.equal(res.status, 201, res.text);
    assert.equal(res.json.account.email, 'new.person@example.com');
    assert.equal(res.json.account.accountType, 'customer');
    assert.ok(!/password|argon2|hash/i.test(res.text), 'no password or hash in the answer');
    assert.equal(res.json.accessToken, undefined, 'sign-up does not sign in');
    assert.equal(res.cookies.length, 0);

    const again = await post('/api/auth/register', { accountType: 'customer', email: 'NEW.person@example.com', password: STRONG, name: 'Copy' });
    assert.equal(again.status, 409);
    for (const accountType of ['staff', 'admin', 'wholesale_admin']) {
      assert.equal((await post('/api/auth/register', { accountType, email: email('role'), password: STRONG, name: 'X' })).status, 400, accountType);
    }
    assert.equal((await post('/api/auth/register', { email: email('weak'), password: 'password123', name: 'X' })).status, 400);
    assert.equal((await post('/api/auth/register', { email: 'not-an-email', password: STRONG, name: 'X' })).status, 400);
    assert.equal((await post('/api/auth/register', { email: email('noname'), password: STRONG, name: '' })).status, 400);
    assert.equal((await post('/api/auth/register', { email: email('phone'), password: STRONG, name: 'X', phone: 'call me' })).status, 400);

    const wholesale = await signUp({ accountType: 'wholesale', email: email('trade') });
    assert.equal((await prisma.customer.findUnique({ where: { email: wholesale.email } })).accountType, 'wholesale');
  });

  test('sign-in gives a 15-minute access token and an httpOnly refresh cookie, never in the body', async () => {
    const person = await signUp();
    const { token, cookie, res } = await signIn(person);
    assert.equal(res.json.tokenType, 'Bearer');
    assert.equal(res.json.expiresIn, 900);
    assert.equal(res.json.refreshToken, undefined);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const setCookie = res.cookies.find((c) => c.startsWith('idealpack_session='));
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Strict/);
    assert.match(setCookie, /Path=\/api\/auth/);
    assert.ok(cookie);
    const claims = jwt.decode(token, { complete: true });
    assert.equal(claims.header.alg, 'HS256');
    assert.equal(claims.payload.exp - claims.payload.iat, 900);
    assert.equal(claims.payload.kind, 'customer');
    assert.equal(claims.payload.email, undefined, 'no personal details inside the token');

    const me = await call('GET', '/api/auth/me', { token });
    assert.equal(me.status, 200);
    assert.equal(me.json.account.email, person.email);
    assert.equal((await call('GET', '/api/auth/me')).status, 401);
    // The existing customer routes now know the user.
    assert.equal((await call('GET', '/api/account', { token })).status, 200);
  });

  test('wrong passwords: same answer as an unknown email, then a 15-minute lock', async () => {
    const person = await signUp();
    const unknown = await post('/api/auth/login', { email: email('nobody'), password: STRONG });
    const wrong = await post('/api/auth/login', { email: person.email, password: 'Wrong-Password-123' });
    assert.equal(unknown.status, 401);
    assert.equal(wrong.status, 401);
    assert.equal(unknown.json.error, wrong.json.error);
    for (let i = 0; i < 3; i += 1) assert.equal((await post('/api/auth/login', { email: person.email, password: 'Wrong-Password-123' })).status, 401);
    const fifth = await post('/api/auth/login', { email: person.email, password: 'Wrong-Password-123' });
    assert.equal(fifth.status, 429);
    assert.equal(fifth.json.code, 'locked');
    const right = await post('/api/auth/login', { email: person.email, password: STRONG });
    assert.equal(right.status, 429, 'even the right password waits for the lock to end');
    await prisma.customer.update({ where: { email: person.email }, data: { lockedUntil: new Date(Date.now() - 1000) } });
    assert.equal((await post('/api/auth/login', { email: person.email, password: STRONG })).status, 200);
  });

  test('retail and wholesale accounts sign in on their own pages only', async () => {
    const retail = await signUp();
    const trade = await signUp({ accountType: 'wholesale', email: email('trade') });
    const a = await post('/api/auth/login', { email: trade.email, password: STRONG, accountType: 'customer' });
    assert.equal(a.status, 403);
    assert.equal(a.json.code, 'wrong_portal');
    const b = await post('/api/auth/login', { email: retail.email, password: STRONG, accountType: 'wholesale' });
    assert.equal(b.status, 403);
    // The portal is only revealed after the right password.
    assert.equal((await post('/api/auth/login', { email: trade.email, password: 'Wrong-Password-123', accountType: 'customer' })).status, 401);
    const ok = await signIn(trade);
    assert.equal(ok.res.json.account.accountType, 'wholesale');
  });

  test('refresh rotates the cookie; reusing an old one ends the sign-in everywhere', async () => {
    const person = await signUp();
    const first = await signIn(person);
    assert.equal((await post('/api/auth/refresh', {}, { cookie: first.cookie })).status, 403, 'needs the X-Auth-Refresh header');
    const second = await post('/api/auth/refresh', {}, { cookie: first.cookie, headers: REFRESH });
    assert.equal(second.status, 200, second.text);
    assert.ok(second.json.accessToken);
    const secondCookie = sessionCookie(second);
    assert.notEqual(secondCookie, first.cookie);
    assert.equal((await call('GET', '/api/auth/me', { token: second.json.accessToken })).status, 200);

    // The old cookie again (a stolen copy): refused, and the newest one stops working too.
    const replay = await post('/api/auth/refresh', {}, { cookie: first.cookie, headers: REFRESH });
    assert.equal(replay.status, 401);
    assert.match(replay.cookies.join(), /idealpack_session=;.*Max-Age=0/);
    assert.equal((await post('/api/auth/refresh', {}, { cookie: secondCookie, headers: REFRESH })).status, 401);
    assert.equal((await post('/api/auth/refresh', {}, { headers: REFRESH })).status, 401);
    assert.equal((await post('/api/auth/refresh', {}, { cookie: 'idealpack_session=made-up', headers: REFRESH })).status, 401);
  });

  test('sign-out ends the session; signing out everywhere also stops access tokens', async () => {
    const person = await signUp();
    const one = await signIn(person);
    const out = await post('/api/auth/logout', {}, { cookie: one.cookie, headers: REFRESH });
    assert.equal(out.status, 200);
    assert.match(out.cookies.join(), /Max-Age=0/);
    assert.equal((await post('/api/auth/refresh', {}, { cookie: one.cookie, headers: REFRESH })).status, 401);

    const two = await signIn(person);
    const row = await prisma.customer.findUnique({ where: { email: person.email } });
    await accounts.revokeAll({ kind: 'customer', id: row.id });
    assert.equal((await call('GET', '/api/auth/me', { token: two.token })).status, 401);
    assert.equal((await post('/api/auth/refresh', {}, { cookie: two.cookie, headers: REFRESH })).status, 401);
  });

  test('forged, altered, expired and unsigned tokens are refused', async () => {
    const person = await signUp();
    const { token } = await signIn(person);
    const [h, p, s] = token.split('.');
    const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
    const forged = [
      `${h}.${b64({ ...payload, kind: 'staff' })}.${s}`,
      `${b64({ alg: 'none', typ: 'JWT' })}.${p}.`,
      jwt.sign({ kind: 'customer', ver: 0 }, 'a-different-secret-that-is-long-enough-123', { algorithm: 'HS256', subject: payload.sub, issuer: 'idealpack-api', audience: 'idealpack', expiresIn: 900 }),
      jwt.sign({ kind: 'customer', ver: 0, exp: Math.floor(Date.now() / 1000) - 10 }, SECRET, { algorithm: 'HS256', subject: payload.sub, issuer: 'idealpack-api', audience: 'idealpack' }),
      jwt.sign({ kind: 'customer', ver: 0 }, SECRET, { algorithm: 'HS256', subject: payload.sub, issuer: 'someone-else', audience: 'idealpack', expiresIn: 900 }),
      jwt.sign({ kind: 'customer', ver: 0 }, SECRET, { algorithm: 'HS512', subject: payload.sub, issuer: 'idealpack-api', audience: 'idealpack', expiresIn: 900 }),
      'not.a.token',
    ];
    for (const bad of forged) assert.equal((await call('GET', '/api/auth/me', { token: bad })).status, 401, bad.slice(0, 40));
  });

  test('blocking a customer takes effect at once', async () => {
    const person = await signUp();
    const { token, cookie } = await signIn(person);
    await prisma.customer.update({ where: { email: person.email }, data: { blocked: true } });
    assert.equal((await call('GET', '/api/auth/me', { token })).status, 401);
    assert.equal((await post('/api/auth/refresh', {}, { cookie, headers: REFRESH })).status, 403);
    const again = await post('/api/auth/login', { email: person.email, password: STRONG });
    assert.equal(again.status, 403);
    assert.equal(again.json.code, 'blocked');
  });

  test('staff: created only by the script, own sign-in, roles checked on every admin request', async () => {
    await assert.rejects(accounts.createStaff({ email: email('staff'), role: 'admin', password: 'short-pass1' }), /at least 12/);
    await assert.rejects(accounts.createStaff({ email: email('staff'), role: 'owner', password: 'Long-Enough-Pass-42' }), /Choose a role/);
    const staffEmail = email('staff');
    const created = await accounts.createStaff({ email: staffEmail, name: 'Store Admin', role: 'admin', password: 'Long-Enough-Pass-42' });
    assert.equal(created.role, 'admin');
    await assert.rejects(accounts.createStaff({ email: staffEmail.toUpperCase(), role: 'admin', password: 'Long-Enough-Pass-42' }), /already exists/);

    // Customers can't use the staff sign-in, and staff can't use the customer one.
    const buyer = await signUp();
    assert.equal((await post('/api/auth/staff/login', { email: buyer.email, password: STRONG })).status, 401);
    assert.equal((await post('/api/auth/login', { email: staffEmail, password: 'Long-Enough-Pass-42' })).status, 401);

    const staff = await signIn({ email: staffEmail, password: 'Long-Enough-Pass-42' }, '/api/auth/staff/login');
    assert.equal(staff.res.json.account.role, 'admin');
    assert.match(staff.res.cookies.join(), /idealpack_staff_session=/);
    const adminMe = await call('GET', '/api/admin/me', { token: staff.token });
    assert.equal(adminMe.status, 200, adminMe.text);
    assert.equal((await call('GET', '/api/auth/staff/me', { token: staff.token })).status, 200);
    // The dashboard's sales launch date (no launch date set yet).
    const start = await call('GET', '/api/admin/sales-start', { token: staff.token });
    assert.equal(start.status, 200, start.text);
    assert.deepEqual(start.json, { salesStartDate: '' });
    // A staff token is not a customer sign-in, and a customer token gets no admin access.
    assert.equal((await call('GET', '/api/account', { token: staff.token })).status, 401);
    assert.equal((await call('GET', '/api/auth/me', { token: staff.token })).status, 401);
    const customer = await signIn(buyer);
    assert.equal((await call('GET', '/api/admin/me', { token: customer.token })).status, 403);
    assert.equal((await call('GET', '/api/admin/sales-start', { token: customer.token })).status, 403);
    assert.equal((await call('GET', '/api/auth/staff/me', { token: customer.token })).status, 401);
    // Not even a verified customer whose email is in ADMIN_EMAILS: only staff accounts hold roles.
    const listed = await signUp({ email: 'owner.listed@example.com' });
    await prisma.customer.update({ where: { email: listed.email }, data: { emailVerifiedAt: new Date() } });
    assert.equal((await call('GET', '/api/admin/me', { token: (await signIn(listed)).token })).status, 403);

    // A role change and switching the account off apply to the very next request.
    const member = await prisma.staffMember.findUnique({ where: { email: staffEmail } });
    await prisma.staffMember.update({ where: { id: member.id }, data: { role: 'order_manager' } });
    assert.equal((await call('GET', '/api/admin/settings', { token: staff.token })).status, 403);
    await prisma.staffMember.update({ where: { id: member.id }, data: { active: false } });
    assert.equal((await call('GET', '/api/admin/me', { token: staff.token })).status, 401);
    assert.equal((await post('/api/auth/staff/refresh', {}, { cookie: staff.cookie, headers: REFRESH })).status, 403);
    const off = await post('/api/auth/staff/login', { email: staffEmail, password: 'Long-Enough-Pass-42' });
    assert.equal(off.status, 403);
    assert.equal(off.json.code, 'disabled');
  });

  test('staff sign-in is limited per address and per email', async () => {
    const statuses = [];
    for (let i = 0; i < 11; i += 1) statuses.push((await post('/api/auth/staff/login', { email: email('guess'), password: 'Guess-Password-1' }, { xff: '203.0.113.99' })).status);
    assert.deepEqual(statuses.slice(0, 10), Array(10).fill(401));
    assert.equal(statuses[10], 429);
    const target = email('target');
    const perEmail = [];
    for (let i = 0; i < 6; i += 1) perEmail.push((await post('/api/auth/staff/login', { email: target, password: 'Guess-Password-1' })).status);
    assert.equal(perEmail[5], 429);
  });

  test('CORS: the website may send the cookie and the refresh header; other sites may not', async () => {
    const preflight = (origin) => fetch(`${base}/api/auth/refresh`, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'x-auth-refresh,content-type' } });
    const ok = await preflight('http://localhost:3000');
    assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:3000');
    assert.equal(ok.headers.get('access-control-allow-credentials'), 'true');
    assert.match(ok.headers.get('access-control-allow-headers'), /X-Auth-Refresh/i);
    const evil = await preflight('https://evil.example');
    assert.equal(evil.headers.get('access-control-allow-origin'), null);
  });

  test('expired and ended sessions can be cleaned up', async () => {
    const person = await signUp();
    await signIn(person);
    const row = await prisma.customer.findUnique({ where: { email: person.email } });
    await prisma.refreshToken.updateMany({ where: { customerId: row.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    assert.ok((await accounts.pruneSessions()) >= 1);
    assert.equal(await prisma.refreshToken.count({ where: { customerId: row.id } }), 0);
  });
});
