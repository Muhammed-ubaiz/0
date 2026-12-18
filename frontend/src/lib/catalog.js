import { categories as rawCategories, isLiveCatalogue, products } from '../data/products';
import { featuredHandles, bestSellerHandles } from '../data/site';
import { discountPercent, formatAED, packLabel, packOf, specsOf } from './productData.js';
import { defaultMode, sellsRetail, sellsWholesale } from './wholesale';

export { discountPercent, formatAED };

// Retail and wholesale are sold separately: the main store (home, shop, categories,
// collections) lists retail products; the wholesale page lists wholesale ones. A product
// set to "both" appears in each, at its own price. `products` stays the full catalogue
// for product pages, the cart and compare.
const visibleIn = (side) => new Set(rawCategories.filter((category) => category.visibility[side]).map((category) => category.handle));
const retailCategories = visibleIn('retail');
const wholesaleCategorySet = visibleIn('wholesale');

export const retailProducts = products.filter((product) => sellsRetail(product) && retailCategories.has(product.category));
export const wholesaleProducts = products.filter((product) => sellsWholesale(product) && wholesaleCategorySet.has(product.category));

const countIn = (list, handle) => list.filter((product) => product.category === handle || product.subcategory === handle).length;

// products_count: every product; retail_count / wholesale_count: each side of the store.
export const categories = rawCategories.map((category) => ({
  ...category,
  retail_count: countIn(retailProducts, category.handle),
  wholesale_count: countIn(wholesaleProducts, category.handle),
}));

/** Top-level categories; subcategories (with a parent) are listed under them. */
const topLevel = categories.filter((category) => !category.parent);
export const subcategoriesOf = (handle) => categories.filter((category) => category.parent === handle && category.retail_count > 0);

export { products };

const productIndex = new Map(products.map((product) => [product.handle, product]));

export const getProduct = (handle) => productIndex.get(handle);
export const getCategory = (handle) => categories.find((category) => category.handle === handle);
export const categoryName = (handle) => getCategory(handle)?.name ?? '';
const inGroup = (handle) => (product) => product.category === handle || product.subcategory === handle;
/** Retail products in a category or subcategory. */
export const inCategory = (handle) => retailProducts.filter(inGroup(handle));
/** Wholesale packs in a category or subcategory. */
export const wholesaleInCategory = (handle) => wholesaleProducts.filter(inGroup(handle));

// The admin dashboard's display order when the catalogue is live, otherwise largest first.
const ordered = (key) => (a, b) => (isLiveCatalogue ? a.order - b.order : b[key] - a[key]);

/** Retail categories in display order. */
export const categoriesBySize = topLevel.filter((category) => category.retail_count > 0 && category.visibility.retail).sort(ordered('retail_count'));
/** Wholesale categories in display order. */
export const wholesaleCategories = topLevel.filter((category) => category.wholesale_count > 0 && category.visibility.wholesale).sort(ordered('wholesale_count'));

// The catalogue stores photo links on idealpackstore.com, which can be slow or unreachable.
// The same files live on Shopify's own image server, so photos are loaded from there instead.
const STORE_FILES = /^https?:\/\/(www\.)?idealpackstore\.com\/cdn\/shop\/files\//;
const SHOPIFY_FILES = 'https://cdn.shopify.com/s/files/1/0978/4895/1101/files/';
const isOldStoreImage = (url) => STORE_FILES.test(url) || url.includes('cdn.shopify.com');

// Self-hosted copies (backend/scripts/download-images.mjs): with VITE_IMAGE_BASE set, an old-store
// photo is loaded as <base>/<file name>-<width>.webp instead, at the nearest made width, matched by
// file name, so no product record changes. If a copy fails to load, the Shopify one is shown.
const IMAGE_BASE = (import.meta.env?.VITE_IMAGE_BASE ?? '').replace(/\/$/, '');
const COPY_WIDTHS = [160, 320, 480, 640, 960, 1600];
const fileName = (url) => decodeURIComponent(new URL(url).pathname.split('/').pop()).replace(/\.[a-z0-9]+$/i, '');

// Shown for a product or category saved without a photo (never an empty src, which re-requests the page).
export const PLACEHOLDER_IMAGE = '/product-placeholder.svg';

/** A sized version of a product photo from Shopify's image server. */
function shopifyImageUrl(url, width) {
  const [path, query = ''] = url.replace(STORE_FILES, SHOPIFY_FILES).split('?');
  const params = new URLSearchParams(query);
  params.delete('format');
  params.set('width', String(width));
  return `${path}?${params}`;
}

/** A sized version of a product photo: the self-hosted copy when configured, otherwise Shopify's. */
export function imageUrl(url, width = 600) {
  if (!url) return PLACEHOLDER_IMAGE;
  if (!isOldStoreImage(url)) return url;
  if (!IMAGE_BASE) return shopifyImageUrl(url, width);
  const copy = COPY_WIDTHS.find((made) => made >= width) ?? COPY_WIDTHS.at(-1);
  return `${IMAGE_BASE}/${encodeURIComponent(fileName(url))}-${copy}.webp`;
}

