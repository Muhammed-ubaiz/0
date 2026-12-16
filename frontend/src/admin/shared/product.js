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
    in_stock: availability(raw, stock, raw.variants),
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

// ---- Variants (sizes, colours, packs) -------------------------------------------------
// Set on the product form, each with an optional SKU, retail price and stock. A variant without
// its own price or stock uses the product's. Wholesale prices and tiers are always the product's.
// The ID comes from the name; frontend/src/lib/wholesale.js works it out the same way.
export const variantId = (name) =>
  String(name ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);

export const variantsOf = (product) =>
  (Array.isArray(product?.variants) ? product.variants : []).map((variant) => ({ ...variant, id: variantId(variant?.name) })).filter((variant) => variant.id);

export const findVariant = (product, id) => (id ? variantsOf(product).find((variant) => variant.id === id) ?? null : null);

const inStock = (stock, fallback) => (stock == null ? fallback : stock > 0);
/** Whether anything of the product can be bought, with variants taken into account. */
function availability(product, stock, variants) {
  const own = inStock(stock, stock === undefined || stock === null ? product.in_stock !== false : false);
  return variants?.length ? variants.some((variant) => inStock(variant.stock, own)) : own;
}

/**
 * Takes order lines out of stock (direction -1) or puts them back (+1). Every line of the product
 * is handled together, so a product ordered twice (two sizes, or retail and wholesale) is counted
 * right. Returns { patch, moves } for the product record, `patch` null when nothing is tracked, or
 * { short: { title, left } } when there isn't enough.
 */
export function moveStock(product, lines, direction) {
  let stock = num(product.stock);
  const variants = (product.variants ?? []).map((variant) => ({ ...variant }));
  const moves = [];
  for (const line of lines) {
    const variant = line.variantId ? variants.find((item) => variantId(item.name) === line.variantId) : null;
    const own = variant && num(variant.stock) != null;
    const before = own ? num(variant.stock) : stock;
    if (before == null) continue; // stock isn't tracked
    const after = before + direction * line.quantity;
    if (after < 0) return { short: { title: line.title ?? product.title, left: before } };
    if (own) variant.stock = after;
    else stock = after;
    moves.push({ line, sku: line.sku ?? product.sku ?? '', before, after });
  }
  if (!moves.length) return { patch: null, moves };
  return {
    patch: { ...(num(product.stock) == null ? {} : { stock }), ...(variants.length ? { variants } : {}), in_stock: availability({ ...product, in_stock: true }, stock, variants) },
    moves,
  };
}

export const sellsRetail = (product) => product.channel === 'retail' || product.channel === 'both';
export const sellsWholesale = (product) => (product.channel === 'wholesale' || product.channel === 'both') && product.wholesale?.available !== false;

/** The price per unit for a mode and quantity; wholesale uses the best quantity tier reached. */
export function unitPrice(product, mode, quantity, variant = null) {
  if (mode !== 'wholesale') return Number(variant?.price) > 0 ? Number(variant.price) : product.price;
  const base = product.wholesale?.price ?? product.price;
  const tier = [...(product.wholesale?.tiers ?? [])].reverse().find((item) => quantity >= item.minQty);
  return tier ? tier.price : base;
}

/** What the public website receives: active products only, without internal stock numbers. */
export function publicProduct(product) {
  const { stock, lowStockThreshold, costPrice, ...rest } = product; // eslint-disable-line no-unused-vars
  const own = inStock(stock, product.in_stock !== false);
  if (rest.variants?.length) rest.variants = rest.variants.map(({ stock: left, ...variant }) => ({ ...variant, in_stock: inStock(left, own) }));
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
    return {
      price: scale(product.price),
      compare_at_price: product.compare_at_price == null ? null : scale(product.compare_at_price),
      ...(product.variants?.length ? { variants: product.variants.map((variant) => (Number(variant.price) > 0 ? { ...variant, price: scale(variant.price) } : variant)) } : {}),
    };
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
