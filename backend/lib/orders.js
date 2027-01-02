// Order and enquiry validation. The server never trusts prices, titles or totals
// from the browser: every line is looked up in the catalogue and priced here.
// Keep the pricing rules in step with frontend/src/lib/pricing.js.
import { createHash, randomBytes } from 'node:crypto';
import { findVariant, isValidPrice, lineTotal, roundAED, sumLines, unitPrice, variantsOf, vatOn } from './productData.js';

export const FREE_DELIVERY_FROM = 200;
export const DELIVERY_FEE = 15;
export const MAX_QUANTITY = 999;
export const MAX_LINES = 100;

export const EMIRATES = ['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Umm Al Quwain', 'Ras Al Khaimah', 'Fujairah'];
export const PAYMENT_METHODS = ['cash_on_delivery', 'bank_transfer', 'card'];
export const ENQUIRY_TYPES = ['contact', 'wholesale', 'customization', 'newsletter'];

export const DEFAULT_DELIVERY = { fee: DELIVERY_FEE, freeFrom: FREE_DELIVERY_FROM };
export const deliveryFor = (subtotal, delivery = DEFAULT_DELIVERY) => (subtotal > 0 && subtotal < delivery.freeFrom ? delivery.fee : 0);

// VAT from the admin settings (Settings → Store → Delivery and tax). `base` is goods after
// coupon plus delivery. Prices that include VAT: the total stays the same and the VAT inside
// it is shown. Prices without VAT: VAT is added on top. Same rule as frontend/src/lib/pricing.js.
export const DEFAULT_TAX = { vatRate: 5, pricesInclude: true };
export const taxFor = (base, tax = DEFAULT_TAX) => vatOn(base, Number.isFinite(Number(tax?.vatRate)) ? tax.vatRate : DEFAULT_TAX.vatRate, tax?.pricesInclude);

// Records from before sales channels existed have no `channel`: they sell as retail.
const canSell = (product, mode) =>
  mode === 'wholesale'
    ? ['wholesale', 'both'].includes(product.channel) && product.wholesale?.available !== false
    : !product.channel || product.channel === 'retail' || product.channel === 'both';

/**
 * Checks a coupon against the priced lines. Returns the discount in AED, or throws
 * with a message the customer can understand. `used` is the coupon's redemption count;
 * `customerUses` is how many times this customer has used it (per-customer limit).
 */
export function couponDiscount(coupon, lines, subtotal, { now = new Date(), findProduct, customerUses = 0 } = {}) {
  const invalid = (message) => fail(message, 422);
  if (!coupon || coupon.missing) invalid('This coupon code is not valid.');
  if (!coupon.active) invalid('This coupon is no longer available.');
  const iso = now.toISOString();
  if (coupon.startsAt && iso < coupon.startsAt) invalid('This coupon is not active yet.');
  if (coupon.endsAt && iso > coupon.endsAt) invalid('This coupon has expired.');
  if (coupon.usageLimit && (coupon.used ?? 0) >= coupon.usageLimit) invalid('This coupon has reached its usage limit.');
  if (coupon.perCustomerLimit && customerUses >= coupon.perCustomerLimit) invalid(coupon.perCustomerLimit === 1 ? 'You’ve already used this coupon.' : `You’ve already used this coupon ${coupon.perCustomerLimit} times, the most allowed.`);
  if (subtotal < (coupon.minOrder ?? 0)) invalid(`This coupon needs a minimum order of AED ${Number(coupon.minOrder).toFixed(2)}.`);

  const eligible = lines.filter((line) => {
    if (coupon.channel !== 'both' && coupon.channel !== line.mode) return false;
    if (coupon.products?.length && !coupon.products.includes(line.handle)) return false;
    if (coupon.categories?.length && !coupon.categories.includes(findProduct?.(line.handle)?.category)) return false;
    return true;
  });
  const base = sumLines(eligible.map((line) => ({ price: line.lineTotal, quantity: 1 })));
  if (!base) invalid('This coupon does not apply to the products in your cart.');

  let discount = coupon.type === 'percent' ? (base * coupon.value) / 100 : coupon.value;
  if (coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount);
  return roundAED(Math.min(discount, base));
}