let originals;
/** The Shopify URL to show when a self-hosted copy (its src) fails to load, or null. */
export function imageFallback(src) {
  if (!IMAGE_BASE || !src) return null;
  const match = new URL(src, window.location.href).pathname.match(/\/([^/]+)-(\d+)\.webp$/);
  if (!match || !new URL(src, window.location.href).pathname.startsWith(new URL(IMAGE_BASE, window.location.href).pathname)) return null;
  if (!originals) {
    originals = new Map();
    [...products.flatMap((product) => [product.image, ...product.images]), ...categories.map((category) => category.image)]
      .filter((url) => url && isOldStoreImage(url))
      .forEach((url) => originals.set(fileName(url), url));
  }
  const original = originals.get(decodeURIComponent(match[1]));
  return original ? shopifyImageUrl(original, Number(match[2])) : null;
}

const normalize = (text) =>
  text
    .toLowerCase()
    .replace(/[×*]/g, 'x')
    .replace(/\b(litres?|liters?|ltrs?)\b/g, 'l')
    .replace(/\b(cc|millilit(?:er|re)s?)\b/g, 'ml')
    .replace(/\bounces?\b/g, 'oz')
    .replace(/\b(pieces?|pcs)\b/g, 'pc')
    .replace(/(\d)\s+(ml|l|oz|g|gm|kg|mm|cm|pc)\b/g, '$1$2')
    .replace(/(\d)\s*x\s*(\d)/g, '$1x$2')
    .trim();

const searchIndex = products.map((product) => {
  const text = normalize(`${product.title} ${categoryName(product.category)} ${product.sku}`);
  return { product, title: normalize(product.title), text, words: [...new Set(text.split(/[^a-z0-9]+/).filter((word) => word.length > 2))] };
});

/** True when a and b differ by at most `max` letters added, removed, changed or swapped. */
export function within(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return false;
  let before = null;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    if (Math.min(...row) > max) return false;
    [before, previous] = [previous, row];
  }
  return previous[b.length] <= max;
}

// Words of 4+ letters may have one typo, 8+ letters two. Sizes and numbers must match exactly.
const typos = (term) => (/\d/.test(term) || term.length < 4 ? 0 : term.length < 8 ? 1 : 2);
// "500ml" mustn't match "1500ml": a term that starts with a number matches whole numbers only.
const has = (entry, term) => {
  if (!/^\d/.test(term)) return entry.text.includes(term);
  for (let at = entry.text.indexOf(term); at !== -1; at = entry.text.indexOf(term, at + 1)) if (at === 0 || !/[\d.]/.test(entry.text[at - 1])) return true;
  return false;
};
const fuzzyHit = (entry, term) => has(entry, term) || (typos(term) > 0 && entry.words.some((word) => within(term, word.slice(0, term.length + typos(term)), typos(term)) || within(term, word, typos(term))));

/**
 * Unit-aware search, so "500 ml", "500ml" and "500 cc" all match, and case doesn't matter.
 * When nothing matches exactly, small spelling mistakes are forgiven ("aluminum contaner").
 */
export function searchProducts(query, limit) {
  const terms = normalize(query || '').split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  let found = searchIndex.filter((entry) => terms.every((term) => has(entry, term)));
  if (!found.length) found = searchIndex.filter((entry) => terms.every((term) => fuzzyHit(entry, term)));
  const results = found
    .sort((a, b) => Number(b.title.startsWith(terms[0])) - Number(a.title.startsWith(terms[0])))
    .map((entry) => entry.product);
  return limit ? results.slice(0, limit) : results;
}

const pickAcross = (handles, count, offset) => {
  const pools = handles.map(inCategory);
  const picked = [];
  for (let i = offset; picked.length < count && i < offset + 40; i += 1) {
    const pool = pools[picked.length % pools.length];
    const item = pool[i % pool.length];
    if (item && !picked.includes(item)) picked.push(item);
  }
  return picked;
};

/** Everyday-priced products with a known size, spread across the range. */
export function heroLineup(handle, count = 3) {
  const seen = new Set();
  const pool = inCategory(handle).filter((item) => {
    // Glass jars with metal lids are filed under aluminium but don't represent it.
    if (handle === 'aluminium-products' && /\b(jar|glass)\b/i.test(item.title)) return false;
    if (item.price >= 60 || !specsOf(item).capacity || seen.has(item.image)) return false;
    seen.add(item.image);
    return true;
  });
  if (pool.length <= count) return pool.length ? pool : inCategory(handle).slice(0, count);
  return Array.from({ length: count }, (_, index) => pool[Math.floor((index * pool.length) / count)]);
}

