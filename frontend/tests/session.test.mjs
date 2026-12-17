// Sign-in helpers (src/lib/session.js). Run with: npm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { forgetOrder, rememberOrder, rememberedOrder, safeReturn, withToken } from '../src/lib/session.js';

test('after signing in, only pages of this website are opened', () => {
  for (const page of ['/checkout', '/account?tab=wholesale', '/product/paper-cup?mode=wholesale#details']) assert.equal(safeReturn(page), page);
  for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', 'javascript:alert(1)', 'checkout', '', null, undefined, {}, '/login', '/register?x=1', '/admin', '/admin/orders']) {
    assert.equal(safeReturn(bad, '/account'), '/account', String(bad));
  }
  assert.equal(safeReturn('/administration'), '/administration');
});

const refused = () => Object.assign(new Error('no'), { status: 401 });
const userWith = (asked) => ({ getIdToken: async (fresh) => { asked.push(Boolean(fresh)); return fresh ? 'new' : 'old'; } });

test('a refused token is renewed once; other errors are not repeated', async () => {
  const asked = [];
  assert.equal(await withToken(userWith(asked), async (token) => { if (token === 'old') throw refused(); return token; }), 'new');
  assert.deepEqual(asked, [false, true]);
  let sent = 0;
  await assert.rejects(withToken(userWith([]), async () => { sent += 1; throw refused(); }), { status: 401 });
  assert.equal(sent, 2);
  sent = 0;
  await assert.rejects(withToken(userWith([]), async () => { sent += 1; throw Object.assign(new Error('x'), { status: 500 }); }), { status: 500 });
  assert.equal(sent, 1);
});

test('the order just placed is shown only to the customer who placed it, until the account changes', () => {
  rememberOrder('A', { orderId: 'IP-1' });
  assert.equal(rememberedOrder('A', 'IP-1').orderId, 'IP-1');
  assert.equal(rememberedOrder('B', 'IP-1'), null);
  assert.equal(rememberedOrder(undefined, 'IP-1'), null);
  assert.equal(rememberedOrder('A', 'IP-2'), null);
  forgetOrder();
  assert.equal(rememberedOrder('A', 'IP-1'), null);
});