/**
 * Per-customer coupon use is counted under each way we know the customer: their account
 * (when signed in) and the email on the order. Record ids are hashed so they hold no email.
 */
export function redemptionIds(code, { uid, email } = {}) {
  const keys = [uid && `uid:${uid}`, typeof email === 'string' && email.trim() && `email:${email.trim().toLowerCase()}`].filter(Boolean);
  return keys.map((key) => `${code}__${createHash('sha256').update(key).digest('hex').slice(0, 32)}`);
}

export function isUaePhone(value) {
  const digits = String(value ?? '').replace(/[\s\-().]/g, '');
  return /^(?:\+971|00971|0)(?:5[024568]\d{7}|[234679]\d{7})$/.test(digits);
}

export const isEmail = (value) => /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)*\.[a-z]{2,}$/i.test(String(value ?? '').trim()) && String(value).length <= 254;

/** Trimmed text, or null when it is missing, too short or too long. */
function text(value, { min = 0, max }) {
  if (value == null) return min === 0 ? '' : null;
  if (typeof value !== 'string') return null;
  const clean = value.trim().replace(/\s+/g, ' ');
  return clean.length >= min && clean.length <= max ? clean : null;
}

/** Multi-line text (notes, messages): keeps line breaks. */
function longText(value, { min = 0, max }) {
  if (value == null) return min === 0 ? '' : null;
  if (typeof value !== 'string') return null;
  const clean = value.trim();
  return clean.length >= min && clean.length <= max ? clean : null;
}

class InvalidRequest extends Error {
  // `code` lets the website react (for example 'prices_changed': load the new prices).
  constructor(message, status = 400, code) {
    super(message);
    this.status = status;
    if (code) this.code = code;
  }
}

const fail = (message, status, code) => {
  throw new InvalidRequest(message, status, code);
};

const counted = (stock) => stock != null && stock !== '' && !Number.isNaN(Number(stock));
/**
 * Marked out of stock where stock isn't counted. Counted stock is checked when the order is
 * saved, in the same transaction that takes it (moveStock), so two buyers can't share the last one.
 */
function markedSoldOut(product, variant) {
  if (counted(variant?.stock) || counted(product.stock)) return false;
  return variant && 'in_stock' in variant ? variant.in_stock === false : product.in_stock === false;
}

/**
 * A new order number. With an idempotency key the number is derived from it,
 * so a repeated submit maps to the same order instead of creating a second one.
 */
export function newOrderId(idempotencyKey, now = new Date()) {
  const date = now.toISOString().slice(2, 10).replace(/-/g, '');
  const suffix = idempotencyKey
    ? createHash('sha256').update(String(idempotencyKey)).digest('hex').slice(0, 10)
    : randomBytes(5).toString('hex');
  return `IP-${date}-${suffix.toUpperCase()}`;
}

function cleanAddress(value, kind) {
  if (!value || typeof value !== 'object' || !EMIRATES.includes(value.emirate)) fail(kind === 'billing' ? 'Please choose an emirate for your billing address.' : 'Please choose an emirate.');
  const address = text(value.address, { min: 5, max: 300 });
  if (!address) fail(kind === 'billing' ? 'Please enter the street of your billing address.' : 'Please enter your street address.');
  const city = text(value.city, { max: 100 });
  const building = text(value.buildingVilla, { max: 200 });
  if (city === null || building === null) fail(`Please check your ${kind} address.`);
  return { emirate: value.emirate, city: city || value.emirate, address, buildingVilla: building };
}

/**
 * Validates an order request and prices it from the catalogue.
 * Returns the order to save, or throws InvalidRequest with a message for the customer.
 */
