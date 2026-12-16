// Order pricing rules shared by the cart, the drawer and checkout.
// backend/lib/orders.js applies the same rules on the server; keep the two in step.

import { defaultMode, findVariant, hasVariants, sellsRetail, sellsWholesale, unitPrice } from './wholesale.js';

// Defaults; the admin dashboard's delivery settings replace them when the store loads (configureDelivery).
export let FREE_DELIVERY_FROM = 200; // AED
export let DELIVERY_FEE = 15; // AED, below the free-delivery threshold
export const MAX_QUANTITY = 999; // per line

export function configureDelivery(delivery) {
  if (Number.isFinite(delivery?.freeFrom)) FREE_DELIVERY_FROM = delivery.freeFrom;
  if (Number.isFinite(delivery?.fee)) DELIVERY_FEE = delivery.fee;
}

export const deliveryFor = (subtotal) => (subtotal > 0 && subtotal < FREE_DELIVERY_FROM ? DELIVERY_FEE : 0);

// The store's minimum order on the goods total (admin settings); 0 = none.
export let MIN_ORDER = 0;
export function configureMinOrder(value) {
  MIN_ORDER = Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0;
}

// VAT from the admin settings (configureTax): 5%, included in prices, until they load.
export let TAX = { vatRate: 5, pricesInclude: true };
export function configureTax(tax) {
  if (!tax) return;
  TAX = { vatRate: Number.isFinite(Number(tax.vatRate)) ? Math.max(0, Number(tax.vatRate)) : TAX.vatRate, pricesInclude: tax.pricesInclude !== false };
}

/**
 * `base` is goods after coupon plus delivery. Prices that include VAT: the total stays the same
 * and the VAT inside it is shown. Prices without VAT: VAT is added on top. Same rule as taxFor in
 * backend/lib/orders.js, so the total shown is the total the server charges.
 */
export function taxFor(base, tax = TAX) {
  const rate = tax.vatRate / 100;
  if (tax.pricesInclude === false) {
    const vat = Math.round(base * rate * 100) / 100;
    return { vat, total: Math.round((base + vat) * 100) / 100, rate: tax.vatRate, included: false };
  }
  return { vat: Math.round((base - base / (1 + rate)) * 100) / 100, total: Math.round(base * 100) / 100, rate: tax.vatRate, included: true };
}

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
 * and once per size or colour, so lines are keyed by handle, mode and variant; the price
 * follows the mode, the variant and the quantity tiers.
 */
export const lineKey = (handle, mode, variant) => `${handle}:${mode}${variant ? `:${variant}` : ''}`;

export const cartLine = (product, quantity, mode = defaultMode(product), variant = null) => ({
  ...savedProduct(product),
  key: lineKey(product.handle, mode, variant?.id),
  mode,
  ...(variant ? { variant: variant.id, variantName: variant.name } : {}),
  quantity,
  price: unitPrice(product, mode, quantity, variant),
  in_stock: (variant ?? product).in_stock !== false,
});

/** What the order server needs for each line: it works out every price itself. */
export const orderLines = (cart) => cart.map(({ handle, quantity, mode, variant }) => ({ handle, quantity, mode, ...(variant ? { variant } : {}) }));

/** Identifies the exact contents of a cart, so a coupon checked for one cart isn't used on another. */
export const cartKeyOf = (cart) => cart.map((item) => `${item.key}:${item.quantity}`).join('|');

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
    const variant = findVariant(product, item.variant);
    // The option was removed, or options were added since: it has to be chosen again.
    if (!variant && (item.variant || hasVariants(product))) continue;
    const key = lineKey(product.handle, mode, variant?.id);
    const already = lines.get(key)?.quantity ?? 0;
    lines.set(key, cartLine(product, Math.min(MAX_QUANTITY, already + quantity), mode, variant));
  }
  return [...lines.values()];
}

/** Totals for the cart; a coupon discount (checked by the server) comes off before delivery is added. */
export function totalsFor(cart, discount = 0) {
  const subtotal = roundAED(cart.reduce((sum, item) => sum + item.price * item.quantity, 0));
  const delivery = deliveryFor(subtotal);
  const off = roundAED(Math.min(discount, subtotal));
  const vat = taxFor(roundAED(subtotal - off + delivery));
  return {
    subtotal,
    discount: off,
    delivery,
    vat: vat.vat,
    vatRate: vat.rate,
    pricesIncludeVat: vat.included,
    total: vat.total,
    items: cart.reduce((sum, item) => sum + item.quantity, 0),
    toFreeDelivery: roundAED(Math.max(0, FREE_DELIVERY_FROM - subtotal)),
    minOrder: MIN_ORDER,
    toMinimum: roundAED(Math.max(0, MIN_ORDER - subtotal)),
  };
}
