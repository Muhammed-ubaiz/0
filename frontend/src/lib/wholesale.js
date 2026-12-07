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
export function unitPrice(product, mode, quantity = 1) {
  if (mode !== 'wholesale') return product.price;
  const base = product.wholesale?.price ?? product.price;
  const tiers = [...(product.wholesale?.tiers ?? [])].sort((a, b) => b.minQty - a.minQty);
  return tiers.find((tier) => quantity >= tier.minQty)?.price ?? base;
}