// `paymentMethods`: the methods switched on in the admin settings (all by default).
export function buildOrder(body, findProduct, { idempotencyKey, now = new Date(), delivery = DEFAULT_DELIVERY, coupon = null, couponUses = 0, paymentMethods = PAYMENT_METHODS, tax = DEFAULT_TAX, minOrder = 0 } = {}) {
  if (!body || typeof body !== 'object') fail('Missing order details.');
  const { items, customer = {}, shippingAddress = {}, billingAddress, paymentMethod, notes, expectedTotal } = body;

  if (!Array.isArray(items) || items.length === 0) fail('Your cart is empty.');
  if (items.length > MAX_LINES) fail(`Please split orders with more than ${MAX_LINES} different products.`);

  const lines = new Map();
  for (const item of items) {
    const quantity = Number(item?.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) fail(`Quantities must be whole numbers from 1 to ${MAX_QUANTITY}.`);
    const product = typeof item?.handle === 'string' ? findProduct(item.handle) : null;
    if (!product || (product.status && product.status !== 'active')) fail('One of the products in your cart is no longer available. Please review your cart.', 409);
    // Older carts send no mode: a wholesale-only product is a wholesale line, everything else retail.
    const mode = item.mode === 'wholesale' || (item.mode == null && product.channel === 'wholesale') ? 'wholesale' : 'retail';
    if (!canSell(product, mode)) fail(`${product.title} is not sold ${mode === 'wholesale' ? 'wholesale' : 'in the retail store'}. Please review your cart.`, 409);
    const variant = findVariant(product, item.variant);
    if (!variant && (item.variant || variantsOf(product).length)) fail(`Please choose an option for ${product.title}.`, 409);
    if (markedSoldOut(product, variant)) fail(`${product.title}${variant ? ` (${variant.name})` : ''} is out of stock. Please remove it from your cart.`, 409, 'out_of_stock');
    const key = `${product.handle}:${mode}${variant ? `:${variant.id}` : ''}`;
    const total = (lines.get(key)?.quantity ?? 0) + quantity;
    if (total > MAX_QUANTITY) fail(`Quantities must be whole numbers from 1 to ${MAX_QUANTITY}.`);
    lines.set(key, { product, mode, variant, quantity: total });
  }

  const priced = [...lines.values()].map(({ product, mode, variant, quantity }) => {
    const moq = mode === 'wholesale' ? (product.wholesale?.moq ?? 1) : 1;
    if (quantity < moq) fail(`${product.title} has a minimum order of ${moq} packs.`);
    const price = unitPrice(product, mode, quantity, variant);
    if (!isValidPrice(price)) fail(`${product.title} has no valid price right now. Please contact us to order it.`, 409);
    // The option is part of the title, so emails, invoices and the admin all show it.
    const chosen = variant ? { title: `${product.title} (${variant.name})`, variantId: variant.id, variant: variant.name } : { title: product.title };
    return { handle: product.handle, sku: variant?.sku || product.sku || null, ...chosen, mode, price, quantity, lineTotal: lineTotal(price, quantity) };
  });

  const name = text(customer.name, { min: 2, max: 100 });
  if (!name) fail('Please enter your name.');
  if (!isEmail(customer.email)) fail('Please enter a valid email address.');
  if (!isUaePhone(customer.phone)) fail('Please enter a UAE phone number.');

  const deliverTo = cleanAddress(shippingAddress, 'delivery');
  // Only when it differs from the delivery address.
  const billTo = billingAddress == null ? null : { name: text(billingAddress.name, { max: 120 }) || name, ...cleanAddress(billingAddress, 'billing') };

  const method = paymentMethod ?? 'cash_on_delivery';
  if (!PAYMENT_METHODS.includes(method)) fail('Please choose a payment method.');
  if (!paymentMethods.includes(method)) fail('That payment method is not available right now. Please choose another.');
  const cleanNotes = longText(notes, { max: 1000 });
  if (cleanNotes === null) fail('Order notes can be up to 1000 characters.');

  const orderItems = priced;
  const subtotal = sumLines(orderItems);
  // The store's minimum order (admin settings), on the goods total before coupons and delivery.
  if (minOrder > 0 && subtotal < minOrder) fail(`The minimum order is AED ${Number(minOrder).toFixed(2)}. Add AED ${(minOrder - subtotal).toFixed(2)} more to place your order.`);
  const discount = coupon ? couponDiscount(coupon, orderItems, subtotal, { now, findProduct, customerUses: couponUses }) : 0;
  // Delivery is judged on the goods total before any coupon.
  const deliveryFee = deliveryFor(subtotal, delivery);
  const vat = taxFor(roundAED(subtotal - discount + deliveryFee), tax);
  const totalAmount = vat.total;
  const channel = orderItems.every((line) => line.mode === 'wholesale') ? 'wholesale' : orderItems.some((line) => line.mode === 'wholesale') ? 'mixed' : 'retail';

  // The customer saw a total before submitting; if the catalogue changed since, ask them to check.
  if (expectedTotal != null && Math.abs(Number(expectedTotal) - totalAmount) > 0.009) {
    fail(`Prices have changed since you loaded the page. The new total is AED ${totalAmount.toFixed(2)}. Please review your cart and place the order again.`, 409, 'prices_changed');
  }

  return {
    orderId: newOrderId(idempotencyKey, now),
    items: orderItems,
    customer: { name, email: customer.email.trim().toLowerCase(), phone: String(customer.phone).trim() },
    shippingAddress: deliverTo,
    ...(billTo ? { billingAddress: billTo } : {}),
    paymentMethod: method,
    paymentStatus: 'pending',
    orderStatus: 'pending',
    channel,
    subtotal,
    discount,
    coupon: coupon ? coupon.code : null,
    deliveryFee,
    // The VAT inside totalAmount (whether prices included it or it was added on top).
    vatIncluded: vat.vat,
    vatRate: vat.rate,
    pricesIncludeVat: vat.included,
    totalAmount,
    currency: 'AED',
    notes: cleanNotes,
    createdAt: now.toISOString(),
  };
}

