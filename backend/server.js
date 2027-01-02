import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getAccounts, verifyToken } from './lib/auth.js';
import { PaymentError, applyPaymentEvent, parseEvent, verifySignature } from './lib/payments.js';
import { InvalidRequest, buildEnquiry, buildOrder, couponDiscount, isEmail, newOrderId, redemptionIds } from './lib/orders.js';
import { ProfileError, buildBusinessProfile, isApprovedWholesale, wholesaleRequest, wholesaleStatus } from './lib/wholesale.js';
import { createAdminAuth } from './lib/adminAuth.js';
import { createCatalog } from './lib/catalog.js';
import { getRedis, redisStatus } from './lib/redis.js';
import { findVariant, moveStock, publicProduct, unitPrice } from './lib/product.js';
import { Conflict, DATA_DIR, createStore } from './lib/store.js';
import { PROVIDER as STRIPE, createStripe, openCheckout, releaseUnpaid, sessionParams, stripeEvent } from './lib/stripe.js';
import { createUploader } from './lib/uploads.js';
import { createTransport } from './lib/email/transports.js';
import { createNotifications } from './lib/notifications.js';
import { TOO_MANY, clientIp, createRateLimiter, identityLimits, normalizeEmail, normalizePhone, proxyHops, rateLimitMiddleware, securityHeaders } from './lib/security.js';
import { buildSitemap, siteUrl } from './lib/sitemap.js';
import { adminRouter } from './routes/admin.js';
import { authRouter } from './routes/auth.js';
import { connectDatabase } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 5000;
const isProduction = process.env.NODE_ENV === 'production';

// Only the store's own sites may call the API from a browser: FRONTEND_URL (the live website)
// plus any extra origins in CORS_ORIGINS (comma-separated, e.g. the www. address). Development
// also allows the local Vite servers; production never trusts localhost.
const DEV_ORIGINS = ['http://localhost:3000', 'http://localhost:5173', 'http://localhost:4173'];
const toOrigin = (value) => {
  try {
    return new URL(value.trim()).origin;
  } catch {
    return '';
  }
};
const configuredOrigins = [process.env.FRONTEND_URL, ...(process.env.CORS_ORIGINS || '').split(',')].filter((value) => value?.trim()).map(toOrigin).filter(Boolean);
const allowedOrigins = [...new Set([...configuredOrigins, ...(isProduction ? [] : DEV_ORIGINS)])];

// Settings production can't work without. Logged at start-up (the URL values themselves never).
if (isProduction) {
  const missing = [
    !process.env.DATABASE_URL && 'DATABASE_URL (PostgreSQL)',
    !process.env.JWT_ACCESS_SECRET && 'JWT_ACCESS_SECRET (sign-in)',
    !configuredOrigins.length && 'FRONTEND_URL (the website allowed to call this API)',
  ].filter(Boolean);
  if (missing.length) console.error(`[Config] Missing for production: ${missing.join(', ')}. See backend/.env.example.`);
  if (process.env.TRUST_PROXY_HOPS === undefined && !process.env.K_SERVICE) console.warn('[Config] TRUST_PROXY_HOPS is not set: behind a hosting proxy every visitor would share one rate limit. Usually 1 (see .env.example).');
}

// Never trust X-Forwarded-For as a whole: the client address is worked out from a fixed number of
// trusted proxy hops instead (lib/security.js). req.ip is not used anywhere.
const PROXY_HOPS = proxyHops();
app.set('trust proxy', false);
app.disable('x-powered-by');
app.use((req, res, next) => {
  req.clientIp = clientIp(req, PROXY_HOPS);
  next();
});
app.use(
  cors({
    origin: (origin, done) => done(null, !origin || allowedOrigins.includes(origin)),
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Auth-Refresh'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    // The sign-in cookie (routes/auth.js) is sent only to the origins listed above.
    credentials: true,
  }),
);
app.use(securityHeaders);
// Stripe signs the exact bytes it sends: its webhook gets the raw body (express.json skips a body already read).
app.post('/api/webhooks/stripe', express.raw({ type: 'application/json', limit: '1mb' }));
// The payment webhook's signature covers the exact bytes received, so they are kept for that route.
app.use(express.json({ limit: '1mb', verify: (req, res, buf) => { if (req.originalUrl === '/api/payments/webhook') req.rawBody = buf.toString('utf8'); } }));

// The bundled catalogue: the website's source until the catalogue is imported into the database.
const readJson = (file) => {
  const full = path.join(__dirname, 'data', file);
  return fs.existsSync(full) ? JSON.parse(fs.readFileSync(full, 'utf8')) : [];
};
const bundled = { products: readJson('products.json'), categories: readJson('categories.json') };

