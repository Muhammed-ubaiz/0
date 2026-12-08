// Order and payment status rules, shared by the backend admin API and the dashboard's
// Firestore API. Keep in step with frontend/src/admin/shared/orderRules.js.

export const ORDER_STATUSES = ['pending', 'confirmed', 'processing', 'packed', 'shipped', 'delivery_failed', 'delivered', 'cancelled', 'returned'];
export const NEXT_STATUS = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['packed', 'cancelled'],
  packed: ['shipped', 'cancelled'],
  shipped: ['delivered', 'delivery_failed', 'returned'],
  // A delivery attempt that failed: send it out again, or return or cancel it.
  delivery_failed: ['shipped', 'returned', 'cancelled'],
  delivered: ['returned'],
  cancelled: [],
  returned: [],
};

export const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded'];
// Which payment status can follow which. A refund is final.
export const PAYMENT_NEXT = { pending: ['paid', 'failed'], failed: ['pending', 'paid'], paid: ['refunded'], refunded: [] };
// Payments staff can record by hand. An online payment is confirmed only by its provider.
export const OFFLINE_METHODS = ['cash_on_delivery', 'bank_transfer'];

/** Why an order can't move from `current` to `next`, or null when it can. */
export function statusProblem(current, next) {
  if (!ORDER_STATUSES.includes(next)) return { message: 'Unknown order status.', status: 400 };
  if (!(NEXT_STATUS[current] ?? []).includes(next)) return { message: `An order that is ${current} can't be marked ${next}.`, status: 409 };
  return null;
}

/**
 * Why a payment can't be recorded, or null when it can. "Paid" needs proof: a bank transfer
 * needs its reference; cash on delivery is collected at delivery, so the order must be
 * delivered (now or in the same change) or a receipt number given.
 */
export function paymentProblem({ method, current = 'pending', next, reference = '', orderStatus }) {
  if (!PAYMENT_STATUSES.includes(next)) return { message: 'Unknown payment status.', status: 400 };
  if (!OFFLINE_METHODS.includes(method)) return { message: 'Online payments can only be confirmed by the payment provider.', status: 409 };
  if (!(PAYMENT_NEXT[current] ?? []).includes(next)) return { message: `A payment that is ${current} can't be marked ${next}.`, status: 409 };
  if (next === 'paid' && method === 'bank_transfer' && !reference) return { message: 'Enter the bank transfer reference to mark it paid.', status: 400 };
  if (next === 'paid' && method === 'cash_on_delivery' && !reference && orderStatus !== 'delivered') {
    return { message: 'Cash on delivery is collected at delivery: mark the order delivered first, or enter the receipt number.', status: 400 };
  }
  return null;
}
