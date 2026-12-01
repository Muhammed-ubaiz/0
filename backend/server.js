import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { admin, db, isFirebaseConnected, projectId } from './firebaseConfig.js';
import { InvalidRequest, buildEnquiry, buildOrder } from './lib/orders.js';
import { ProfileError, buildBusinessProfile, isBusinessProfile, isWholesale } from './lib/wholesale.js';
import { decodeEntities } from './lib/text.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 5000;
const isProduction = process.env.NODE_ENV === 'production';

// Only the store's own sites may call the API from a browser.
const allowedOrigins = (process.env.CORS_ORIGINS || 'https://idealpack-store.web.app,https://idealpack-store.firebaseapp.com,http://localhost:3000,http://localhost:5173,http://localhost:4173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.set('trust proxy', true);
app.disable('x-powered-by');
app.use(
  cors({
    origin: (origin, done) => done(null, !origin || allowedOrigins.includes(origin)),
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
  }),
);
app.use(express.json({ limit: '50kb' }));

// Load data files
const readJson = (file) => {
  const full = path.join(__dirname, 'data', file);
  return fs.existsSync(full) ? JSON.parse(fs.readFileSync(full, 'utf8')) : [];
};

let products = [];
let categories = [];
try {
  products = readJson('products.json').map((product) => ({ ...product, title: decodeEntities(product.title), description: decodeEntities(product.description) }));
  categories = readJson('categories.json').map((category) => ({ ...category, name: decodeEntities(category.name) }));
} catch (e) {
  console.error('[Backend] Error reading local data files:', e);
}
const productIndex = new Map(products.map((product) => [product.handle, product]));
const findProduct = (handle) => productIndex.get(handle);

// Development only: without Firestore, orders and enquiries are kept in memory
// so the site can be tried locally. Production never pretends to save.
const memoryOrders = new Map();
const memoryInquiries = [];
const memoryProfiles = new Map();

/** The Firebase user behind a request's "Authorization: Bearer <ID token>", or null. */
async function signedInUser(req) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!token) return null;
  try {
    return await admin.auth().verifyIdToken(token);
  } catch {
    return null;
  }
}

// Development without credentials: after Firestore fails once, use memory straight away
// instead of waiting several seconds for every call to time out.
let firestoreUnavailable = false;
const devTimeout = (promise) =>
  isProduction ? promise : Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('Firestore timed out')), 3000))]);
const useFirestore = () => Boolean(db) && !firestoreUnavailable;
const markFirestoreDown = (err) => {
  if (isProduction) throw err;
  if (!firestoreUnavailable) console.warn(`[Firestore] Unavailable (${err.message}); using memory for this session.`);
  firestoreUnavailable = true;
};

// Business profiles live in Firestore (customers/{uid}); development falls back to memory.
async function readProfile(uid) {
  if (useFirestore()) {
    try {
      const doc = await devTimeout(db.collection('customers').doc(uid).get());
      if (doc.exists) return doc.data();
    } catch (err) {
      markFirestoreDown(err);
    }
  }
  return memoryProfiles.get(uid) ?? null;
}

async function saveProfile(profile) {
  if (useFirestore()) {
    try {
      await devTimeout(db.collection('customers').doc(profile.uid).set(profile, { merge: true }));
      return;
    } catch (err) {
      markFirestoreDown(err);
    }
  } else if (isProduction) {
    throw new Error('No database configured');
  }
  memoryProfiles.set(profile.uid, profile);
  console.warn(`[Memory] Business profile kept in memory only (development): ${profile.uid}`);
}

/** A small fixed-window rate limit per client IP. */
function rateLimit({ windowMs, max }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip;
    const entry = hits.get(key);
    if (!entry || now - entry.start > windowMs) {
      hits.set(key, { start: now, count: 1 });
    } else if (++entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.start + windowMs - now) / 1000)));
      return res.status(429).json({ error: 'Too many requests. Please wait a few minutes or contact us on WhatsApp.' });
    }
    if (hits.size > 5000) for (const [ip, value] of hits) if (now - value.start > windowMs) hits.delete(ip);
    next();
  };
}

const sendError = (res, err, fallback) => {
  if (err instanceof InvalidRequest) return res.status(err.status).json({ error: err.message });
  console.error(fallback, err);
  return res.status(500).json({ error: fallback });
};

