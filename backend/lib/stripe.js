// Card payments with Stripe Checkout (Stripe's hosted payment page). Off until STRIPE_SECRET_KEY is
// set. The website never sees card numbers: the customer pays on Stripe's page, and Stripe tells
// this server the result through a signed webhook (POST /api/webhooks/stripe), which is the only
// thing that marks an order paid. Each webhook becomes the neutral event of lib/payments.js, so it
// is applied once (paymentEvents) and its amount must equal the order total.
import Stripe from 'stripe';
import { parseEvent } from './payments.js';
import { moveStock } from './product.js';
import { toFils } from './productData.js';

export const PROVIDER = 'stripe';
// Stripe allows 30 minutes to 24 hours. The order's stock stays reserved until then.
const SESSION_MINUTES = 35;

/**
 * The Stripe client, or null when STRIPE_SECRET_KEY isn't set. STRIPE_API_BASE (development and
 * tests only, e.g. stripe-mock at http://127.0.0.1:12111) sends the API calls to a local server.
 */
export function createStripe(env = process.env) {
  const key = (env.STRIPE_SECRET_KEY ?? '').trim();
  if (!key) return null;
  const local = env.NODE_ENV !== 'production' && env.STRIPE_API_BASE ? new URL(env.STRIPE_API_BASE) : null;
  return new Stripe(key, { maxNetworkRetries: local ? 0 : 2, timeout: 20000, ...(local ? { host: local.hostname, port: Number(local.port), protocol: local.protocol.replace(':', '') } : {}) });
}

const money = (amount) => toFils(amount);
const aed = (name, fils, quantity = 1) => ({ price_data: { currency: 'aed', unit_amount: fils, product_data: { name: String(name).slice(0, 250) } }, quantity });

/**
 * What the customer sees on Stripe's page: one line per product, delivery and VAT added on top,
 * in fils (AED × 100). When those lines can't add up to the order total exactly (a coupon, or a
 * rounding difference), one line with the whole order instead. Either way the
 * amount charged is the order's own total, worked out on the server from the catalogue.
 */
export function lineItems(order) {
  const total = money(order.totalAmount);
  const lines = order.items.map((line) => aed(line.title, money(line.price), line.quantity));
  if (order.deliveryFee > 0) lines.push(aed('Delivery', money(order.deliveryFee)));
  if (order.pricesIncludeVat === false && order.vatIncluded > 0) lines.push(aed(`VAT (${order.vatRate}%)`, money(order.vatIncluded)));
  const sum = lines.reduce((fils, line) => fils + line.price_data.unit_amount * line.quantity, 0);
  const exact = !(order.discount > 0) && sum === total;
  return exact ? lines : [aed(`Ideal Pack order ${order.orderId}`, total)];
}

/** The Checkout Session for an order just saved with paymentMethod 'card'. */
export function sessionParams(order, { frontendUrl, now = new Date() }) {
  const id = encodeURIComponent(order.orderId);
  return {
    mode: 'payment',
    line_items: lineItems(order),
    customer_email: order.customer.email,
    client_reference_id: order.orderId,
    metadata: { orderId: order.orderId },
    payment_intent_data: { metadata: { orderId: order.orderId } },
    success_url: `${frontendUrl}/order-confirmation/${id}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${frontendUrl}/checkout?payment=cancelled&order=${id}`,
    expires_at: Math.floor(now.getTime() / 1000) + SESSION_MINUTES * 60,
  };
}

const RESULT = {
  'checkout.session.completed': (session) => (session.payment_status === 'paid' ? 'payment.succeeded' : null), // unpaid: a delayed method, its result comes later
  'checkout.session.async_payment_succeeded': () => 'payment.succeeded',
  'checkout.session.async_payment_failed': () => 'payment.failed',
  'checkout.session.expired': () => 'payment.failed',
};

/** A verified Stripe event as the neutral payment event, or null for events that change nothing. */
export function stripeEvent(event) {
  const session = event?.data?.object;
  const type = RESULT[event?.type]?.(session ?? {});
  if (!type) return null;
  const intent = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
  return parseEvent({
    id: event.id,
    type,
    orderId: session.metadata?.orderId || session.client_reference_id,
    amount: Number(session.amount_total) / 100,
    currency: session.currency,
    reference: intent || session.id,
  });
}

/**
 * A card order that won't be paid (session expired, payment failed, or the session couldn't be
 * created): cancel it and put its reserved stock back, once. Returns the order fields to change,
 * or {} when the order has already moved on (staff confirmed it, or it was cancelled before).
 */
export async function releaseUnpaid(tx, order, { at, note }) {
  if ((order.orderStatus ?? 'pending') !== 'pending' || order.restocked) return {};
  const lines = (order.items ?? []).filter((line) => line.stockTracked);
  const handles = [...new Set(lines.map((line) => line.handle))];
  const products = await Promise.all(handles.map((handle) => tx.get('products', handle)));
  handles.forEach((handle, i) => {
    const back = products[i] ? moveStock(products[i], lines.filter((line) => line.handle === handle), 1) : null;
    if (!back?.patch) return;
    tx.update('products', handle, { ...back.patch, updatedAt: at });
    back.moves.forEach(({ sku, before, after }) => {
      tx.create('inventoryMovements', `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, { handle, sku, change: after - before, before, after, reason: note, ref: order.orderId, at, by: 'payments' });
    });
  });
  return { orderStatus: 'cancelled', restocked: true, statusHistory: [...(order.statusHistory ?? []), { status: 'cancelled', at, by: 'payments', note }] };
}

/** The payment page link of a card order still waiting for payment, for a repeated submit. */
export function openCheckout(order, now = new Date()) {
  if (order?.paymentMethod !== 'card' || order.paymentStatus !== 'pending' || (order.orderStatus ?? 'pending') !== 'pending') return {};
  if (!order.checkoutUrl || !(new Date(order.checkoutExpiresAt) > now)) return {};
  return { url: order.checkoutUrl, orderId: order.orderId };
}
