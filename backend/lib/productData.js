// Product facts and price calculations, in one place for the website, the admin panel, the order
// server and the import scripts: pack quantity, size and capacity, prices, VAT and SKU checks.
//
// This file exists twice with exactly the same content, because the server and the website are
// deployed separately: backend/lib/productData.js and frontend/src/lib/productData.js.
// Change both; a test (backend/tests/product-data.test.mjs) fails when they differ.

// ---- Money ----------------------------------------------------------------------------

/** AED to whole fils, without floating-point surprises (1.005 is 101 fils, not 100). */
export const toFils = (value) => Math.round(Number((Number(value) * 100).toPrecision(12)));
export const roundAED = (value) => toFils(value) / 100;

/** A price customers can be charged: a real number above zero. */
export const isValidPrice = (value) => value !== '' && value !== null && typeof value !== 'boolean' && Number.isFinite(Number(value)) && toFils(value) > 0;

/** Price × quantity, worked out in fils. */
export const lineTotal = (price, quantity) => (toFils(price) * quantity) / 100;

/** The sum of order or cart lines ({ price, quantity }). */
export const sumLines = (lines) => lines.reduce((sum, line) => sum + toFils(line.price) * line.quantity, 0) / 100;

/** "AED 1,234.50"; "AED –" when there is no valid amount, never "AED 0.00" for a missing one. */
export function formatAED(value) {
  const amount = value === '' || value == null ? NaN : Number(value);
  if (!Number.isFinite(amount)) return 'AED –';
  return `AED ${roundAED(amount).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * VAT on `base` (goods after coupon, plus delivery), from the store's settings. Prices that include
 * VAT: the total stays the same and the VAT inside it is worked out. Prices without VAT: it is added once.
 */
export function vatOn(base, vatRate, pricesInclude) {
  const rate = Number.isFinite(Number(vatRate)) ? Math.max(0, Number(vatRate)) : 0;
  if (pricesInclude === false) {
    const vat = roundAED((base * rate) / 100);
    return { vat, total: roundAED(base + vat), rate, included: false };
  }
  return { vat: roundAED(base - (base * 100) / (100 + rate)), total: roundAED(base), rate, included: true };
}

/** The genuine original price, or null: it has to be a valid price above the selling price. */
export const originalPrice = (product) =>
  isValidPrice(product?.price) && isValidPrice(product?.compare_at_price) && toFils(product.compare_at_price) > toFils(product.price) ? Number(product.compare_at_price) : null;

/** Whole percent off, or 0. Never 100: nothing is free. */
export function discountPercent(product) {
  const was = originalPrice(product);
  return was ? Math.min(99, Math.round(((was - product.price) / was) * 100)) : 0;
}

// ---- Channels, options and unit prices ------------------------------------------------

// Records from before `channel` existed are wholesale when their name says so.
const LEGACY_WHOLESALE = /\b(wholesale|bulk)\b/i;
export const CHANNELS = ['retail', 'wholesale', 'both'];
export const channelOf = (product) => (CHANNELS.includes(product?.channel) ? product.channel : LEGACY_WHOLESALE.test(product?.title ?? '') ? 'wholesale' : 'retail');

/** A variant's ID, worked out from its name: "500 ml" is "500-ml". */
export const variantId = (name) =>
  String(name ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60);

export const variantsOf = (product) =>
  (Array.isArray(product?.variants) ? product.variants : []).map((variant) => ({ ...variant, id: variantId(variant?.name) })).filter((variant) => variant.id);

export const findVariant = (product, id) => (id ? variantsOf(product).find((variant) => variant.id === id) ?? null : null);

/**
 * The price of one unit, or null when the product has no valid price (then it can't be sold).
 * Retail: the variant's own price, otherwise the product's. Wholesale: the product's wholesale
 * price, or the price of the largest quantity tier reached.
 */
export function unitPrice(product, mode, quantity = 1, variant = null) {
  const valid = (...prices) => {
    const found = prices.find(isValidPrice);
    return found === undefined ? null : Number(found);
  };
  if (mode !== 'wholesale') return valid(variant?.price, product?.price);
  const tier = (product?.wholesale?.tiers ?? []).filter((item) => item.minQty > 0 && quantity >= item.minQty && isValidPrice(item.price)).sort((a, b) => b.minQty - a.minQty)[0];
  return valid(tier?.price, product?.wholesale?.price, product?.price);
}

/** Minimum wholesale order in packs: a whole number, 1 or more. */
export const wholesaleMoq = (product) => {
  const moq = Number(product?.wholesale?.moq);
  return Number.isInteger(moq) && moq > 0 ? moq : 1;
};

// ---- Private wholesale prices ---------------------------------------------------------
//
// Wholesale prices are only for approved wholesale accounts and staff, so they never sit in the
// public product record that anyone can read. They are kept in WHOLESALE_PRICES/{handle} instead:
//   price, compare_at_price  a wholesale-only product's own prices (its `price` is a wholesale price)
//   variantPrices            a wholesale-only product's option prices, by option name
//   wholesalePrice, tiers    `wholesale.price` and `wholesale.tiers` of any product
// The public record has those fields emptied and `wholesalePricesPrivate: true`, which marks
// it as safe for anyone outside staff to read.

export const WHOLESALE_PRICES = 'wholesalePrices';

const priceOrNull = (value) => (isValidPrice(value) ? Number(value) : null);

/** { public, prices }: the record anyone may read, and the wholesale prices (null when it has none). */
export function splitWholesalePrices(product) {
  const wholesaleOnly = channelOf(product) === 'wholesale';
  const wholesale = product?.wholesale && typeof product.wholesale === 'object' ? product.wholesale : null;
  const variants = Array.isArray(product?.variants) ? product.variants : null;
  const tiers = (Array.isArray(wholesale?.tiers) ? wholesale.tiers : []).filter((tier) => tier && isValidPrice(tier.price)).map((tier) => ({ ...tier, price: Number(tier.price) }));
  const variantPrices = {};
  if (wholesaleOnly) for (const option of variants ?? []) if (option?.name != null && isValidPrice(option.price)) variantPrices[option.name] = Number(option.price);

  const prices = {
    price: wholesaleOnly ? priceOrNull(product.price) : null,
    compare_at_price: wholesaleOnly ? priceOrNull(product.compare_at_price) : null,
    variantPrices,
    wholesalePrice: priceOrNull(wholesale?.price),
    tiers,
  };
  const hasPrices = prices.price != null || prices.compare_at_price != null || prices.wholesalePrice != null || tiers.length > 0 || Object.keys(variantPrices).length > 0;

  const open = { ...product, channel: channelOf(product), wholesalePricesPrivate: true };
  if (wholesaleOnly) {
    open.price = null;
    open.compare_at_price = null;
    if (variants) open.variants = variants.map((option) => ({ ...option, price: null }));
  }
  if (wholesale) open.wholesale = { ...wholesale, price: null, tiers: [] };
  return { public: open, prices: hasPrices ? prices : null };
}

/** The product with its private wholesale prices put back (staff, approved wholesale accounts, the order server). */
export function joinWholesalePrices(product, prices) {
  if (!product || !prices || typeof prices !== 'object') return product;
  const joined = { ...product };
  if (isValidPrice(prices.price)) joined.price = Number(prices.price);
  if (isValidPrice(prices.compare_at_price)) joined.compare_at_price = Number(prices.compare_at_price);
  const named = prices.variantPrices && typeof prices.variantPrices === 'object' ? prices.variantPrices : {};
  if (Array.isArray(product.variants) && Object.keys(named).length) {
    joined.variants = product.variants.map((option) => (isValidPrice(named[option?.name]) ? { ...option, price: Number(named[option.name]) } : option));
  }
  const tiers = Array.isArray(prices.tiers) ? prices.tiers.filter((tier) => tier && isValidPrice(tier.price)) : [];
  if (isValidPrice(prices.wholesalePrice) || tiers.length) {
    joined.wholesale = {
      ...(product.wholesale ?? {}),
      price: isValidPrice(prices.wholesalePrice) ? Number(prices.wholesalePrice) : (product.wholesale?.price ?? null),
      tiers: tiers.length ? tiers : (product.wholesale?.tiers ?? []),
    };
  }
  return joined;
}

// ---- Pack quantity --------------------------------------------------------------------

export const MAX_PACK = 100_000;
export const isPackQuantity = (value) => value !== '' && value !== null && typeof value !== 'boolean' && Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= MAX_PACK;

const NUMBER = '\\d{1,3}(?:,\\d{3})+(?![\\d,])|\\d+';
const LIST = `(?:${NUMBER})(?:\\s*(?:,|/|&|\\||-|–|\\bor\\b|\\band\\b|\\bto\\b)\\s*(?:${NUMBER}))*`;
const BEFORE = '(?<![\\d.,])'; // not the tail of another number, such as the 5 in 2.5
const PIECES = '(?:pcs?|pieces?|units?)\\b';
const COUNTS = [
  // "50 pcs", "[50 PCS]", "10Pieces", "1,000 pcs", "10,25,50 pcs", "2000 Units"
  new RegExp(`${BEFORE}(${LIST})\\s*[\\])]?\\s*-?\\s*${PIECES}`, 'gi'),
  // "Pack of 25", "Packs of 100", "Pack of [50 PCS]"
  new RegExp(`\\bpacks?\\s+of\\s*[[(]?\\s*(${LIST})(?!\\s*(?:ml|l|ltr|lit\\w*|oz|kg|g|gm|cm|mm|inch|rolls?|sheets?)\\b)`, 'gi'),
  // "300 Pack", "25-Pack". Not "5 Packs", which counts packs rather than what is in one.
  new RegExp(`${BEFORE}(${LIST})\\s*-?\\s*pack\\b(?!\\s+of\\b)`, 'gi'),
];

/** The numbers in "10,25,50", "10 / 25", "1,000". A model number before the count ("83120, 50 pcs") is left out. */
function readList(text) {
  const whole = text.trim();
  // A single number with thousands separators. Three or more groups could only be a list here.
  if (/^\d{1,3}(?:,\d{3})+$/.test(whole) && Number(whole.replace(/,/g, '')) <= MAX_PACK) return [Number(whole.replace(/,/g, ''))];
  const grouped = /[,]\s|\s[,]|[/&|–-]|[a-z]/i.test(whole);
  const numbers = (grouped ? whole.match(new RegExp(NUMBER, 'g')) : whole.split(',')).map((part) => Number(part.replace(/,/g, '')));
  const ascending = numbers.every((number, index) => !index || number > numbers[index - 1]);
  return ascending ? numbers : numbers.slice(-1);
}

/**
 * Every pack count a piece of text gives, smallest first: "available in 10,25,50 pcs" is [10, 25, 50].
 * Dimensions, weights and capacities are never counts. A count that is part of a multiplication
 * ("20pcs x 6 items") can't be trusted on its own, so the text gives none.
 */
export function packCounts(text) {
  const found = new Set();
  const source = String(text ?? '');
  for (const pattern of COUNTS) {
    for (const match of source.matchAll(pattern)) {
      const after = source.slice(match.index + match[0].length);
      const before = source.slice(0, match.index);
      if (/^[\s\])]*[x×*]\s*\d/i.test(after) || /\d\s*[x×*]\s*$/i.test(before)) return [];
      readList(match[1]).filter(isPackQuantity).forEach((count) => found.add(count));
    }
  }
  return [...found].sort((a, b) => a - b);
}

/**
 * How many pieces are in one pack: { pieces, options }.
 *   pieces:  the one verified number for what is being bought, or null when it isn't known
 *   options: the pack sizes to choose from, while none is chosen
 * Fields entered in the admin win. The product name is only read when those are empty, and only
 * trusted when it gives a single number.
 */
export function packOf(product, { variant = null, mode = 'retail' } = {}) {
  const one = (value) => ({ pieces: Number(value), options: [] });
  if (isPackQuantity(variant?.packQuantity)) return one(variant.packQuantity);
  if (mode !== 'wholesale') {
    const sizes = [...new Set(variantsOf(product).map((item) => item.packQuantity).filter(isPackQuantity).map(Number))].sort((a, b) => a - b);
    if (sizes.length === 1 && !variant && variantsOf(product).every((item) => isPackQuantity(item.packQuantity))) return one(sizes[0]);
    if (sizes.length) return { pieces: null, options: variant ? [] : sizes };
  }
  if (mode === 'wholesale' && isPackQuantity(product?.wholesale?.unitsPerCarton)) return one(product.wholesale.unitsPerCarton);
  if (isPackQuantity(product?.packQuantity)) return one(product.packQuantity);
  const named = packCounts(variant?.name);
  const counts = named.length === 1 ? named : packCounts(product?.title);
  return counts.length === 1 ? one(counts[0]) : { pieces: null, options: counts };
}

/** "10, 25 or 50 pcs", "1,000 pcs", or null. */
export function packLabel({ pieces, options }) {
  const text = (number) => number.toLocaleString('en-AE');
  if (pieces > 1) return `${text(pieces)} pcs`;
  if (options.length > 1) return `${options.slice(0, -1).map(text).join(', ')} or ${text(options.at(-1))} pcs`;
  return null;
}

/** Price ÷ pieces, or null when either is unknown or the result would show as AED 0.00. */
export function pricePerPiece(price, pieces) {
  if (!isValidPrice(price) || !isPackQuantity(pieces) || Number(pieces) < 2) return null;
  const each = roundAED(Number(price) / Number(pieces));
  return each > 0 ? each : null;
}

// ---- Size and capacity ------------------------------------------------------------------

const CAPACITY = /(?<![\d.,x×*])(\d+(?:\.\d+)?)\s?(ml|cc|ltrs?|litres?|liters?|l|oz)\b(?!\s*[x×*]\s*\d+\s*W\b)/gi;
const ML_PER = { ml: 1, cc: 1, oz: 29.57, l: 1000 };
const SIZE = /(?<![\d.])(\d+(?:\.\d+)?)\s?(?:cm|mm)?\s?[x×*]\s?(\d+(?:\.\d+)?)(?:\s?[x×*]\s?(\d+(?:\.\d+)?))?\s?(mm|cm|inch(?:es)?|in\b|")?(?![\d.]*\s*(?:pcs?|pieces?|items?|kg|g|gm|grams?)\b)/i;

const capacitiesIn = (text) => {
  const found = new Map();
  // "(1/2/4 oz)" offers several sizes; its last number is not the capacity.
  if (/\d\s*\/\s*\d+(?:\.\d+)?\s?(?:ml|l|oz)\b/i.test(text)) return [null, null];
  for (const [, amount, unit] of String(text ?? '').matchAll(CAPACITY)) {
    const kind = /^l/i.test(unit) ? 'l' : unit.toLowerCase();
    const ml = Number(amount) * ML_PER[kind];
    if (ml > 0) found.set(ml, { label: `${amount} ${kind === 'l' ? 'L' : kind}`, ml });
  }
  return [...found.values()];
};

const sizeIn = (text) => {
  const match = String(text ?? '').match(SIZE);
  return match ? match.slice(1, 4).filter(Boolean).join(' × ') + (match[4] ? ` ${match[4].toLowerCase()}` : '') : null;
};

/**
 * { capacity, capacityMl, size } of a product, or of the chosen variant. Each is null when the
 * name gives none, or several (a set of sizes, or options that differ).
 */
export function specsOf(product, variant = null) {
  const options = variantsOf(product);
  const own = capacitiesIn(variant?.name ?? '');
  const capacities = own.length ? own : options.some((item) => capacitiesIn(item.name).length) ? [] : capacitiesIn(product?.title ?? '');
  const capacity = capacities.length === 1 ? capacities[0] : null;
  const ownSize = sizeIn(variant?.name);
  const size = ownSize ?? (options.some((item) => sizeIn(item.name)) ? null : product?.size || sizeIn(product?.title));
  return { capacity: capacity?.label ?? null, capacityMl: capacity?.ml ?? null, size: size || null };
}

// ---- Stock and SKUs ---------------------------------------------------------------------

export const SKU = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;

/** Whether a product (or any of its options) can be bought. Stock null or empty = not tracked. */
export function isInStock(product) {
  const has = (stock, otherwise) => (stock == null || stock === '' ? otherwise : Number(stock) > 0);
  const own = has(product?.stock, product?.in_stock !== false);
  return product?.variants?.length ? product.variants.some((variant) => has(variant.stock, 'in_stock' in variant ? variant.in_stock !== false : own)) : own;
}

const skusOf = (product) => [product?.sku, ...(product?.variants ?? []).map((variant) => variant?.sku)].filter(Boolean).map((sku) => String(sku).toUpperCase());

/**
 * A message when a product uses another product's SKU, otherwise null. `before` is the saved version
 * being edited: SKUs it already had are let through, so old duplicates don't block other changes.
 */
export function skuConflict(product, others, before = null) {
  const kept = new Set(skusOf(before));
  const mine = skusOf(product).filter((sku) => !kept.has(sku));
  for (const other of others) {
    if (other.handle === product.handle || (before && other.handle === before.handle)) continue;
    const clash = skusOf(other).find((sku) => mine.includes(sku));
    if (clash) return `SKU ${clash} is already used by “${other.title}”. Each product needs its own SKU.`;
  }
  return null;
}

/**
 * Things worth checking on a product, in plain words. Nothing here blocks saving: these are
 * contradictions only a person can settle. Used on the admin form and in the catalogue audit.
 */
export function productWarnings(product) {
  const warnings = [];
  const add = (code, message) => warnings.push({ code, message });
  const counts = packCounts(product.title);
  const variants = variantsOf(product);
  const sized = variants.filter((variant) => isPackQuantity(variant.packQuantity));
  const trade = channelOf(product) === 'wholesale';
  const entered = trade ? product.wholesale?.unitsPerCarton : product.packQuantity;
  if (counts.length > 1 && !sized.length) add('pack-options', `The name offers several pack sizes (${counts.join(', ')}). Add each one as a variant with its own pack quantity and price.`);
  if (counts.length === 1 && isPackQuantity(entered) && Number(entered) !== counts[0]) add('pack-mismatch', `The name says ${counts[0]} pieces but the pack quantity is ${entered}.`);
  if (sized.length && sized.length < variants.length) add('variant-pack', 'Some variants have a pack quantity and others don’t.');
  if (variants.length && counts.length === 1 && sized.length && sized.some((variant) => Number(variant.packQuantity) !== counts[0])) add('pack-mismatch', `The name says ${counts[0]} pieces but the variants have other pack quantities.`);
  if (channelOf(product) === 'retail' && LEGACY_WHOLESALE.test(product.title ?? '')) add('channel', 'The name says wholesale or bulk, but it is sold in the retail store.');
  if (isValidPrice(product.compare_at_price) && isValidPrice(product.price) && !originalPrice(product)) add('original-price', 'The original price isn’t higher than the selling price, so no discount is shown.');
  return warnings;
}
