// Sales channels and options on the website. A product is sold in the retail store, on the
// wholesale page, or both, at independent prices. The rules are in productData.js, which the
// order server uses too.
import { channelOf, findVariant, formatAED, isInStock, unitPrice, variantId, variantsOf, wholesaleMoq } from './productData.js';

export { channelOf, findVariant, unitPrice, variantId, variantsOf, wholesaleMoq };

export const sellsRetail = (product) => channelOf(product) !== 'wholesale';
export const sellsWholesale = (product) => channelOf(product) !== 'retail' && product?.wholesale?.available !== false;

/** Wholesale-only: never shown or sold in the retail store. */
export const isWholesale = (product) => !sellsRetail(product);

/** How a product is bought when no mode is given: retail if it can be, otherwise wholesale. */
export const defaultMode = (product) => (sellsRetail(product) ? 'retail' : 'wholesale');

export const hasVariants = (product) => variantsOf(product).length > 0;

/** The lowest retail price and whether options differ in price, for "From AED …" on cards. */
export function retailPriceRange(product) {
  const prices = variantsOf(product).map((variant) => unitPrice(product, 'retail', 1, variant)).filter((price) => price !== null);
  if (!prices.length) return { from: unitPrice(product, 'retail'), to: unitPrice(product, 'retail'), varies: false };
  return { from: Math.min(...prices), to: Math.max(...prices), varies: new Set(prices).size > 1 };
}

/** The lowest price a product can be bought for in its own store, for lists, sorting and filters; null when it has none. */
export const startingPrice = (product) => (defaultMode(product) === 'retail' ? retailPriceRange(product).from : unitPrice(product, 'wholesale', wholesaleMoq(product)));

/** "AED 27.00", or "From AED 27.00" when the options have different prices. */
export const priceText = (product) => `${defaultMode(product) === 'retail' && retailPriceRange(product).varies ? 'From ' : ''}${formatAED(startingPrice(product))}`;

/** Public stock flags for a product record, without the stock numbers themselves. */
export function withoutStock({ stock, lowStockThreshold, ...product }) { // eslint-disable-line no-unused-vars
  const in_stock = isInStock({ ...product, stock });
  if (!product.variants?.length) return { ...product, in_stock };
  // The product's own stock counts only for options without their own.
  const own = isInStock({ stock, in_stock: product.in_stock !== false || stock != null });
  const variants = product.variants.map(({ stock: left, ...variant }) => ({ ...variant, in_stock: left == null || left === '' ? own : Number(left) > 0 }));
  return { ...product, variants, in_stock: variants.some((variant) => variant.in_stock) };
}
