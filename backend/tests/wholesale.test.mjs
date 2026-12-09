// Tests for wholesale detection and business profiles. Run with: npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ProfileError, buildBusinessProfile, isApprovedWholesale, isWholesale, wholesaleRequest, wholesaleStatus } from '../lib/wholesale.js';

const user = { uid: 'u1', email: 'shop@cafe.ae' };
const valid = { businessName: ' Al Noor Café ', contactName: 'Sara', phone: '050 123 4567', emirate: 'Sharjah', area: 'Al Nahda', address: 'Shop 4, Street 12' };

test('wholesale products are the bulk and wholesale packs', () => {
  assert.ok(isWholesale({ title: '20 oz Kraft Paper Soup Cups with Lids – 500 Pack Wholesale' }));
  assert.ok(isWholesale({ title: 'Biodegradable Takeaway Containers – 200 Pack Bulk' }));
  assert.ok(!isWholesale({ title: '6.5 OZ PAPER CUP - Pack of 50' }));
  assert.ok(!isWholesale({ title: 'Bulky bag' }));
  assert.ok(!isWholesale(null));
  const products = JSON.parse(readFileSync(new URL('../data/products.json', import.meta.url), 'utf8'));
  assert.equal(products.filter(isWholesale).length, 34);
});

test('a business profile needs a name, UAE phone, emirate, area and address', () => {
  const profile = buildBusinessProfile(valid, user, new Date('2026-11-30T00:00:00Z'));
  assert.equal(profile.businessName, 'Al Noor Café');
  assert.equal(profile.uid, 'u1');
  for (const [field, value] of [['businessName', ' '], ['phone', 'abc'], ['emirate', 'Mars'], ['area', ''], ['address', 'x']]) {
    assert.throws(() => buildBusinessProfile({ ...valid, [field]: value }, user), ProfileError, field);
  }
});

test('wholesale buying needs an approved account; shop details alone are only a request', () => {
  const details = buildBusinessProfile(valid, user);
  assert.equal(wholesaleStatus(null), 'none');
  assert.ok(!isApprovedWholesale(null));
  // Old-style profile with shop details but no approval: not enough.
  assert.ok(!isApprovedWholesale({ ...details }));
  const request = wholesaleRequest(details, null);
  assert.equal(request.status, 'pending');
  assert.equal(request.businessName, 'Al Noor Café');
  assert.ok(!('uid' in request) && !('email' in request));
  assert.ok(!isApprovedWholesale({ wholesale: request }));
  assert.ok(isApprovedWholesale({ wholesale: { ...request, status: 'approved' } }));
  // Approved accounts updating their details stay approved; rejected ones become a new request.
  assert.equal(wholesaleRequest(details, { wholesale: { status: 'approved', requestedAt: 'x' } }).status, 'approved');
  assert.equal(wholesaleRequest(details, { wholesale: { status: 'rejected' } }).status, 'pending');
});
