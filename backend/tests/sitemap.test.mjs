// sitemap.xml: public pages, active products and categories, escaped, with real change dates only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STATIC_PAGES, buildSitemap, escapeXml, siteUrl } from '../lib/sitemap.js';

test('lists the public pages, categories and products under the site address', () => {
  const xml = buildSitemap({
    site: 'https://idealpackuae.com',
    categories: [{ handle: 'foil', updatedAt: new Date('2026-12-01T10:00:00Z') }],
    products: [
      { handle: 'b-box', updatedAt: '2026-11-20T08:00:00.000Z' },
      { handle: 'a-cup' },
      { handle: 'a-cup' },
      { handle: '' },
    ],
  });
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9">/);
  for (const [path] of STATIC_PAGES) assert.ok(xml.includes(`<loc>https://idealpackuae.com${path}</loc>`), path);
  assert.ok(xml.includes('<loc>https://idealpackuae.com/category/foil</loc><lastmod>2026-12-01</lastmod>'));
  assert.ok(xml.includes('<loc>https://idealpackuae.com/product/b-box</loc><lastmod>2026-11-20</lastmod>'));
  assert.ok(xml.includes('<loc>https://idealpackuae.com/product/a-cup</loc><changefreq>'), 'no lastmod without a real date');
  assert.equal(xml.match(/\/product\/a-cup</g).length, 1, 'no duplicates');
  assert.equal(xml.match(/<url>/g).length, STATIC_PAGES.length + 3);
  assert.doesNotMatch(xml, /\/(admin|cart|checkout|account|login)/);
});

test('escapes XML and encodes handles', () => {
  assert.equal(escapeXml(`a&b<c>"d'`), 'a&amp;b&lt;c&gt;&quot;d&apos;');
  const xml = buildSitemap({ site: 'https://x.test?a=1&b=2', products: [{ handle: 'cups & <lids>' }] });
  assert.ok(xml.includes('<loc>https://x.test?a=1&amp;b=2/product/cups%20%26%20%3Clids%3E</loc>'));
  assert.doesNotMatch(xml, /&(?!amp;|lt;|gt;|quot;|apos;)/);
});

test('uses SITE_URL without a trailing slash, else the live domain', () => {
  assert.equal(siteUrl({ SITE_URL: 'https://idealpack-store.vercel.app/' }), 'https://idealpack-store.vercel.app');
  assert.equal(siteUrl({}), 'https://idealpackuae.com');
});