// API Routes
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    firebaseProjectId: projectId,
    isFirebaseConnected,
    storage: db ? 'firestore' : isProduction ? 'none' : 'memory',
    totalProducts: products.length,
    totalCategories: categories.length,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/categories', (req, res) => {
  res.json(categories);
});

// Products with filtering, search, sorting & pagination
app.get('/api/products', (req, res) => {
  const { category, q, minPrice, maxPrice, sort, page = 1, limit = 24 } = req.query;
  let filtered = [...products];

  if (category && category !== 'all') filtered = filtered.filter((p) => p.category === category);
  if (typeof q === 'string' && q.trim()) {
    const term = q.toLowerCase().trim();
    filtered = filtered.filter(
      (p) => p.title.toLowerCase().includes(term) || p.description?.toLowerCase().includes(term) || p.category.toLowerCase().includes(term) || p.handle.toLowerCase().includes(term),
    );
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
  if (sorters[sort]) filtered.sort(sorters[sort]);

  const total = filtered.length;
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 24));
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  res.json({
    products: filtered.slice((pageNum - 1) * limitNum, pageNum * limitNum),
    total,
    page: pageNum,
    limit: limitNum,
    totalPages: Math.ceil(total / limitNum),
  });
});

app.get('/api/products/:handle', (req, res) => {
  const product = findProduct(req.params.handle);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  const related = products.filter((p) => p.category === product.category && p.handle !== product.handle).slice(0, 4);
  res.json({ product, related });
});

// Create Order: prices, delivery and totals are calculated here from the catalogue.
app.post('/api/orders', rateLimit({ windowMs: 10 * 60 * 1000, max: 10 }), async (req, res) => {
  const idempotencyKey = req.get('Idempotency-Key')?.slice(0, 100);
  let order;
  try {
    order = buildOrder(req.body, findProduct, { idempotencyKey });
  } catch (err) {
    return sendError(res, err, 'We could not check your order.');
  }

  // Wholesale packs need a signed-in business account with a shop address.
  const user = await signedInUser(req);
  const wholesaleLines = order.items.filter((line) => isWholesale(findProduct(line.handle)));
  if (wholesaleLines.length) {
    if (!user) return res.status(401).json({ error: 'Please sign in with your business account to buy wholesale products.' });
    const profile = await readProfile(user.uid);
    if (!isBusinessProfile(profile)) return res.status(403).json({ error: 'Please add your shop name and address to your account to buy wholesale products.' });
    order.business = { name: profile.businessName, emirate: profile.emirate, area: profile.area, address: profile.address };
  }
  if (user) order.customerUid = user.uid;

  const keepInMemory = () => {
    if (memoryOrders.has(order.orderId)) return memoryOrders.get(order.orderId);
    memoryOrders.set(order.orderId, order);
    console.warn(`[Memory] Order kept in memory only (development): ${order.orderId}`);
    return null;
  };

  try {
    if (useFirestore()) {
      const ref = db.collection('orders').doc(order.orderId);
      try {
        // create() fails if the number exists, so an order is never overwritten.
        await devTimeout(ref.create(order));
        console.log(`[Firestore] Order saved: ${order.orderId}`);
      } catch (err) {
        // gRPC 6 = ALREADY_EXISTS: the same checkout was submitted again.
        if (err.code === 6 && idempotencyKey) {
          const existing = (await ref.get()).data();
          return res.status(200).json({ success: true, message: 'Order already received', order: existing });
        }
        markFirestoreDown(err);
        const existing = keepInMemory();
        if (existing) return res.status(200).json({ success: true, message: 'Order already received', order: existing });
      }
    } else if (!isProduction) {
      const existing = keepInMemory();
      if (existing) return res.status(200).json({ success: true, message: 'Order already received', order: existing });
    } else {
      throw new Error('No database configured');
    }
    return res.status(201).json({ success: true, message: 'Order placed successfully', order });
  } catch (err) {
    console.error('Order save failed:', err.message);
    return res.status(503).json({ error: 'We could not save your order right now. You have not been charged. Please try again or order on WhatsApp.' });
  }
});