// PostgreSQL (STORE_DRIVER=postgres, always in production) or local JSON files in development (lib/store.js).
let store = null;
try {
  store = createStore({ isProduction });
  console.log(store.name === 'postgres' ? '[Store] Using PostgreSQL' : `[Store] Using local files in ${DATA_DIR} (development)`);
} catch (err) {
  console.error(`[Store] ${err.message}`);
}
// Redis (REDIS_URL, optional): shared rate limits and catalogue change notices (lib/redis.js).
const redis = getRedis();
console.log(redis ? '[Redis] Configured: shared rate limits and catalogue refresh' : '[Redis] Not configured: rate limits and the catalogue cache stay in this process');
const catalog = store ? createCatalog(store, bundled, { redis }) : null;

// Card payments (Stripe Checkout, lib/stripe.js): offered only with STRIPE_SECRET_KEY and a website
// address to send the customer back to. Development falls back to the local Vite server.
const stripe = createStripe();
const FRONTEND_ORIGIN = toOrigin(process.env.FRONTEND_URL || '') || (isProduction ? '' : 'http://localhost:3000');
const cardReady = Boolean(stripe && FRONTEND_ORIGIN);
if (stripe && !process.env.STRIPE_WEBHOOK_SECRET) console.warn('[Stripe] STRIPE_WEBHOOK_SECRET is not set: card orders would never be marked paid.');
console.log(cardReady ? '[Stripe] Card payments on (Stripe Checkout)' : '[Stripe] Card payments off (STRIPE_SECRET_KEY not set)');
/** The payment methods checkout offers: the admin settings, plus card when Stripe is set up. */
const offeredPayments = (settings = {}) => {
  const payments = settings.payments ?? {};
  return [payments.cashOnDelivery !== false && 'cash_on_delivery', payments.bankTransfer !== false && 'bank_transfer', cardReady && payments.card !== false && 'card'].filter(Boolean);
};

// Transactional email: the provider comes from environment variables (see lib/email/transports.js).
const delivery = createTransport({ dataDir: DATA_DIR, isProduction });
const notifications = store ? createNotifications({ store, catalog, delivery, siteUrl: process.env.SITE_URL || 'https://idealpack-store.web.app' }) : null;
console.log(`[Email] ${delivery.status.configured ? `Sending with ${delivery.status.sending}${delivery.status.live ? '' : ' (nothing leaves this machine)'}` : `Not sending: ${delivery.status.problem || 'no provider configured'}`}${delivery.redirectTo ? `, all mail redirected to ${delivery.redirectTo}` : ''}`);

/** Waits for follow-up work (emails) a little, so a slow provider never holds up the customer. */
const settle = (work, ms = 10000) => Promise.race([work, new Promise((resolve) => setTimeout(() => resolve({ status: 'timeout' }), ms))]).catch((err) => ({ error: err.message }));
const needStore = (req, res, next) => (store ? next() : res.status(503).json({ error: 'The database is not configured on the server.' }));

/** The customer behind a request's "Authorization: Bearer <token>", or null (lib/auth.js). Staff tokens are for the dashboard only. */
async function signedInUser(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  const user = token ? await verifyToken(token).catch(() => null) : null;
  return user?.kind === 'customer' ? user : null;
}

// Rate limits (lib/security.js).
const limiter = createRateLimiter({ store, redis });
const rateLimit = ({ windowMs, max, name }) => rateLimitMiddleware(limiter, { name, windowMs, max }, PROXY_HOPS);
const MIN = 60 * 1000;
// Per sender and store-wide: a forged or rotating address gains nothing beyond these.
const ORDER_LIMITS = { email: { name: 'order-email', windowMs: 60 * MIN, max: 10 }, phone: { name: 'order-phone', windowMs: 60 * MIN, max: 10 }, store: { name: 'order-all', windowMs: 10 * MIN, max: 300 } };
const ENQUIRY_LIMITS = { email: { name: 'enquiry-email', windowMs: 60 * MIN, max: 5 }, phone: { name: 'enquiry-phone', windowMs: 60 * MIN, max: 5 }, store: { name: 'enquiry-all', windowMs: 10 * MIN, max: 120 } };
const tooMany = (res, result) => {
  res.set('Retry-After', String(result.retryAfter));
  return res.status(429).json({ error: TOO_MANY });
};

const sendError = (res, err, fallback) => {
  if (err instanceof InvalidRequest) return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
  console.error(fallback, err);
  return res.status(500).json({ error: fallback });
};

// ---- Public API --------------------------------------------------------------------

app.get('/api/health', async (req, res) => {
  res.json({
    status: 'ok',
    // IP_DIAGNOSTICS=1 (only while checking TRUST_PROXY_HOPS after deployment): what the server sees.
    ...(process.env.IP_DIAGNOSTICS === '1' ? { clientIp: req.clientIp, proxyHops: PROXY_HOPS, forwardedFor: req.get('x-forwarded-for') ?? null, rateLimitsShared: limiter.shared } : {}),
    storage: store?.name ?? 'none',
    redis: redisStatus(redis),
    catalogueInDatabase: catalog ? (await catalog.load().catch(() => null))?.inDatabase ?? null : null,
    timestamp: new Date().toISOString(),
  });
});

