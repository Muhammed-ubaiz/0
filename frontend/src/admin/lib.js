// Shared helpers for the admin dashboard: API calls, formatting, CSV, and the metric
// definitions every page uses (so "revenue" means the same thing everywhere).
import { uploadToStorage } from './firebaseAdmin';

/** Uploads one image to Firebase Storage and returns its URL (the Storage rules check role, type and size). */
export async function uploadImage(user, file, folder) {
  return uploadToStorage(file, folder);
}

export const aed = (value) =>
  `AED ${Number(value || 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const aedShort = (value) => {
  const n = Number(value || 0);
  return n >= 10000 ? `AED ${(n / 1000).toLocaleString('en-AE', { maximumFractionDigits: 1 })}k` : aed(n);
};
// Short chart-axis labels: AED 0, AED 250, AED 2.5k, AED 1.2M.
export const axisAed = (value) => {
  const n = Number(value || 0);
  if (n >= 1e6) return `AED ${+(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `AED ${+(n / 1e3).toFixed(1)}k`;
  return `AED ${Math.round(n)}`;
};
export const number = (value) => Number(value || 0).toLocaleString('en-AE');
export const dateTime = (value) => (value ? new Date(value).toLocaleString('en-AE', { dateStyle: 'medium', timeStyle: 'short' }) : '–');
export const date = (value) => (value ? new Date(value).toLocaleDateString('en-AE', { dateStyle: 'medium' }) : '–');

// ---- Orders and revenue --------------------------------------------------------------

// The same status rules the order API enforces.
export { ORDER_STATUSES, NEXT_STATUS } from './shared/orderRules';
export const statusLabel = (status) => ({ in_progress: 'In progress', delivery_failed: 'Delivery failed', cash_on_delivery: 'Cash on delivery', bank_transfer: 'Bank transfer' })[status] ?? String(status ?? '').replace(/^\w/, (c) => c.toUpperCase());

/**
 * Revenue: the total of orders that were not cancelled or returned (goods, minus coupon
 * discounts, plus delivery; VAT included). Pending orders count, since cash on delivery
 * is collected later. This one definition is used on every page and in exports.
 */
export const countsAsRevenue = (order) => !['cancelled', 'returned'].includes(order.orderStatus);
export const revenueOf = (orders) => Math.round(orders.filter(countsAsRevenue).reduce((sum, order) => sum + (order.totalAmount || 0), 0) * 100) / 100;
/**
 * A real sale for the dashboard and reports: placed on or after the sales launch date
 * (Settings → Store), and not marked as a test order. Orders before launch stay in the
 * database and on the Orders page; they are only left out of the figures.
 */
export const isRealSale = (order, salesStart) => order.test !== true && (!salesStart || String(order.createdAt ?? '').slice(0, 10) >= salesStart);
const round2 = (n) => Math.round(n * 100) / 100;
const sum = (list, pick) => round2(list.reduce((total, item) => total + (Number(pick(item)) || 0), 0));
export const SHIP_WAITING = ['confirmed', 'processing', 'packed'];

/**
 * The sales figures every page shares, from real orders only. Cancelled orders don't count.
 *   gross      goods sold (before coupons, without delivery)
 *   discounts  coupon discounts
 *   delivery   delivery charges
 *   refunds    totals of returned orders and refunded payments
 *   net        gross − discounts + delivery − refunds (equals revenueOf)
 *   completed  value of delivered orders (sales that are finished)
 */
export function salesSummary(orders) {
  const placed = orders.filter((order) => order.orderStatus !== 'cancelled');
  const refunded = placed.filter((order) => order.orderStatus === 'returned' || order.paymentStatus === 'refunded');
  const gross = sum(placed, (o) => o.subtotal ?? o.totalAmount);
  const discounts = sum(placed, (o) => o.discount);
  const delivery = sum(placed, (o) => o.deliveryFee);
  const refunds = sum(refunded, (o) => o.totalAmount);
  const counted = orders.filter(countsAsRevenue);
  const net = round2(gross - discounts + delivery - refunds);
  const delivered = orders.filter((o) => o.orderStatus === 'delivered');
  return {
    gross, discounts, delivery, refunds, net,
    orders: orders.length,
    counted: counted.length,
    average: counted.length ? round2(revenueOf(counted) / counted.length) : 0,
    completed: sum(delivered, (o) => o.totalAmount),
    completedCount: delivered.length,
    cancelled: orders.filter((o) => o.orderStatus === 'cancelled').length,
    pending: orders.filter((o) => o.orderStatus === 'pending').length,
    pendingPayments: orders.filter((o) => countsAsRevenue(o) && (o.paymentStatus ?? 'pending') === 'pending'),
    units: placed.filter(countsAsRevenue).reduce((total, o) => total + (o.items ?? []).reduce((n, line) => n + (line.quantity || 0), 0), 0),
  };
}

/** The same number of days just before a range, for growth comparisons. */
export function previousRange(from, to) {
  const start = new Date(`${from}T00:00:00`);
  const days = Math.round((new Date(`${to}T00:00:00`) - start) / 86400000) + 1;
  const prevEnd = new Date(start);
  prevEnd.setDate(prevEnd.getDate() - 1);
  const prevStart = new Date(prevEnd);
  prevStart.setDate(prevStart.getDate() - (days - 1));
  return { from: dayKey(prevStart), to: dayKey(prevEnd) };
}

/** Change from the previous value, in percent; null when there is nothing to compare with. */
export const growth = (current, previous) => (previous > 0 ? Math.round(((current - previous) / previous) * 1000) / 10 : null);

/** Payment events (paid, failed, refunded) recorded in order histories, newest first. */
export function paymentEvents(orders) {
  return orders
    .flatMap((order) => (order.statusHistory ?? []).filter((entry) => entry.payment).map((entry) => ({ order, status: entry.payment, at: entry.at, by: entry.by, reference: entry.note })))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

export const orderChannel = (order) => order.channel ?? (order.items?.some((line) => line.mode === 'wholesale') ? 'wholesale' : 'retail');

/** Revenue split by line type: each line's own total, so mixed orders are divided correctly. */
export function channelSales(orders) {
  const result = { retail: 0, wholesale: 0 };
  orders.filter(countsAsRevenue).forEach((order) =>
    (order.items ?? []).forEach((line) => (result[line.mode === 'wholesale' ? 'wholesale' : 'retail'] += line.lineTotal || 0)),
  );
  return { retail: Math.round(result.retail * 100) / 100, wholesale: Math.round(result.wholesale * 100) / 100 };
}

export const inRange = (iso, from, to) => {
  if (!iso) return false;
  const day = iso.slice(0, 10);
  return (!from || day >= from) && (!to || day <= to);
};

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Revenue buckets for a chart: by day, ISO week, month or year, across the date range. */
export function salesSeries(orders, period, from, to) {
  const start = new Date(`${from}T00:00:00`);
  const end = new Date(`${to}T00:00:00`);
  const keyOf = (d) => {
    if (period === 'year') return String(d.getFullYear());
    if (period === 'month') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    if (period === 'week') {
      const monday = new Date(d);
      monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      return dayKey(monday);
    }
    return dayKey(d);
  };
  const label = (key) => {
    if (period === 'year') return key;
    if (period === 'month') return new Date(`${key}-01T00:00:00`).toLocaleDateString('en-AE', { month: 'short', year: '2-digit' });
    return new Date(`${key}T00:00:00`).toLocaleDateString('en-AE', { day: 'numeric', month: 'short' });
  };
  const buckets = new Map();
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const key = keyOf(d);
    if (!buckets.has(key)) buckets.set(key, { key, label: label(key), revenue: 0, orders: 0, retail: 0, wholesale: 0 });
  }
  orders.filter(countsAsRevenue).forEach((order) => {
    const bucket = buckets.get(keyOf(new Date(order.createdAt)));
    if (!bucket) return;
    bucket.revenue += order.totalAmount || 0;
    bucket.orders += 1;
    (order.items ?? []).forEach((line) => (bucket[line.mode === 'wholesale' ? 'wholesale' : 'retail'] += line.lineTotal || 0));
  });
  return [...buckets.values()];
}

export function topProducts(orders, limit = 10) {
  const map = new Map();
  orders.filter(countsAsRevenue).forEach((order) =>
    (order.items ?? []).forEach((line) => {
      const row = map.get(line.handle) ?? { handle: line.handle, title: line.title, sku: line.sku, quantity: 0, revenue: 0 };
      row.quantity += line.quantity;
      row.revenue += line.lineTotal || 0;
      map.set(line.handle, row);
    }),
  );
  return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, limit);
}