const fromHandles = (handles) => handles.map(getProduct).filter((product) => product && retailProducts.includes(product));
// Products the admin dashboard flags (Featured, Best seller, New arrival) lead their sections.
const flagged = (flag) => retailProducts.filter((product) => product.flags?.[flag]);

const MERCH_CATEGORIES = ['aluminium-products', 'black-base-containers', 'kraft-products', 'clear-containers'];

export const featuredProducts = () =>
  flagged('featured').length ? flagged('featured') : featuredHandles.length ? fromHandles(featuredHandles) : pickAcross(MERCH_CATEGORIES, 8, 0);

export const bestSellers = () =>
  flagged('bestSeller').length
    ? flagged('bestSeller')
    : bestSellerHandles.length
      ? fromHandles(bestSellerHandles)
      : pickAcross(['paper-products', 'aluminium-products', 'plastic-products', 'eco-friendly-products'], 10, 3);

// When a product's photos were uploaded to the store (the "v" timestamp Shopify adds
// to every file URL). It is the closest thing the catalogue has to a "date added".
const uploadedAt = (product) =>
  Math.max(0, ...(product.images ?? [product.image]).map((url) => Number(/[?&]v=(\d+)/.exec(url ?? '')?.[1] ?? 0)));

/** Most recently added products, newest first. */
const addedAt = (product) => Math.max(uploadedAt(product), Date.parse(product.createdAt ?? '') / 1000 || 0);
/** Products flagged "New arrival" first, then the most recently added. */
export const newArrivals = (count = 8, list = retailProducts) =>
  [...list].sort((a, b) => Number(Boolean(b.flags?.newArrival)) - Number(Boolean(a.flags?.newArrival)) || addedAt(b) - addedAt(a)).slice(0, count);

export const hasBestSellerData = flagged('bestSeller').length > 0 || bestSellerHandles.length > 0;

/** One specific photo of a product, for hand-picked compositions such as the hero. */
export function productPhoto(handle, index = 0, width = 600) {
  const product = getProduct(handle);
  const src = product?.images?.[index] ?? product?.image;
  return src ? imageUrl(src, width) : '';
}

/** Genuine reductions first; otherwise the lowest priced everyday items. */
export function specialOffers(count = 4) {
  const reduced = retailProducts.filter((product) => discountPercent(product) > 0);
  if (reduced.length) {
    return {
      isValue: false,
      items: reduced.sort((a, b) => discountPercent(b) - discountPercent(a)).slice(0, count),
    };
  }
  return {
    isValue: true,
    items: [...retailProducts].filter((product) => product.price < 10).sort((a, b) => a.price - b.price).slice(0, count),
  };
}

// ---- Filters read from product titles --------------------------------------------
// The catalogue has no material or size fields, so both come from the product name.
// A product can match more than one material (for example "Kraft Paper Bag").

export const MATERIALS = [
  { id: 'aluminium', label: 'Aluminium', test: /alumin/i },
  { id: 'plastic', label: 'Plastic (PP / PET)', test: /plastic|\bPET\b|\bPP\b|polypropylene/i },
  { id: 'paper', label: 'Paper', test: /paper/i },
  { id: 'kraft', label: 'Kraft', test: /kraft/i },
  { id: 'foam', label: 'Foam', test: /foam/i },
  { id: 'wood', label: 'Wood and bamboo', test: /wood|bamboo/i },
  { id: 'glass', label: 'Glass', test: /glass/i },
  { id: 'biodegradable', label: 'Biodegradable', test: /biodegrad|compost|bagasse|sugarcane/i },
  { id: 'microfiber', label: 'Microfiber', test: /microfib/i },
];

export const materialsOf = (product) => MATERIALS.filter((material) => material.test.test(product.title)).map((material) => material.id);

export const CAPACITIES = [
  { id: 'to-250', label: 'Up to 250 ml', test: (ml) => ml <= 250 },
  { id: '250-500', label: '251 – 500 ml', test: (ml) => ml > 250 && ml <= 500 },
  { id: '500-1000', label: '501 ml – 1 L', test: (ml) => ml > 500 && ml <= 1000 },
  { id: 'over-1000', label: 'Over 1 L', test: (ml) => ml > 1000 },
];

export const capacityOf = (product) => {
  const ml = specsOf(product).capacityMl;
  return ml == null ? null : CAPACITIES.find((bucket) => bucket.test(ml))?.id ?? null;
};

/** The product name without the long Shopify tail after the first dash or comma. Very short starts ("Aluminium") keep the whole name. */
export const shortTitle = (product) => {
  const start = product.title.split(/\s[–—|-]\s|,/)[0].trim();
  return start.split(/\s+/).length < 3 ? product.title : start;
};

/** A short size line for product cards: capacity, dimensions and pack quantity, where they are known. */
export function specLine(product, mode = defaultMode(product)) {
  const { capacity, size } = specsOf(product);
  return [capacity, size, packLabel(packOf(product, { mode }))].filter(Boolean).join(' · ');
}