// sitemap.xml for search engines (the website forwards its own /sitemap.xml here). Cached for an hour.
app.get('/sitemap.xml', async (req, res) => {
  if (!catalog) return res.status(503).type('text/plain').set('Retry-After', '300').send('The sitemap is not available: the database is not configured.');
  try {
    const { products, categories } = await catalog.storefront();
    res.set('Cache-Control', 'public, max-age=3600, s-maxage=3600');
    res.type('application/xml').send(buildSitemap({ site: siteUrl(), products, categories }));
  } catch (err) {
    console.error('Could not build the sitemap.', err);
    res.status(503).type('text/plain').set('Retry-After', '300').send('The sitemap is not available right now.');
  }
});

// Everything the website shows that the admin dashboard can change, in one cached response.
app.get('/api/storefront', needStore, async (req, res) => {
  try {
    res.set('Cache-Control', 'public, max-age=60');
    const data = await catalog.storefront();
    // Whether checkout offers card payment (Stripe is set up on the server and not switched off).
    res.json({ ...data, settings: { ...data.settings, payments: { ...data.settings?.payments, card: offeredPayments(data.settings).includes('card') } } });
  } catch (err) {
    sendError(res, err, 'Could not load the store.');
  }
});

app.get('/api/categories', needStore, async (req, res) => {
  res.json((await catalog.storefront()).categories);
});

// Products with filtering, search, sorting & pagination (active products only).
app.get('/api/products', needStore, async (req, res) => {
  const { category, q, minPrice, maxPrice, sort, page = 1, limit = 24 } = req.query;
  let filtered = (await catalog.storefront()).products;

  if (category && category !== 'all') filtered = filtered.filter((p) => p.category === category);
  if (typeof q === 'string' && q.trim()) {
    const term = q.toLowerCase().trim();
    filtered = filtered.filter((p) => p.title.toLowerCase().includes(term) || p.description?.toLowerCase().includes(term) || p.category.toLowerCase().includes(term) || p.handle.toLowerCase().includes(term));
  }
  const min = parseFloat(minPrice);
  const max = parseFloat(maxPrice);
  if (!Number.isNaN(min)) filtered = filtered.filter((p) => p.price >= min);
  if (!Number.isNaN(max)) filtered = filtered.filter((p) => p.price <= max);

  const sorters = {
    'price-asc': (a, b) => a.price - b.price,
    'price-desc': (a, b) => b.price - a.price,
    'title-asc': (a, b) => a.title.localeCompare(b.title),
    'title-desc': (a, b) => b.title.localeCompare(a.title),
  };
  if (sorters[sort]) filtered = [...filtered].sort(sorters[sort]);

  const total = filtered.length;
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 24));
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  res.json({ products: filtered.slice((pageNum - 1) * limitNum, pageNum * limitNum), total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) });
});

app.get('/api/products/:handle', needStore, async (req, res) => {
  const product = await catalog.find(req.params.handle);
  if (!product || product.status !== 'active') return res.status(404).json({ error: 'Product not found' });
  const { products } = await catalog.storefront();
  res.json({ product: publicProduct(product), related: products.filter((p) => p.category === product.category && p.handle !== product.handle).slice(0, 4) });
});

/** Order lines priced from the catalogue, for coupon checks before checkout. */
async function pricedLines(items) {
  const lines = [];
  for (const item of Array.isArray(items) ? items.slice(0, 100) : []) {
    const product = await catalog.find(item?.handle);
    const quantity = Number(item?.quantity);
    if (!product || !Number.isInteger(quantity) || quantity < 1) continue;
    const mode = item.mode === 'wholesale' ? 'wholesale' : 'retail';
    const price = unitPrice(product, mode, quantity, findVariant(product, item.variant));
    lines.push({ handle: product.handle, mode, quantity, lineTotal: Math.round(price * quantity * 100) / 100 });
  }
  return lines;
}

// Checks a coupon for the cart: the discount shown before checkout. Orders re-check it.
/** How many times this customer has used a coupon, under their account or email. */
async function usesBy(code, identity) {
  const records = await Promise.all(redemptionIds(code, identity).map((id) => store.get('couponRedemptions', id)));
  return Math.max(0, ...records.map((record) => record?.count ?? 0));
}

app.post('/api/coupons/validate', needStore, rateLimit({ name: 'coupon-ip', windowMs: 10 * MIN, max: 30 }), async (req, res) => {
  const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase().slice(0, 30) : '';
  if (!code) return res.status(400).json({ error: 'Enter a coupon code.' });
  try {
    const coupon = await store.get('coupons', code);
    const lines = await pricedLines(req.body.items);
    const subtotal = Math.round(lines.reduce((sum, line) => sum + line.lineTotal, 0) * 100) / 100;
    const { index } = await catalog.load();
    // The per-customer limit, checked early when we know who's asking (it's checked again,
    // atomically, when the order is placed).
    const customerUses = coupon?.perCustomerLimit ? await usesBy(code, { uid: (await signedInUser(req))?.uid, email: req.body.email }) : 0;
    const discount = couponDiscount(coupon, lines, subtotal, { findProduct: (handle) => index.get(handle), customerUses });
    res.json({ code, discount, title: coupon.title || '' });
  } catch (err) {
    sendError(res, err, 'Could not check the coupon.');
  }
});

