import { decodeEntities } from '../lib/text';
import productsData from './products.json';
import categoriesData from './categories.json';

// vite.config.js leaves repeated fields out of the bundle; they are rebuilt here.
// Titles from the Shopify export can also contain "&amp;" and similar entities.
export const products = productsData.map((product) => {
  const title = decodeEntities(product.title);
  return {
    ...product,
    id: product.id ?? product.handle,
    title,
    image: product.image ?? product.images?.[0] ?? '',
    currency: 'AED',
    description: decodeEntities(
      product.description ?? `${title}. Premium food-grade packaging solution by Ideal Pack, designed for restaurants, catering, cafes, and household food storage across UAE.`,
    ),
  };
});

export const categories = categoriesData.map((category) => ({ ...category, name: decodeEntities(category.name) }));

export default products;
