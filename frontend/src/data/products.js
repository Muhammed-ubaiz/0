import { decodeEntities } from '../lib/text';
import { runtime } from './runtime';

// The live catalogue from the admin dashboard when it loaded (data/runtime.js), otherwise
// the catalogue bundled with the site, which main.jsx loads only then (runtime.withBundled).
// vite.config.js leaves repeated fields out of the bundle; they are rebuilt here. Titles from
// the Shopify export can contain "&amp;" etc.
const live = runtime();
const productsData = live?.bundled?.products ?? [];
const categoriesData = live?.bundled?.categories ?? [];

// The first import gave every product the same sentence, calling mops and soap "food-grade packaging" too.
const GENERIC = /Premium food-grade packaging solution by Ideal Pack, designed for restaurants/;

export const products = (live?.products?.length ? live.products : productsData).map((product) => {
  const title = decodeEntities(product.title);
  const images = product.images?.length ? product.images : product.image ? [product.image] : [];
  return {
    ...product,
    id: product.id ?? product.handle,
    title,
    images,
    image: product.image || images[0] || '',
    currency: 'AED',
    description: decodeEntities(
      (product.description && !GENERIC.test(product.description) && product.description) || `${title}, from Ideal Pack. Delivered across the UAE.`,
    ),
  };
});

const counts = new Map();
products.forEach((product) => counts.set(product.category, (counts.get(product.category) ?? 0) + 1));

// Live categories carry display order, visibility and parent (for subcategories).
export const categories = (live?.categories?.length ? live.categories : categoriesData).map((category, index) => ({
  ...category,
  name: decodeEntities(category.name),
  order: category.order ?? index,
  parent: category.parent ?? null,
  visibility: { retail: category.visibility?.retail !== false, wholesale: category.visibility?.wholesale !== false },
  products_count: counts.get(category.handle) ?? 0,
}));

/** True when the catalogue came from the database (so admin order and flags apply). */
export const isLiveCatalogue = Boolean(live?.products?.length);

export default products;