// Guest orders are off. Only the API tests, which have no sign-in, switch them on; never in production.
const GUEST_ORDERS = !isProduction && process.env.ALLOW_GUEST_ORDERS === '1';

// Create Order: prices, delivery, coupons and stock are all decided here, never by the browser.
const orderRateLimit = rateLimit({ name: 'order-ip', windowMs: 10 * MIN, max: 10 });
app.post('/api/orders', needStore, orderRateLimit, createOrder);
// Card payment: the same order, saved with payment pending and its stock reserved, then a Stripe
// Checkout Session for its total. Answers { url, orderId }: the browser goes to Stripe's page.
app.post('/api/checkout/session', needStore, orderRateLimit, (req, res, next) => {
  req.body = { ...(req.body && typeof req.body === 'object' ? req.body : {}), paymentMethod: 'card' };
  next();
}, createOrder);

async function createOrder(req, res) {
  const idempotencyKey = req.get('Idempotency-Key')?.slice(0, 100);
  let data;
  let order;
  let user = null;
  let identity = {};
  // Orders belong to an account: the user ID comes from the verified sign-in token, never the request body.
  user = await signedInUser(req);
  if (!user && !GUEST_ORDERS) return res.status(401).json({ error: 'Please sign in to place your order.' });
  // A repeated submit of the same checkout returns the order already saved, before anything
  // (like a coupon that this very order used up) is checked again. Only to the customer who placed it.
  if (idempotencyKey) {
    const existing = await store.get('orders', newOrderId(idempotencyKey)).catch(() => null);
    if (existing && (existing.customerUid ?? null) !== (user?.uid ?? null)) return res.status(409).json({ error: 'Please refresh the page and try again.' });
    if (existing) return res.status(200).json({ success: true, message: 'Order already received', order: existing, ...openCheckout(existing) });
  }
  try {
    data = await catalog.load();
    const code = typeof req.body?.couponCode === 'string' ? req.body.couponCode.trim().toUpperCase().slice(0, 30) : '';
    const coupon = code ? ((await store.get('coupons', code)) ?? { code, missing: true }) : null;
    identity = { uid: user?.uid, email: req.body?.customer?.email };
    const couponUses = coupon?.perCustomerLimit ? await usesBy(code, identity) : 0;
    const paymentMethods = offeredPayments(data.settings);
    order = buildOrder(req.body, (handle) => data.index.get(handle), { idempotencyKey, delivery: data.settings.delivery, coupon, couponUses, paymentMethods, tax: data.settings.tax, minOrder: Number(data.settings.minOrder) || 0 });
  } catch (err) {
    return sendError(res, err, 'We could not check your order.');
  }

  // Per sender and store-wide limits (whatever address the request seems to come from).
  try {
    const over = await identityLimits(limiter, [[ORDER_LIMITS.email, normalizeEmail(order.customer.email)], [ORDER_LIMITS.phone, normalizePhone(order.customer.phone)], [ORDER_LIMITS.store, 'all']]);
    if (over) return tooMany(res, over);
  } catch (err) {
    console.error('Order limit check failed:', err.message);
  }

  // A customer an admin has blocked can't order online: not signed in, nor as a guest with the
  // same email (Gmail dots and +tags included) or phone number. A different email and phone
  // can't be linked to them; see SECURITY_REPORT.md.
  try {
    const own = user ? await store.get('customers', user.uid) : null;
    const blocked = await store.find('customers', 'blocked', true);
    const emails = new Set(blocked.map((profile) => normalizeEmail(profile.email)).filter(Boolean));
    const phones = new Set(blocked.flatMap((profile) => [profile.phone, profile.wholesale?.phone]).map(normalizePhone).filter((phone) => phone.length >= 9));
    if (own?.blocked || emails.has(normalizeEmail(order.customer.email)) || phones.has(normalizePhone(order.customer.phone))) {
      return res.status(403).json({ error: 'Online ordering isn’t available for this account. Please contact us by phone or WhatsApp to place your order.' });
    }
  } catch (err) {
    console.error('Customer check failed:', err.message);
    return res.status(503).json({ error: 'We could not check your order right now. Please try again or order on WhatsApp.' });
  }

  // Wholesale lines need a signed-in customer whose wholesale account an admin has approved.
  if (order.items.some((line) => line.mode === 'wholesale')) {
    if (!user) return res.status(401).json({ error: 'Please sign in with your business account to buy wholesale products.' });
    const profile = await store.get('customers', user.uid);
    if (!isApprovedWholesale(profile)) {
      const pending = wholesaleStatus(profile) === 'pending';
      return res.status(403).json({ error: pending ? 'Your wholesale account is waiting for approval. We’ll let you know as soon as it’s approved.' : 'Please request a wholesale account from your account page to buy wholesale products.' });
    }
    const w = profile.wholesale;
    order.business = { name: w.businessName ?? '', emirate: w.emirate ?? '', area: w.area ?? '', address: w.address ?? '' };
  }
  if (user) order.customerUid = user.uid;
  order.statusHistory = [{ status: 'pending', at: order.createdAt, by: 'customer' }];

  try {
    // One transaction: the order, its stock and its coupon use are saved together or not at all,
    // and stock can never go below zero, so two customers can't buy the last pack twice.
    const result = await store.transaction(async (tx) => {
      const existing = await tx.get('orders', order.orderId);
      if (existing) return { existing };
      const handles = [...new Set(order.items.map((line) => line.handle))];
      const docs = await Promise.all(handles.map((handle) => tx.get('products', handle)));
      const couponDoc = order.coupon ? await tx.get('coupons', order.coupon) : null;
      if (order.coupon && (!couponDoc || couponDoc.active === false)) throw new InvalidRequest('This coupon is no longer available.', 422);
      if (couponDoc?.usageLimit && (couponDoc.used ?? 0) >= couponDoc.usageLimit) throw new InvalidRequest('This coupon has reached its usage limit.', 422);
      // Per-customer use, read in the same transaction so two orders can't both pass the limit.
      const redemptionKeys = couponDoc ? redemptionIds(order.coupon, { uid: order.customerUid, email: order.customer.email }) : [];
      const redemptions = await Promise.all(redemptionKeys.map((id) => tx.get('couponRedemptions', id)));
      const usedBefore = Math.max(0, ...redemptions.map((record) => record?.count ?? 0));
      if (couponDoc?.perCustomerLimit && usedBefore >= couponDoc.perCustomerLimit) throw new InvalidRequest('You’ve already used this coupon.', 422);

      const taken = handles.map((handle, i) => (docs[i] ? moveStock(docs[i], order.items.filter((line) => line.handle === handle), -1) : { patch: null, moves: [] }));
      const short = taken.find((result) => result.short)?.short;
      if (short) throw new InvalidRequest(short.left > 0 ? `Only ${short.left} left of ${short.title}. Please lower the quantity.` : `${short.title} is out of stock. Please remove it from your cart.`, 409, 'out_of_stock');
      taken.forEach(({ patch, moves }, i) => {
        if (!patch) return; // stock not tracked for this product
        tx.update('products', handles[i], patch);
        moves.forEach(({ line, sku, before, after }) => {
          tx.create('inventoryMovements', `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, { handle: handles[i], sku, change: after - before, before, after, reason: 'Order placed', ref: order.orderId, at: order.createdAt, by: 'checkout' });
          line.stockTracked = true;
        });
      });
      if (couponDoc) {
        tx.update('coupons', order.coupon, { used: (couponDoc.used ?? 0) + 1 });
        redemptionKeys.forEach((id, i) => tx.set('couponRedemptions', id, { code: order.coupon, count: (redemptions[i]?.count ?? 0) + 1, lastOrderId: order.orderId, updatedAt: order.createdAt }));
        // Usage history for the admin: which order used it, for how much.
        tx.create('couponUses', order.orderId, {
          code: order.coupon, orderId: order.orderId, at: order.createdAt, discount: order.discount, subtotal: order.subtotal, totalAmount: order.totalAmount,
          channel: order.channel, customerName: order.customer.name, customerEmail: order.customer.email, customerUid: order.customerUid ?? null,
        });
      }
      tx.create('orders', order.orderId, order);
      return { created: true };
    });
    catalog.invalidate();
    if (result.existing) return res.status(200).json({ success: true, message: 'Order already received', order: result.existing, ...openCheckout(result.existing) });
    console.log(`[Store] Order saved: ${order.orderId}`);
    if (order.paymentMethod === 'card') return startCardPayment(res, order);
    // Confirmation and staff emails. A failed email never fails the order (see notifications.js).
    if (notifications) await settle(notifications.orderPlaced(order));
    return res.status(201).json({ success: true, message: 'Order placed successfully', order });
  } catch (err) {
    if (err instanceof InvalidRequest) return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
    if (err instanceof Conflict) {
      const existing = await store.get('orders', order.orderId);
      if (existing) return res.status(200).json({ success: true, message: 'Order already received', order: existing, ...openCheckout(existing) });
    }
    console.error('Order save failed:', err.message);
    return res.status(503).json({ error: 'We could not save your order right now. You have not been charged. Please try again or order on WhatsApp.' });
  }
}

/** Cancels an unpaid card order and puts its stock back (lib/stripe.js), if it is still waiting. */
async function cancelUnpaid(orderId, note) {
  const at = new Date().toISOString();
  await store.transaction(async (tx) => {
    const order = await tx.get('orders', orderId);
    if (!order || order.paymentStatus !== 'pending') return;
    tx.update('orders', orderId, { paymentStatus: 'failed', updatedAt: at, ...(await releaseUnpaid(tx, order, { at, note })) });
  });
  catalog.invalidate();
}

/** The Stripe Checkout Session for a card order just saved. Emails wait for the payment (webhook). */
async function startCardPayment(res, order) {
  try {
    // One session per order, even if this is retried.
    const session = await stripe.checkout.sessions.create(sessionParams(order, { frontendUrl: FRONTEND_ORIGIN }), { idempotencyKey: `checkout-${order.orderId}` });
    const link = { stripeSessionId: session.id, checkoutUrl: session.url, checkoutExpiresAt: new Date(session.expires_at * 1000).toISOString() };
    await store.update('orders', order.orderId, link).catch((err) => console.error(`[Stripe] Could not save the session of ${order.orderId}:`, err.message));
    return res.status(201).json({ success: true, message: 'Order saved: complete the payment on the card payment page.', order: { ...order, ...link }, url: session.url, orderId: order.orderId });
  } catch (err) {
    console.error(`[Stripe] Checkout could not start for ${order.orderId}:`, err.message);
    await cancelUnpaid(order.orderId, 'Card payment could not start').catch((cancelErr) => console.error(`[Stripe] Could not cancel ${order.orderId}:`, cancelErr.message));
    return res.status(502).json({ error: 'The card payment page could not be opened. You have not been charged. Please try again, or choose another payment method.' });
  }
}

// Enquiries (Contact, Wholesale, Customization, Newsletter)
app.post('/api/inquiries', needStore, rateLimit({ name: 'enquiry-ip', windowMs: 10 * MIN, max: 5 }), async (req, res) => {
  let inquiry;
  try {
    inquiry = buildEnquiry(req.body);
  } catch (err) {
    return sendError(res, err, 'We could not check your message.');
  }
  try {
    const over = await identityLimits(limiter, [[ENQUIRY_LIMITS.email, normalizeEmail(inquiry.email)], [ENQUIRY_LIMITS.phone, normalizePhone(inquiry.phone)], [ENQUIRY_LIMITS.store, 'all']]);
    if (over) return tooMany(res, over);
  } catch (err) {
    console.error('Enquiry limit check failed:', err.message);
  }
  try {
    await store.create('inquiries', inquiry.id, { ...inquiry, status: 'new', notes: [] });
    if (notifications) await settle(notifications.enquiry(inquiry));
    return res.status(201).json({ success: true, message: 'Inquiry submitted successfully! Our team will contact you shortly.', inquiryId: inquiry.id });
  } catch (err) {
    console.error('Enquiry save failed:', err.message);
    return res.status(503).json({ error: 'We could not send your message right now. Please try again or message us on WhatsApp.' });
  }
});

// Card payment results from the gateway (lib/payments.js). Off until PAYMENT_PROVIDER and
// PAYMENT_WEBHOOK_SECRET are set: real payments need the owner's approval and gateway credentials.
app.post('/api/payments/webhook', needStore, rateLimit({ name: 'payment-webhook-ip', windowMs: MIN, max: 120 }), async (req, res) => {
  const provider = process.env.PAYMENT_PROVIDER;
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!provider || !secret) return res.status(404).json({ error: 'Not found' });
  try {
    verifySignature({ secret, rawBody: req.rawBody, header: req.get('x-payment-signature') });
    const result = await applyPaymentEvent(store, parseEvent(req.body), { provider });
    return res.json({ received: true, ...result });
  } catch (err) {
    if (err instanceof PaymentError) {
      if (err.status === 409) console.warn(`[Payment] ${err.code}: ${err.message}`);
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    console.error('Payment webhook failed:', err.message);
    return res.status(500).json({ error: 'Could not process the event.' });
  }
});

// Stripe Checkout results (lib/stripe.js). Only this marks a card order paid. Stripe resends
// events; each is applied once (paymentEvents), so stock is never put back twice.
app.post('/api/webhooks/stripe', needStore, rateLimit({ name: 'stripe-webhook-ip', windowMs: MIN, max: 300 }), async (req, res) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return res.status(404).json({ error: 'Not found' });
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.get('stripe-signature') ?? '', secret);
  } catch {
    return res.status(400).json({ error: 'Invalid signature.' });
  }
  try {
    const payment = stripeEvent(event);
    if (!payment) return res.json({ received: true });
    const failed = payment.type === 'payment.failed';
    const result = await applyPaymentEvent(store, payment, {
      provider: STRIPE,
      onApply: failed ? (tx, order, patch) => releaseUnpaid(tx, order, { at: patch.updatedAt, note: 'Card payment not completed' }) : undefined,
    });
    if (result.applied) {
      catalog.invalidate();
      console.log(`[Stripe] ${payment.orderId}: payment ${result.paymentStatus}`);
      // The order confirmation emails, now that the order is paid.
      if (result.paymentStatus === 'paid' && notifications) await settle(notifications.orderPlaced(result.order));
    }
    return res.json({ received: true, duplicate: result.duplicate, paymentStatus: result.paymentStatus });
  } catch (err) {
    if (err instanceof PaymentError) {
      console.warn(`[Stripe] ${event.id} (${event.type}): ${err.code}: ${err.message}`);
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    console.error('Stripe webhook failed:', err.message);
    return res.status(500).json({ error: 'Could not process the event.' });
  }
});

// Newsletter opt-out. The answer is the same whether or not the address signed up, so it can't be
// used to find out who is on the list. Signing up again later starts a new subscription.
app.post('/api/newsletter/unsubscribe', needStore, rateLimit({ name: 'unsubscribe-ip', windowMs: 10 * MIN, max: 10 }), async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!isEmail(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  try {
    const at = new Date().toISOString();
    const signups = (await store.find('inquiries', 'email', email)).filter((item) => item.type === 'newsletter' && !item.unsubscribedAt);
    await Promise.all(signups.map((item) => store.update('inquiries', item.id, { unsubscribedAt: at })));
    return res.json({ success: true, message: 'You’re unsubscribed. You won’t receive our newsletter at this address.' });
  } catch (err) {
    console.error('Unsubscribe failed:', err.message);
    return res.status(503).json({ error: 'We couldn’t update your subscription right now. Please try again, or email us.' });
  }
});

// Customer account (customers/{uid} in the store).
app.get('/api/account', needStore, async (req, res) => {
  const user = await signedInUser(req);
  if (!user) return res.status(401).json({ error: 'Sign-in required' });
  try {
    const profile = await store.get('customers', user.uid);
    res.json({ profile, wholesale: isApprovedWholesale(profile), wholesaleStatus: wholesaleStatus(profile) });
  } catch (err) {
    console.error('Profile read failed:', err.message);
    res.status(503).json({ error: 'We could not load your account right now.' });
  }
});

app.put('/api/account', needStore, rateLimit({ name: 'account-ip', windowMs: 10 * MIN, max: 20 }), async (req, res) => {
  const user = await signedInUser(req);
  if (!user) return res.status(401).json({ error: 'Sign-in required' });
  let profile;
  try {
    profile = buildBusinessProfile(req.body, user);
  } catch (err) {
    if (err instanceof ProfileError) return res.status(400).json({ error: err.message });
    throw err;
  }
  try {
    // Shop details are a wholesale request: an admin approves it in the dashboard.
    const existing = await store.get('customers', user.uid);
    const saved = { uid: user.uid, email: user.email ?? null, wholesale: wholesaleRequest(profile, existing), updatedAt: profile.updatedAt, createdAt: existing?.createdAt ?? profile.updatedAt };
    await store.update('customers', user.uid, saved);
    const next = { ...(existing ?? {}), ...saved };
    res.json({ profile: next, wholesale: isApprovedWholesale(next), wholesaleStatus: wholesaleStatus(next) });
  } catch (err) {
    console.error('Profile save failed:', err.message);
    res.status(503).json({ error: 'We could not save your details right now. Please try again.' });
  }
});

// ---- Sign-up, sign-in and sessions (PostgreSQL, Argon2id, JWT) ---------------------------
app.use('/api/auth', authRouter({ getAccounts, verifyToken, limiter, rateLimit, isProduction }));

// ---- Admin API ----------------------------------------------------------------------

// Verified emails in ADMIN_EMAILS act as admins until roles are assigned (admins/{uid} in the store).
const adminEmails = (process.env.ADMIN_EMAILS || '')
  .split(',')
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

if (store) {
  const auth = createAdminAuth({ verifyToken, adminEmails, lookupRole: (uid) => store.get('admins', uid) });
  // Development keeps uploaded images on this computer whichever store is used.
  const saveImage = createUploader({ driver: isProduction ? store.name : 'file' });
  app.use('/api/admin', adminRouter({ store, catalog, auth, bundled, saveImage, notifications, delivery }));
  // Development: images uploaded to the local file store.
  if (!isProduction) app.use('/uploads', express.static(path.join(DATA_DIR, 'uploads'), { maxAge: '1h', fallthrough: false }));
}

// A customer's own orders, for order history and tracking. Only orders placed while signed in
// (linked by customerUid). Staff emails, internal notes and payment references are left out.
const ORDER_STEPS = ['pending', 'confirmed', 'processing', 'packed', 'shipped', 'delivered'];
function customerOrder(order) {
  const status = order.orderStatus === 'received' || !order.orderStatus ? 'pending' : order.orderStatus;
  return {
    orderId: order.orderId ?? order.id,
    createdAt: order.createdAt,
    orderStatus: status,
    paymentStatus: order.paymentStatus ?? 'pending',
    paymentMethod: order.paymentMethod,
    channel: order.channel ?? 'retail',
    items: (order.items ?? []).map(({ handle, title, sku, mode, variantId, price, quantity, lineTotal }) => ({ handle, title, sku, mode, variantId: variantId ?? null, price, quantity, lineTotal })),
    subtotal: order.subtotal,
    discount: order.discount ?? 0,
    coupon: order.coupon ?? null,
    deliveryFee: order.deliveryFee ?? 0,
    vatIncluded: order.vatIncluded ?? 0,
    vatRate: order.vatRate ?? 5,
    pricesIncludeVat: order.pricesIncludeVat !== false,
    totalAmount: order.totalAmount,
    currency: order.currency ?? 'AED',
    shippingAddress: order.shippingAddress ?? null,
    billingAddress: order.billingAddress ?? null,
    invoice: order.invoice?.number ? { number: order.invoice.number, issuedAt: order.invoice.issuedAt } : null,
    creditNote: order.creditNote?.number ? { number: order.creditNote.number, issuedAt: order.creditNote.issuedAt } : null,
    tracking: order.tracking?.number ? { carrier: order.tracking.carrier ?? '', number: order.tracking.number, url: order.tracking.url ?? '' } : null,
    // Status steps with their dates (no staff names or notes).
    timeline: (order.statusHistory ?? [{ status: 'pending', at: order.createdAt }]).filter((entry) => entry.status).map((entry) => ({ status: entry.status, at: entry.at })),
    steps: ORDER_STEPS,
  };
}

app.get('/api/account/orders', needStore, rateLimit({ name: 'orders-read-ip', windowMs: MIN, max: 60 }), async (req, res) => {
  const user = await signedInUser(req);
  if (!user) return res.status(401).json({ error: 'Sign-in required' });
  try {
    const orders = await store.find('orders', 'customerUid', user.uid);
    orders.sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
    res.json({ orders: orders.map(customerOrder) });
  } catch (err) {
    console.error('Customer orders failed:', err.message);
    res.status(503).json({ error: 'We could not load your orders right now.' });
  }
});

app.get('/api/account/orders/:id', needStore, rateLimit({ name: 'orders-read-ip', windowMs: MIN, max: 60 }), async (req, res) => {
  const user = await signedInUser(req);
  if (!user) return res.status(401).json({ error: 'Sign-in required' });
  try {
    const order = await store.get('orders', String(req.params.id).slice(0, 60));
    // Someone else's order answers exactly like a missing one.
    if (!order || order.customerUid !== user.uid) return res.status(404).json({ error: 'Order not found.' });
    res.json({ order: customerOrder(order) });
  } catch (err) {
    console.error('Customer order failed:', err.message);
    res.status(503).json({ error: 'We could not load this order right now.' });
  }
});

// The customer's own invoice or credit note (?doc=credit-note), as a PDF download.
app.get('/api/account/orders/:id/invoice.pdf', needStore, rateLimit({ name: 'invoice-ip', windowMs: MIN, max: 30 }), async (req, res) => {
  const user = await signedInUser(req);
  if (!user) return res.status(401).json({ error: 'Sign-in required' });
  try {
    const order = await store.get('orders', String(req.params.id).slice(0, 60));
    // Someone else's order answers exactly like a missing one.
    if (!order || order.customerUid !== user.uid) return res.status(404).json({ error: 'Order not found.' });
    const field = req.query.doc === 'credit-note' ? 'creditNote' : 'invoice';
    if (!order[field]?.number) return res.status(404).json({ error: field === 'creditNote' ? 'This order has no credit note.' : 'The invoice for this order isn’t ready yet.' });
    const { document, pdf } = await notifications.documentPdf(order[field].number);
    res.set('Content-Type', 'application/pdf');
    res.set('Content-Disposition', `attachment; filename="${document.number}.pdf"`);
    res.set('Cache-Control', 'private, no-store');
    res.send(pdf);
  } catch (err) {
    console.error('Invoice download failed:', err.message);
    res.status(503).json({ error: 'We could not prepare the invoice right now. Please try again.' });
  }
});

// Sent once per account, after sign-up on the website.
app.post('/api/account/welcome', needStore, rateLimit({ name: 'welcome-ip', windowMs: 10 * MIN, max: 5 }), async (req, res) => {
  const user = await signedInUser(req);
  if (!user) return res.status(401).json({ error: 'Sign-in required' });
  const profile = await store.get('customers', user.uid).catch(() => null);
  const result = await settle(notifications.welcome(user, profile?.name));
  res.json({ status: result.status ?? 'failed' });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Malformed JSON and oversized bodies get a clear 4xx instead of an HTML error page.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  res.status(status).json({ error: status === 413 ? 'Request too large.' : status < 500 ? 'Invalid request.' : 'Server error.' });
});

// Run directly (npm start / npm run dev): listen on PORT. Tests import `app` without opening a port.
export { app };
const runDirectly = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (runDirectly) {
  app.listen(PORT, () => {
    console.log(`[Ideal Pack Backend] Server running on http://localhost:${PORT}`);
    console.log(`[Ideal Pack Backend] Bundled catalogue: ${bundled.products.length} products & ${bundled.categories.length} categories`);
    connectDatabase();
  });
}