export const stockState = (product) =>
  product.stock == null ? 'untracked' : product.stock === 0 ? 'out' : product.stock <= (product.lowStockThreshold ?? 10) ? 'low' : 'ok';

export const isoDay = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return dayKey(d);
};

// ---- CSV -------------------------------------------------------------------------------

const cell = (value) => {
  const text = value == null ? '' : String(value);
  // A leading = + - @ would run as a formula in Excel; prefix it so the text stays text.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function downloadCsv(filename, rows, columns) {
  const lines = [columns.map((column) => cell(column.label)).join(','), ...rows.map((row) => columns.map((column) => cell(column.value(row))).join(','))];
  const blob = new Blob([`\ufeff${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A small RFC 4180 parser: quoted fields, escaped quotes and line breaks inside quotes. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  const source = text.replace(/^\ufeff/, '');
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += char;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header = [], ...body] = rows.filter((line) => line.some((value) => value.trim()));
  const keys = header.map((name) => name.trim());
  return body.map((line) => Object.fromEntries(keys.map((key, index) => [key, (line[index] ?? '').trim()])));
}

// Chart colours for retail and wholesale (checked for colour-blind separation).
export const SERIES = { retail: '#005cb9', wholesale: '#f47230' };

// What each queued email is, in the words staff use.
export const EMAIL_TYPES = {
  welcome: 'Welcome',
  order_confirmation: 'Order confirmation',
  admin_new_order: 'New order (staff)',
  status_confirmed: 'Order confirmed',
  status_processing: 'Order processing',
  status_packed: 'Order packed',
  status_shipped: 'Order shipped',
  status_delivered: 'Order delivered',
  status_cancelled: 'Order cancelled',
  status_returned: 'Order returned',
  status_delivery_failed: 'Delivery failed',
  invoice: 'Invoice',
  enquiry_admin: 'Enquiry (staff)',
  wholesale_approved: 'Wholesale approved',
  wholesale_rejected: 'Wholesale not approved',
};
