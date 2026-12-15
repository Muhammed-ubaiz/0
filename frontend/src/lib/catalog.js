import { categories as rawCategories, isLiveCatalogue, products } from '../data/products';
import { featuredHandles, bestSellerHandles } from '../data/site';
import { sellsRetail, sellsWholesale } from './wholesale';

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

export const formatAED = (value) =>
  `AED ${Number(value || 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Requests a sized version of a Shopify CDN image. */
// The catalogue stores photo links on idealpackstore.com, which can be slow or unreachable.
// The same files live on Shopify's own image server, so photos are loaded from there instead.
const STORE_FILES = /^https?:\/\/(www\.)?idealpackstore\.com\/cdn\/shop\/files\//;
const SHOPIFY_FILES = 'https://cdn.shopify.com/s/files/1/0978/4895/1101/files/';

/** Requests a sized version of a product photo from Shopify's image server. */
// Shown for a product or category saved without a photo (never an empty src, which re-requests the page).
export const PLACEHOLDER_IMAGE = '/product-placeholder.svg';

export function imageUrl(url, width = 600) {
  if (!url) return PLACEHOLDER_IMAGE;
  if (!STORE_FILES.test(url) && !url.includes('cdn.shopify.com')) return url;
  const [path, query = ''] = url.replace(STORE_FILES, SHOPIFY_FILES).split('?');
  const params = new URLSearchParams(query);
  params.delete('format');
  params.set('width', String(width));
  return `${path}?${params}`;
}

/** Percentage off, only when the product has a genuine compare-at price. */
export function discountPercent(product) {
  const was = Number(product.compare_at_price);
  return was > product.price ? Math.round(((was - product.price) / was) * 100) : 0;
}

/** Reads size, capacity and pack count from the product title. */
export function productSpecs(product) {
  const title = product.title;
  const capacity = title.match(/(\d+(?:\.\d+)?)\s?(ml|cc|ltr|litres?|liters?|oz)\b/i);
  const size = title.match(/(\d+(?:\.\d+)?)\s?[x×*]\s?(\d+(?:\.\d+)?)(?:\s?[x×*]\s?(\d+(?:\.\d+)?))?\s?(mm|cm|inch(?:es)?|in\b|")?/i);
  const pack =
    title.match(/(\d[\d,]*)\s?(?:pcs?|pieces?)\b/i) ?? title.match(/pack\s+of\s+(\d[\d,]*)/i);
  const pieces = pack ? Number(pack[1].replace(/,/g, '')) : 0;

  return {
    capacity: capacity ? `${capacity[1]} ${capacity[2].replace(/^(ltr|litres?|liters?)$/i, 'L').replace(/^ml$/i, 'ml')}` : null,
    size: size ? [size[1], size[2], size[3]].filter(Boolean).join(' × ') + (size[4] ? ` ${size[4]}` : '') : null,
    pieces,
    pricePerPiece: pieces > 1 ? product.price / pieces : null,
  };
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

const searchIndex = products.map((product) => ({
  product,
  title: normalize(product.title),
  text: normalize(`${product.title} ${categoryName(product.category)} ${product.sku}`),
}));

/** Unit-aware search, so "500 ml", "500ml" and "500 cc" all match. */
export function searchProducts(query, limit) {
  const terms = normalize(query || '').split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const results = searchIndex
    .filter((entry) => terms.every((term) => entry.text.includes(term)))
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
    if (item.price >= 60 || !productSpecs(item).capacity || seen.has(item.image)) return false;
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

const ML_PER = { ml: 1, cc: 1, oz: 29.57, l: 1000 };

/** Capacity in millilitres, read from the title, or null when the name gives none. */
export function capacityMl(product) {
  const match = product.title.match(/(\d+(?:\.\d+)?)\s?(ml|cc|ltr|litres?|liters?|oz)\b/i);
  if (!match) return null;
  const unit = match[2].toLowerCase().replace(/^(ltr|litres?|liters?)$/, 'l');
  return Number(match[1]) * ML_PER[unit];
}

export const CAPACITIES = [
  { id: 'to-250', label: 'Up to 250 ml', test: (ml) => ml <= 250 },
  { id: '250-500', label: '251 – 500 ml', test: (ml) => ml > 250 && ml <= 500 },
  { id: '500-1000', label: '501 ml – 1 L', test: (ml) => ml > 500 && ml <= 1000 },
  { id: 'over-1000', label: 'Over 1 L', test: (ml) => ml > 1000 },
];

export const capacityOf = (product) => {
  const ml = capacityMl(product);
  return ml == null ? null : CAPACITIES.find((bucket) => bucket.test(ml))?.id ?? null;
};

/** The product name without the long Shopify tail after the first dash or comma. */
export const shortTitle = (product) => product.title.split(/\s[–—|-]\s|,/)[0].trim();

/** A short size line for product cards: capacity, dimensions and pack count where the name gives them. */
export function specLine(product) {
  const { capacity, size, pieces } = productSpecs(product);
  return [capacity, size, pieces > 1 ? `${pieces.toLocaleString('en-AE')} pcs` : null].filter(Boolean).join(' · ');
}
