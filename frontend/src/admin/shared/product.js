// Copy of backend/lib/product.js (browser version). Keep the two in step.
// The product shape shared by the store, the admin API and checkout. Older records
// (the original Shopify import) are read through normalize(), so no migration is needed:
//   channel: 'retail' | 'wholesale' | 'both'  (old records: from "Wholesale"/"Bulk" in the name)
//   price / compare_at_price: retail selling price and the regular price when on sale
//   wholesale: { price, moq, cartonQty, unitsPerCarton, tiers[], quote, available }
//   stock: number of units, or null when stock isn't tracked
import { decodeEntities } from '../../lib/text';

const LEGACY_WHOLESALE = /\b(wholesale|bulk)\b/i;
export const CHANNELS = ['retail', 'wholesale', 'both'];
export const STATUSES = ['active', 'draft', 'archived'];

const num = (value, fallback = null) => (value === '' || value == null || Number.isNaN(Number(value)) ? fallback : Number(value));

export function normalizeProduct(raw) {
  const title = decodeEntities(raw.title ?? '');
  const channel = CHANNELS.includes(raw.channel) ? raw.channel : LEGACY_WHOLESALE.test(title) ? 'wholesale' : 'retail';
  const stock = num(raw.stock);
  const images = Array.isArray(raw.images) && raw.images.length ? raw.images : raw.image ? [raw.image] : [];
  const wholesale = raw.wholesale ?? {};
  return {
    ...raw,
    handle: raw.handle ?? raw.id,
    title,
    description: decodeEntities(raw.description ?? ''),
    channel,
    status: STATUSES.includes(raw.status) ? raw.status : 'active',
    price: num(raw.price, 0),
    compare_at_price: num(raw.compare_at_price),
    images,
    image: images[0] ?? '',
    stock,
    lowStockThreshold: num(raw.lowStockThreshold, 10),
    // Untracked stock keeps the stored flag (the original catalogue is all in stock).
    in_stock: stock == null ? raw.in_stock !== false : stock > 0,
    wholesale: {
      price: num(wholesale.price),
      moq: Math.max(1, num(wholesale.moq, 1)),
      cartonQty: num(wholesale.cartonQty),
      unitsPerCarton: num(wholesale.unitsPerCarton),
      tiers: Array.isArray(wholesale.tiers) ? wholesale.tiers.filter((tier) => tier.minQty > 0 && tier.price > 0).sort((a, b) => a.minQty - b.minQty) : [],
      quote: wholesale.quote !== false,
      available: wholesale.available !== false,
    },
    flags: { featured: Boolean(raw.flags?.featured), bestSeller: Boolean(raw.flags?.bestSeller), newArrival: Boolean(raw.flags?.newArrival) },
  };
}

export const sellsRetail = (product) => product.channel === 'retail' || product.channel === 'both';
export const sellsWholesale = (product) => (product.channel === 'wholesale' || product.channel === 'both') && product.wholesale?.available !== false;

/** The price per unit for a mode and quantity; wholesale uses the best quantity tier reached. */
export function unitPrice(product, mode, quantity) {
  if (mode !== 'wholesale') return product.price;
  const base = product.wholesale?.price ?? product.price;
  const tier = [...(product.wholesale?.tiers ?? [])].reverse().find((item) => quantity >= item.minQty);
  return tier ? tier.price : base;
}

/** What the public website receives: active products only, without internal stock numbers. */
export function publicProduct(product) {
  const { stock, lowStockThreshold, costPrice, ...rest } = product; // eslint-disable-line no-unused-vars
  return rest;
}

export function normalizeCategory(raw, index = 0) {
  return {
    ...raw,
    handle: raw.handle ?? raw.id,
    name: decodeEntities(raw.name ?? ''),
    description: raw.description ?? '',
    image: raw.image ?? '',
    parent: raw.parent || null,
    order: num(raw.order, index),
    active: raw.active !== false,
    visibility: { retail: raw.visibility?.retail !== false, wholesale: raw.visibility?.wholesale !== false },
    featured: Boolean(raw.featured),
  };
}

/**
 * Bulk price change: the fields to update when a product's prices move by `percent`
 * (for example 10 or -5), or null when the product has no price of that kind.
 *   target 'retail':    selling price, and the regular price when on sale (so the sale % holds)
 *   target 'wholesale': wholesale price and every quantity tier
 * Prices are rounded to fils and never fall below AED 0.01.
 */
export function repricePatch(product, percent, target) {
  const scale = (value) => (value == null ? value : Math.max(0.01, Math.round(Number(value) * (1 + percent / 100) * 100) / 100));
  if (target === 'retail') {
    if (!sellsRetail(product) || product.price == null) return null;
    return { price: scale(product.price), compare_at_price: product.compare_at_price == null ? null : scale(product.compare_at_price) };
  }
  if (target === 'wholesale') {
    const wholesale = product.wholesale;
    if (!wholesale || wholesale.price == null) return null;
    const next = { ...wholesale, price: scale(wholesale.price), tiers: (wholesale.tiers ?? []).map((tier) => ({ ...tier, price: scale(tier.price) })) };
    // Wholesale-only products keep their wholesale price in `price` for older code paths.
    return product.channel === 'wholesale' ? { wholesale: next, price: next.price } : { wholesale: next };
  }
  return null;
}
