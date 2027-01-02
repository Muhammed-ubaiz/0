// sitemap.xml for search engines: the public pages plus every active product and category
// the storefront shows (catalog.storefront(): the database, or the bundled catalogue before import).

// The public pages of the website (frontend/src/App.jsx). Sign-in, cart, account and admin pages are left out.
export const STATIC_PAGES = [
  ['/', '1.0', 'weekly'],
  ['/shop', '0.9', 'weekly'],
  ['/categories', '0.8', 'weekly'],
  ['/wholesale', '0.8', 'weekly'],
  ['/retail', '0.7', 'weekly'],
  ['/new-arrivals', '0.7', 'weekly'],
  ['/offers', '0.7', 'weekly'],
  ['/food-packaging', '0.7', 'weekly'],
  ['/about', '0.5', 'monthly'],
  ['/contact', '0.5', 'monthly'],
  ['/faq', '0.5', 'monthly'],
  ['/privacy-policy', '0.2', 'yearly'],
  ['/terms', '0.2', 'yearly'],
  ['/refund-policy', '0.2', 'yearly'],
];

const XML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
export const escapeXml = (text) => String(text).replace(/[&<>"']/g, (char) => XML_ESCAPES[char]);

/** A real change date as YYYY-MM-DD, or '' (a date that is always "today" is ignored by search engines). */
function lastmod(value) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(typeof value === 'object' && value.seconds ? value.seconds * 1000 : value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

/** The public address of the website, without a trailing slash: SITE_URL, else the live domain. */
export const siteUrl = (env = process.env) => (env.SITE_URL || 'https://idealpackuae.com').trim().replace(/\/+$/, '');

export function buildSitemap({ site, products = [], categories = [] }) {
  const handles = (items) => [...new Map(items.filter((item) => typeof item?.handle === 'string' && item.handle).map((item) => [item.handle, item])).values()]
    .sort((a, b) => a.handle.localeCompare(b.handle));
  const urls = [
    ...STATIC_PAGES.map(([path, priority, changefreq]) => ({ path, priority, changefreq })),
    ...handles(categories).map((category) => ({ path: `/category/${encodeURIComponent(category.handle)}`, priority: '0.8', changefreq: 'weekly', lastmod: lastmod(category.updatedAt) })),
    ...handles(products).map((product) => ({ path: `/product/${encodeURIComponent(product.handle)}`, priority: '0.7', changefreq: 'monthly', lastmod: lastmod(product.updatedAt) })),
  ];
  const lines = urls.map(({ path, priority, changefreq, lastmod: changed }) =>
    `  <url><loc>${escapeXml(site + path)}</loc>${changed ? `<lastmod>${changed}</lastmod>` : ''}<changefreq>${changefreq}</changefreq><priority>${priority}</priority></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${lines.join('\n')}\n</urlset>\n`;
}