// Enquiries (Contact, Wholesale, Customization)
app.post('/api/inquiries', rateLimit({ windowMs: 10 * 60 * 1000, max: 5 }), async (req, res) => {
  let inquiry;
  try {
    inquiry = buildEnquiry(req.body);
  } catch (err) {
    return sendError(res, err, 'We could not check your message.');
  }

  try {
    let saved = false;
    if (useFirestore()) {
      try {
        await devTimeout(db.collection('inquiries').doc(inquiry.id).create(inquiry));
        console.log(`[Firestore] Inquiry saved: ${inquiry.id}`);
        saved = true;
      } catch (err) {
        markFirestoreDown(err);
      }
    }
    if (!saved) {
      if (isProduction) throw new Error('No database configured');
      memoryInquiries.push(inquiry);
      console.warn(`[Memory] Enquiry kept in memory only (development): ${inquiry.id}`);
    }
    return res.status(201).json({ success: true, message: 'Inquiry submitted successfully! Our team will contact you shortly.', inquiryId: inquiry.id });
  } catch (err) {
    console.error('Enquiry save failed:', err.message);
    return res.status(503).json({ error: 'We could not send your message right now. Please try again or message us on WhatsApp.' });
  }
});

// Customer account: the business details needed for wholesale buying.
app.get('/api/account', async (req, res) => {
  const user = await signedInUser(req);
  if (!user) return res.status(401).json({ error: 'Sign-in required' });
  try {
    const profile = await readProfile(user.uid);
    res.json({ profile, wholesale: isBusinessProfile(profile) });
  } catch (err) {
    console.error('Profile read failed:', err.message);
    res.status(503).json({ error: 'We could not load your account right now.' });
  }
});

app.put('/api/account', rateLimit({ windowMs: 10 * 60 * 1000, max: 20 }), async (req, res) => {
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
    await saveProfile(profile);
    res.json({ profile, wholesale: isBusinessProfile(profile) });
  } catch (err) {
    console.error('Profile save failed:', err.message);
    res.status(503).json({ error: 'We could not save your details right now. Please try again.' });
  }
});

// Admin: only Firebase users with a verified email listed in ADMIN_EMAILS
const adminEmails = (process.env.ADMIN_EMAILS || '')
  .split(',')
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

async function requireAdmin(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!token) return res.status(401).json({ error: 'Sign-in required' });

  try {
    const user = await admin.auth().verifyIdToken(token);
    if (!user.email_verified || !adminEmails.includes((user.email || '').toLowerCase())) {
      return res.status(403).json({ error: 'Admin access required' });
    }
    next();
  } catch {
    res.status(401).json({ error: 'Invalid sign-in' });
  }
}

async function readRecent(collection, memory) {
  let stored = [];
  if (db) {
    try {
      const query = db.collection(collection).orderBy('createdAt', 'desc').limit(200).get();
      const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), 5000));
      stored = (await Promise.race([query, timeout])).docs.map((doc) => doc.data());
    } catch (err) {
      console.warn(`[Firestore] Could not read ${collection}: ${err.message}`);
    }
  }
  return [...memory, ...stored].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 200);
}

app.get('/api/admin/orders', requireAdmin, async (req, res) => {
  res.json(await readRecent('orders', [...memoryOrders.values()]));
});

app.get('/api/admin/inquiries', requireAdmin, async (req, res) => {
  res.json(await readRecent('inquiries', memoryInquiries));
});

// Copies the catalogue into Firestore. Admin only; `npm run seed` does the same from a terminal.
app.post('/api/seed', requireAdmin, async (req, res) => {
  if (!db) return res.status(400).json({ error: 'Firebase Firestore is not connected.' });

  try {
    let count = 0;
    for (let i = 0; i < products.length; i += 100) {
      const batch = db.batch();
      products.slice(i, i + 100).forEach((p) => {
        batch.set(db.collection('products').doc(p.handle), p, { merge: true });
        count++;
      });
      await batch.commit();
    }
    const catBatch = db.batch();
    categories.forEach((c) => catBatch.set(db.collection('categories').doc(c.handle), c, { merge: true }));
    await catBatch.commit();
    res.json({ success: true, message: `Seeded ${count} products and ${categories.length} categories.` });
  } catch (err) {
    console.error('Seed error:', err);
    res.status(500).json({ error: 'Seeding failed' });
  }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Malformed JSON and oversized bodies get a clear 4xx instead of an HTML error page.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  res.status(status).json({ error: status === 413 ? 'Request too large.' : status < 500 ? 'Invalid request.' : 'Server error.' });
});

app.listen(PORT, () => {
  console.log(`[Ideal Pack Backend] Server running on http://localhost:${PORT}`);
  console.log(`[Ideal Pack Backend] Loaded ${products.length} products & ${categories.length} categories`);
  console.log(`[Ideal Pack Backend] Firebase target project: ${projectId}`);
});
