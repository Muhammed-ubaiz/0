// Sales channels. A product is sold in the retail store, on the wholesale page, or both,
// at independent prices. Older records without a `channel` are wholesale-only when their
// name says "Wholesale" or "Bulk". Keep in step with backend/lib/product.js.
const LEGACY_WHOLESALE = /\b(wholesale|bulk)\b/i;
const CHANNELS = ['retail', 'wholesale', 'both'];

export const channelOf = (product) =>
  CHANNELS.includes(product?.channel) ? product.channel : LEGACY_WHOLESALE.test(product?.title ?? '') ? 'wholesale' : 'retail';

export const sellsRetail = (product) => channelOf(product) !== 'wholesale';
export const sellsWholesale = (product) => channelOf(product) !== 'retail' && product?.wholesale?.available !== false;

/** Wholesale-only: never shown or sold in the retail store. */
export const isWholesale = (product) => !sellsRetail(product);

/** How a product is bought when no mode is given: retail if it can be, otherwise wholesale. */
export const defaultMode = (product) => (sellsRetail(product) ? 'retail' : 'wholesale');

export const wholesaleMoq = (product) => Math.max(1, Number(product?.wholesale?.moq) || 1);

/** The unit price for a mode and quantity; wholesale uses the best quantity tier reached. */
export function unitPrice(product, mode, quantity = 1, variant = null) {
  if (mode !== 'wholesale') return Number(variant?.price) > 0 ? Number(variant.price) : product.price;
  const base = product.wholesale?.price ?? product.price;
  const tiers = [...(product.wholesale?.tiers ?? [])].sort((a, b) => b.minQty - a.minQty);
  return tiers.find((tier) => quantity >= tier.minQty)?.price ?? base;
}

// ---- Variants (sizes, colours, packs) ---------------------------------------------------
// The options set on the admin product form. The ID comes from the name, the same way as in
// backend/lib/product.js. `in_stock` is worked out when the catalogue loads (data/runtime.js).
export const variantId = (name) =>
  String(name ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);

export const variantsOf = (product) =>
  (Array.isArray(product?.variants) ? product.variants : []).map((variant) => ({ ...variant, id: variantId(variant?.name) })).filter((variant) => variant.id);

export const hasVariants = (product) => variantsOf(product).length > 0;
export const findVariant = (product, id) => (id ? variantsOf(product).find((variant) => variant.id === id) ?? null : null);

/** The lowest retail price and whether options differ in price, for "From AED …" on cards. */
export function retailPriceRange(product) {
  const prices = variantsOf(product).map((variant) => unitPrice(product, 'retail', 1, variant));
  if (!prices.length) return { from: product.price, varies: false };
  return { from: Math.min(...prices), varies: new Set(prices).size > 1 };
}

/** Public stock flags for a product record, without the stock numbers themselves. */
export function withoutStock({ stock, lowStockThreshold, ...product }) { // eslint-disable-line no-unused-vars
  const has = (left, otherwise) => (left == null || left === '' ? otherwise : Number(left) > 0);
  const own = has(stock, product.in_stock !== false || stock != null);
  if (!product.variants?.length) return product;
  // The product's own flag doesn't count for options that have their own stock.
  const variants = product.variants.map(({ stock: left, ...variant }) => ({ ...variant, in_stock: has(left, own) }));
  return { ...product, variants, in_stock: variants.some((variant) => variant.in_stock) };
}