export function buildEnquiry(body, { now = new Date() } = {}) {
  if (!body || typeof body !== 'object') fail('Missing message details.');
  const type = body.type ?? 'contact';
  if (!ENQUIRY_TYPES.includes(type)) fail('Please choose a topic.');

  // Newsletter sign-ups only need an email address.
  if (type === 'newsletter') {
    if (!isEmail(body.email)) fail('Please enter a valid email address.');
    return {
      id: `NEWS-${now.toISOString().slice(2, 10).replace(/-/g, '')}-${randomBytes(4).toString('hex').toUpperCase()}`,
      type,
      email: body.email.trim().toLowerCase(),
      createdAt: now.toISOString(),
    };
  }

  const name = text(body.name, { min: 2, max: 100 });
  if (!name) fail('Please enter your name.');
  if (!isEmail(body.email)) fail('Please enter a valid email address.');
  if (!isUaePhone(body.phone)) fail('Please enter a UAE phone number.');
  const message = longText(body.message, { min: 5, max: 2000 });
  if (!message) fail('Please write a message of up to 2000 characters.');
  const business = text(body.details?.business, { max: 200 });
  if (business === null) fail('Business name can be up to 200 characters.');

  return {
    id: `INQ-${now.toISOString().slice(2, 10).replace(/-/g, '')}-${randomBytes(4).toString('hex').toUpperCase()}`,
    type,
    name,
    email: body.email.trim().toLowerCase(),
    phone: String(body.phone).trim(),
    message,
    details: { business },
    createdAt: now.toISOString(),
  };
}

export { InvalidRequest };
