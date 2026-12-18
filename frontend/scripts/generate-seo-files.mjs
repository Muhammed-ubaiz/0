// Writes public/sitemap.xml and public/robots.txt from the catalogue.
// Runs before every production build (npm run build). The product list comes from the live
// catalogue in Firestore (active products, which anyone may read), so a rebuild after products
// change updates the sitemap; without a connection the bundled catalogue is used.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = (process.env.VITE_SITE_URL || 'https://idealpack-store.web.app').replace(/\/$/, '');
const read = (file) => JSON.parse(readFileSync(join(root, 'src/data', file), 'utf8'));

const categories = read('categories.json');
const projectId = process.env.VITE_FIREBASE_PROJECT_ID || 'idealpack-store';

/** Active products from Firestore's REST API: [{ handle, updatedAt }], or null when unreachable. */
async function liveProducts() {
  if (process.env.SITEMAP_OFFLINE === '1') return null;
  try {
    const res = await fetch(`https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents:runQuery`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'products' }], where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'active' } } }, select: { fields: [{ fieldPath: 'updatedAt' }] } } }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = (await res.json()).filter((row) => row.document);
    if (!rows.length) throw new Error('no active products');
    return rows.map(({ document }) => ({ handle: decodeURIComponent(document.name.split('/').pop()), updatedAt: document.fields?.updatedAt?.stringValue ?? document.fields?.updatedAt?.timestampValue ?? '' }));
  } catch (err) {
    console.warn(`SEO files: live catalogue unavailable (${err.message}); using the bundled products.`);
    return null;
  }
}

const live = await liveProducts();
const products = live ?? read('products.json').map((product) => ({ handle: product.handle, updatedAt: product.updatedAt ?? '' }));
// A real change date only: a date that is always "today" is ignored by search engines.
const day = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(iso ?? '') ? iso.slice(0, 10) : '');

const pages = [
  ['/', '1.0', 'weekly'],
  ['/shop', '0.9', 'weekly'],
  ['/categories', '0.8', 'weekly'],
  ...categories.map((category) => [`/category/${category.handle}`, '0.8', 'weekly']),
  ...products.sort((a, b) => a.handle.localeCompare(b.handle)).map((product) => [`/product/${encodeURIComponent(product.handle)}`, '0.7', 'monthly', day(product.updatedAt)]),
  ['/wholesale', '0.8', 'weekly'],
  ['/retail', '0.7', 'weekly'],
  ['/new-arrivals', '0.7', 'weekly'],
  ['/offers', '0.7', 'weekly'],
  ['/food-packaging', '0.7', 'weekly'],
  ['/faq', '0.5', 'monthly'],
  ['/about', '0.5', 'monthly'],
  ['/contact', '0.5', 'monthly'],
  ['/privacy-policy', '0.2', 'yearly'],
  ['/terms', '0.2', 'yearly'],
  ['/refund-policy', '0.2', 'yearly'],
];

const escape = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(([path, priority, changefreq, lastmod]) => `  <url><loc>${escape(site + path)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}<changefreq>${changefreq}</changefreq><priority>${priority}</priority></url>`).join('\n')}
</urlset>
`;

const robots = `User-agent: *
Allow: /
Disallow: /admin
Disallow: /cart
Disallow: /checkout
Disallow: /login
Disallow: /register
Disallow: /wishlist
Disallow: /account
Disallow: /order-confirmation
Disallow: /unsubscribe
Disallow: /compare

Sitemap: ${site}/sitemap.xml
`;

writeFileSync(join(root, 'public/sitemap.xml'), sitemap);
writeFileSync(join(root, 'public/robots.txt'), robots);
console.log(`SEO files: ${pages.length} URLs in sitemap.xml for ${site} (${live ? 'live' : 'bundled'} catalogue, ${products.length} products)`);
