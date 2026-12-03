// Writes public/sitemap.xml and public/robots.txt from the catalogue.
// Runs before every production build (npm run build).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const site = (process.env.VITE_SITE_URL || 'https://idealpack-store.web.app').replace(/\/$/, '');
const read = (file) => JSON.parse(readFileSync(join(root, 'src/data', file), 'utf8'));

const products = read('products.json');
const categories = read('categories.json');
const today = new Date().toISOString().slice(0, 10);

const pages = [
  ['/', '1.0', 'weekly'],
  ['/shop', '0.9', 'weekly'],
  ['/categories', '0.8', 'weekly'],
  ...categories.map((category) => [`/category/${category.handle}`, '0.8', 'weekly']),
  ...products.map((product) => [`/product/${product.handle}`, '0.7', 'monthly']),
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
${pages.map(([path, priority, changefreq]) => `  <url><loc>${escape(site + path)}</loc><lastmod>${today}</lastmod><changefreq>${changefreq}</changefreq><priority>${priority}</priority></url>`).join('\n')}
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

Sitemap: ${site}/sitemap.xml
`;

writeFileSync(join(root, 'public/sitemap.xml'), sitemap);
writeFileSync(join(root, 'public/robots.txt'), robots);
console.log(`SEO files: ${pages.length} URLs in sitemap.xml for ${site}`);
