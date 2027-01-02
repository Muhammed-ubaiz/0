// Card payments, ready for a UAE gateway (for example Network International, Telr, PayTabs or
// Stripe). Nothing here is switched on: the webhook route answers 404 until a provider and its
// webhook secret are configured, and the website never handles card numbers. The gateway's own
// hosted page takes the card; it tells this server the result through a signed webhook.
//
// A gateway adapter turns the provider's webhook into one neutral event:
//   { id, type: 'payment.succeeded' | 'payment.failed' | 'payment.refunded', orderId, amount, currency, reference }
// and signs nothing itself: the signature check below uses the provider's shared secret.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { PAYMENT_NEXT } from './orderRules.js';
import { toFils } from './productData.js';

export class PaymentError extends Error {
  constructor(message, status = 400, code = 'payment_error') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const EVENT_STATUS = { 'payment.succeeded': 'paid', 'payment.failed': 'failed', 'payment.refunded': 'refunded' };

/**
 * Checks a webhook signature of the form "t=<unix seconds>,v1=<hex HMAC-SHA256 of `${t}.${rawBody}`>".
 * Old timestamps are refused, so a captured webhook can't be replayed later.
 */
export function verifySignature({ secret, rawBody, header, now = Date.now(), toleranceSeconds = 300 }) {
  if (!secret) throw new PaymentError('Payments are not set up.', 404, 'not_configured');
  if (typeof rawBody !== 'string') throw new PaymentError('Missing body.', 400);
  const parts = Object.fromEntries(String(header ?? '').split(',').map((part) => part.split('=').map((value) => value.trim())).filter((pair) => pair.length === 2));
  const timestamp = Number(parts.t);
  if (!Number.isInteger(timestamp) || !/^[0-9a-f]{64}$/i.test(parts.v1 ?? '')) throw new PaymentError('Invalid signature.', 401, 'bad_signature');
  if (Math.abs(now / 1000 - timestamp) > toleranceSeconds) throw new PaymentError('Signature too old.', 401, 'bad_signature');
  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest();
  const given = Buffer.from(parts.v1, 'hex');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new PaymentError('Invalid signature.', 401, 'bad_signature');
}

/** The neutral event, checked field by field. */
export function parseEvent(body) {
  const id = typeof body?.id === 'string' ? body.id.trim() : '';
  const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : '';
  const amount = Number(body?.amount);
  if (!/^[\w.:-]{6,120}$/.test(id)) throw new PaymentError('Invalid event id.');
  if (!EVENT_STATUS[body?.type]) throw new PaymentError('Unknown event type.');
  if (!/^[\w-]{4,60}$/.test(orderId)) throw new PaymentError('Invalid order id.');
  if (!Number.isFinite(amount) || amount <= 0) throw new PaymentError('Invalid amount.');
  const currency = typeof body?.currency === 'string' ? body.currency.trim().toUpperCase() : '';
  const reference = typeof body?.reference === 'string' ? body.reference.trim().slice(0, 120) : '';
  return { id, type: body.type, orderId, amount, currency, reference };
}

/**
 * What the event changes on the order, or null when it changes nothing (already in that state).
 * The amount is never trusted: it must equal the order total, in the order's currency.
 */
export function paymentUpdate(order, event, { provider, now = new Date() } = {}) {
  if (!order) throw new PaymentError('Unknown order.', 404, 'unknown_order');
  if (event.currency !== (order.currency ?? 'AED')) throw new PaymentError('Currency does not match the order.', 409, 'amount_mismatch');
  if (toFils(event.amount) !== toFils(order.totalAmount)) throw new PaymentError('Amount does not match the order.', 409, 'amount_mismatch');
  const current = order.paymentStatus ?? 'pending';
  const next = EVENT_STATUS[event.type];
  if (current === next) return null;
  if (!(PAYMENT_NEXT[current] ?? []).includes(next)) throw new PaymentError(`A ${current} order can't become ${next}.`, 409, 'bad_transition');
  const at = now.toISOString();
  return { paymentStatus: next, paymentProvider: provider, paymentReference: event.reference || order.paymentReference || '', ...(next === 'paid' ? { paidAt: at } : {}), updatedAt: at };
}

/**
 * Applies one webhook event exactly once. Gateways resend webhooks, so every event id is recorded
 * in the same transaction as the order change: a second delivery is answered without changes.
 */
// `onApply(tx, order, patch)`: more order changes in the same transaction when the payment status
// changes (lib/stripe.js cancels an unpaid card order and puts its stock back).
export async function applyPaymentEvent(store, event, { provider, now = new Date(), onApply } = {}) {
  const key = `${provider}-${event.id}`.replace(/[/\s]/g, '_');
  return store.transaction(async (tx) => {
    if (await tx.get('paymentEvents', key)) return { duplicate: true, applied: false };
    const order = await tx.get('orders', event.orderId);
    const patch = paymentUpdate(order, event, { provider, now });
    const extra = patch && onApply ? await onApply(tx, order, patch) : {};
    tx.set('paymentEvents', key, { provider, eventId: event.id, type: event.type, orderId: event.orderId, amount: event.amount, currency: event.currency, applied: Boolean(patch), receivedAt: now.toISOString() });
    if (patch) tx.update('orders', event.orderId, { ...patch, ...extra });
    return { duplicate: false, applied: Boolean(patch), paymentStatus: patch?.paymentStatus ?? order.paymentStatus, order: patch ? { ...order, ...patch, ...extra } : order };
  });
}
