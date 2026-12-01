// Order and enquiry validation. The server never trusts prices, titles or totals
// from the browser: every line is looked up in the catalogue and priced here.
// Keep the pricing rules in step with frontend/src/lib/pricing.js.
import { createHash, randomBytes } from 'node:crypto';

export const FREE_DELIVERY_FROM = 200;
export const DELIVERY_FEE = 15;
export const MAX_QUANTITY = 999;
export const MAX_LINES = 100;

export const EMIRATES = ['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Umm Al Quwain', 'Ras Al Khaimah', 'Fujairah'];
export const PAYMENT_METHODS = ['cash_on_delivery', 'bank_transfer'];
export const ENQUIRY_TYPES = ['contact', 'wholesale', 'customization', 'newsletter'];

const roundAED = (value) => Math.round(value * 100) / 100;
export const deliveryFor = (subtotal) => (subtotal > 0 && subtotal < FREE_DELIVERY_FROM ? DELIVERY_FEE : 0);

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
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const fail = (message, status) => {
  throw new InvalidRequest(message, status);
};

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

/**
 * Validates an order request and prices it from the catalogue.
 * Returns the order to save, or throws InvalidRequest with a message for the customer.
 */
export function buildOrder(body, findProduct, { idempotencyKey, now = new Date() } = {}) {
  if (!body || typeof body !== 'object') fail('Missing order details.');
  const { items, customer = {}, shippingAddress = {}, paymentMethod, notes, expectedTotal } = body;

  if (!Array.isArray(items) || items.length === 0) fail('Your cart is empty.');
  if (items.length > MAX_LINES) fail(`Please split orders with more than ${MAX_LINES} different products.`);

  const lines = new Map();
  for (const item of items) {
    const quantity = Number(item?.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) fail(`Quantities must be whole numbers from 1 to ${MAX_QUANTITY}.`);
    const product = typeof item?.handle === 'string' ? findProduct(item.handle) : null;
    if (!product) fail('One of the products in your cart is no longer available. Please review your cart.', 409);
    const already = lines.get(product.handle)?.quantity ?? 0;
    if (already + quantity > MAX_QUANTITY) fail(`Quantities must be whole numbers from 1 to ${MAX_QUANTITY}.`);
    lines.set(product.handle, {
      handle: product.handle,
      sku: product.sku ?? null,
      title: product.title,
      price: product.price,
      quantity: already + quantity,
      lineTotal: roundAED(product.price * (already + quantity)),
    });
  }

  const name = text(customer.name, { min: 2, max: 100 });
  if (!name) fail('Please enter your name.');
  if (!isEmail(customer.email)) fail('Please enter a valid email address.');
  if (!isUaePhone(customer.phone)) fail('Please enter a UAE phone number.');

  if (!EMIRATES.includes(shippingAddress.emirate)) fail('Please choose an emirate.');
  const address = text(shippingAddress.address, { min: 5, max: 300 });
  if (!address) fail('Please enter your street address.');
  const city = text(shippingAddress.city, { max: 100 });
  const building = text(shippingAddress.buildingVilla, { max: 200 });
  if (city === null || building === null) fail('Please check your delivery address.');

  const method = paymentMethod ?? 'cash_on_delivery';
  if (!PAYMENT_METHODS.includes(method)) fail('Please choose a payment method.');
  const cleanNotes = longText(notes, { max: 1000 });
  if (cleanNotes === null) fail('Order notes can be up to 1000 characters.');

  const orderItems = [...lines.values()];
  const subtotal = roundAED(orderItems.reduce((sum, line) => sum + line.lineTotal, 0));
  const deliveryFee = deliveryFor(subtotal);
  const totalAmount = roundAED(subtotal + deliveryFee);

  // The customer saw a total before submitting; if the catalogue changed since, ask them to check.
  if (expectedTotal != null && Math.abs(Number(expectedTotal) - totalAmount) > 0.009) {
    fail(`Prices have changed since you loaded the page. The new total is AED ${totalAmount.toFixed(2)}. Please review your cart and place the order again.`, 409);
  }

  return {
    orderId: newOrderId(idempotencyKey, now),
    items: orderItems,
    customer: { name, email: customer.email.trim().toLowerCase(), phone: String(customer.phone).trim() },
    shippingAddress: { emirate: shippingAddress.emirate, city: city || shippingAddress.emirate, address, buildingVilla: building },
    paymentMethod: method,
    paymentStatus: 'pending',
    orderStatus: 'received',
    subtotal,
    deliveryFee,
    vatIncluded: roundAED(totalAmount - totalAmount / 1.05),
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
