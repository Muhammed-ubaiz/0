// What order statuses and payments mean to a customer, shared by the account pages.
import { categoryName, getProduct } from '../../lib/catalog';

export const STATUS = {
  pending: 'Order placed',
  confirmed: 'Confirmed',
  processing: 'Processing',
  packed: 'Packed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  delivery_failed: 'Delivery attempt failed',
  cancelled: 'Cancelled',
  returned: 'Returned',
};

export const STATUS_TONE = {
  delivered: 'bg-[#e9f7ef] text-success',
  cancelled: 'bg-[#fdecee] text-red',
  returned: 'bg-[#fdecee] text-red',
  delivery_failed: 'bg-[#fdecee] text-red',
  pending: 'bg-[#fff4dc] text-[#8a5a00]',
};

export const PAYMENT = { cash_on_delivery: 'Cash on delivery', bank_transfer: 'Bank transfer', card: 'Card (Stripe)' };
export const PAYMENT_STATUS = { paid: 'Paid', refunded: 'Refunded', pending: 'Not paid yet', failed: 'Payment failed' };

// The order list's tabs. The order system has no separate "out for delivery" status: an order
// on its way is "Shipped".
export const FILTERS = [
  { key: 'all', label: 'All orders', match: () => true },
  { key: 'processing', label: 'Processing', match: (s) => ['pending', 'processing', 'packed'].includes(s) },
  { key: 'confirmed', label: 'Confirmed', match: (s) => s === 'confirmed' },
  { key: 'shipped', label: 'Shipped', match: (s) => s === 'shipped' || s === 'delivery_failed' },
  { key: 'delivered', label: 'Delivered', match: (s) => s === 'delivered' },
  { key: 'cancelled', label: 'Cancelled', match: (s) => s === 'cancelled' || s === 'returned' },
];

/** Still on its way to the customer. */
export const isOpen = (status) => !['delivered', 'cancelled', 'returned'].includes(status);
/** The team can still stop it before it leaves the warehouse. */
export const canCancel = (status) => ['pending', 'confirmed'].includes(status);

export const when = (iso, time = false) => (iso ? new Date(iso).toLocaleString('en-AE', time ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }) : '');
export const addressLine = (a = {}) => [a.buildingVilla, a.address, a.city, a.emirate].filter(Boolean).join(', ');
export const itemCount = (order) => order.items.reduce((sum, line) => sum + line.quantity, 0);

/** The catalogue's photo and category for an order line (the order itself keeps title, SKU and price). */
export function lineInfo(line) {
  const product = getProduct(line.handle);
  return { product, image: product?.image ?? '', category: product ? categoryName(product.category) : '' };
}

/** Up to two initials for the avatar, from the name or else the email. */
export const initialsOf = (name, email) => (name || email || '').split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('');

/** "1 item" or "3 items". */
export const itemsLabel = (order) => `${itemCount(order)} ${itemCount(order) === 1 ? 'item' : 'items'}`;
