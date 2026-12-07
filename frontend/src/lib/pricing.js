// Order pricing rules shared by the cart, the drawer and checkout.
// backend/lib/orders.js applies the same rules on the server; keep the two in step.

import { defaultMode, sellsRetail, sellsWholesale, unitPrice } from './wholesale.js';

// Defaults; the admin dashboard's delivery settings replace them when the store loads (configureDelivery).
export let FREE_DELIVERY_FROM = 200; // AED
export let DELIVERY_FEE = 15; // AED, below the free-delivery threshold
export const MAX_QUANTITY = 999; // per line

export function configureDelivery(delivery) {
  if (Number.isFinite(delivery?.freeFrom)) FREE_DELIVERY_FROM = delivery.freeFrom;
  if (Number.isFinite(delivery?.fee)) DELIVERY_FEE = delivery.fee;
}

export const deliveryFor = (subtotal) => (subtotal > 0 && subtotal < FREE_DELIVERY_FROM ? DELIVERY_FEE : 0);

/** Rounds to fils so totals never show floating-point noise. */
export const roundAED = (value) => Math.round(value * 100) / 100;

/** A whole number from 1 to MAX_QUANTITY, or 0 when the value is not a usable quantity. */
export function cleanQuantity(value) {
  const number = Math.floor(Number(value));
  if (!Number.isFinite(number) || number < 1) return 0;
  return Math.min(MAX_QUANTITY, number);
}

/** The stored shape of a saved product, always built from catalogue data. */
export const savedProduct = (product) => ({
  id: product.id || product.handle,
  handle: product.handle,
  title: product.title,
  price: product.price,
  image: product.image || product.images?.[0] || '',
  category: product.category,
});

const canSell = (product, mode) => (mode === 'wholesale' ? sellsWholesale(product) : sellsRetail(product));

/**
 * A cart line. The same product can be in the cart twice, once retail and once wholesale,
 * so lines are keyed by handle and mode; the price follows the mode and quantity tiers.
 */
export const cartLine = (product, quantity, mode = defaultMode(product)) => ({
  ...savedProduct(product),
  key: `${product.handle}:${mode}`,
  mode,
  quantity,
  price: unitPrice(product, mode, quantity),
});

/**
 * Rebuilds a saved cart from the catalogue: unknown products are dropped,
 * prices and titles come from the catalogue, quantities are whole numbers
 * from 1 to MAX_QUANTITY, and repeated products are merged.
 */
export function cleanCart(saved, lookup) {
  if (!Array.isArray(saved)) return [];
  const lines = new Map();
  for (const item of saved) {
    const product = item && typeof item.handle === 'string' ? lookup(item.handle) : null;
    const quantity = cleanQuantity(item?.quantity);
    if (!product || !quantity) continue;
    const mode = item.mode === 'wholesale' || item.mode === 'retail' ? item.mode : defaultMode(product);
    if (!canSell(product, mode)) continue;
    const key = `${product.handle}:${mode}`;
    const already = lines.get(key)?.quantity ?? 0;
    lines.set(key, cartLine(product, Math.min(MAX_QUANTITY, already + quantity), mode));
  }
  return [...lines.values()];
}

/** Keeps saved wishlist entries that still exist, refreshed from the catalogue. */
export function cleanWishlist(saved, lookup) {
  if (!Array.isArray(saved)) return [];
  const seen = new Set();
  return saved.flatMap((item) => {
    const product = item && typeof item.handle === 'string' ? lookup(item.handle) : null;
    if (!product || seen.has(product.handle)) return [];
    seen.add(product.handle);
    return [savedProduct(product)];
  });
}

/** Totals for the cart; a coupon discount (checked by the server) comes off before delivery is added. */
export function totalsFor(cart, discount = 0) {
  const subtotal = roundAED(cart.reduce((sum, item) => sum + item.price * item.quantity, 0));
  const delivery = deliveryFor(subtotal);
  const off = roundAED(Math.min(discount, subtotal));
  return {
    subtotal,
    discount: off,
    delivery,
    total: roundAED(subtotal - off + delivery),
    items: cart.reduce((sum, item) => sum + item.quantity, 0),
    toFreeDelivery: roundAED(Math.max(0, FREE_DELIVERY_FROM - subtotal)),
  };
}
