// The admin dashboard's data layer on Firebase: Firestore for data, Storage for images.
// It answers the same requests the pages make (`call('/products', { method: 'POST', body })`),
// so the pages don't depend on where data lives.
//
// Security is enforced by firestore.rules and storage.rules, which read the signed-in user's
// record in `admins/{uid}`. The checks here only give clear messages before a write is tried.
import { loadFirestore, loadStorage } from '../firebase';
import { api } from '../lib/api';
import bundledProducts from '../data/products.json';
import bundledCategories from '../data/categories.json';
import { InvalidRequest } from './shared/errors';
import { moveStock, normalizeCategory, normalizeProduct, repricePatch, sellsRetail } from './shared/product';
import { WHOLESALE_PRICES, joinWholesalePrices, skuConflict, splitWholesalePrices } from '../lib/productData';
import { ROLES, can, isRole, permissionsFor } from './shared/roles';
import { bannerInput, bulkPriceInput, categoryInput, couponInput, homepageInput, importInput, productInput, settingsInput, str } from './shared/validate';
import { paymentProblem, statusProblem } from './shared/orderRules';

const ENQUIRY_STATUSES = ['new', 'in_progress', 'replied', 'closed'];

export const DEFAULT_SETTINGS = {
  companyName: 'Ideal Pack',
  logoUrl: '',
  phone: '+971 6 564 2072',
  email: 'Info@idealpackstore.com',
  whatsapp: '+971 54 991 0027',
  address: 'Sharjah Industrial Area 12, Sharjah, UAE',
  social: { instagram: 'https://www.instagram.com/idealpack.uae/', facebook: 'https://www.facebook.com/profile.php?id=100092517775347', youtube: 'https://www.youtube.com/@idealpack2589' },
  currency: 'AED',
  delivery: { fee: 15, freeFrom: 200 },
  tax: { vatRate: 5, pricesInclude: true },
  footerText: 'Food packaging, foil, paper, cleaning and storage supplies for businesses and homes across the UAE, from our base in Sharjah.',
  seo: { title: '', description: '' },
  salesStartDate: '',
  minOrder: 0,
  businessHours: '',
  payments: { cashOnDelivery: true, bankTransfer: true, bankDetails: '' },
};
const DEFAULT_HOMEPAGE = {
  announcements: ['Free UAE delivery on orders over AED 200', 'Cash on delivery available across all 7 emirates', 'Buying in bulk? Ask our team for wholesale pricing'],
  sections: ['categories', 'trending', 'offers', 'best', 'promo', 'new', 'food', 'eco', 'recommended', 'why'].map((key, order) => ({ key, visible: true, order, title: '', handles: [] })),
  saleHero: { enabled: true, heading: 'Big Deals. Small Prices.', subtitle: 'Save more on your packaging essentials.' },
};

const now = () => new Date().toISOString();
const bad = (message, status = 400) => {
  throw new InvalidRequest(message, status);
};
// Firestore rejects `undefined`; a JSON round trip drops it (all stored values are plain data).
const plain = (value) => JSON.parse(JSON.stringify(value));
const orderStatus = (order) => (order.orderStatus === 'received' || !order.orderStatus ? 'pending' : order.orderStatus);
const randomId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** Turns Firestore's refusals into the same messages the pages already show. */
function explain(error) {
  if (error instanceof InvalidRequest) return error;
  const code = error?.code ?? '';
  if (code === 'permission-denied') return new InvalidRequest('Your role does not allow this action, or the security rules have not been deployed yet.', 403);
  if (code === 'unavailable' || code === 'deadline-exceeded') return Object.assign(new InvalidRequest('We could not reach the database. Check your connection and try again.', 503), { unavailable: true });
  if (code === 'not-found') return new InvalidRequest('That record no longer exists.', 404);
  if (code === 'failed-precondition' && /database .* does not exist|no database/i.test(error.message)) return new InvalidRequest('The Firestore database has not been created in Firebase yet.', 503);
  console.error('[Admin]', error);
  return new InvalidRequest(error?.message || 'Something went wrong. Please try again.', 500);
}

/**
 * The admin data layer for one signed-in staff member. `staff` comes from their
 * `admins/{uid}` record ({ role, ... }); everything they do is checked again by the rules.
 */
export function createAdminApi(user, staff) {
  let cache = null;
  let cachedAt = 0;
  const fsPromise = loadFirestore();
  const allow = (permission) => {
    if (!can(staff.role, permission)) bad('Your role does not allow this action.', 403);
  };

  const fb = async () => {
    const fs = await fsPromise;
    if (!fs) bad('Firebase is not set up on this site (VITE_FIREBASE_API_KEY, VITE_FIREBASE_APP_ID).', 503);
    return fs;
  };
  const ref = (fs, col, id) => fs.doc(fs.db, col, String(id));
  const all = async (col, { order, max } = {}) => {
    const fs = await fb();
    const parts = [fs.collection(fs.db, col)];
    if (order) parts.push(fs.orderBy(order, 'desc'));
    if (max) parts.push(fs.limit(max));
    const snap = await fs.getDocs(parts.length > 1 ? fs.query(...parts) : parts[0]);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  };
  const one = async (col, id) => {
    const fs = await fb();
    const snap = await fs.getDoc(ref(fs, col, id));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  };

  async function audit(action, target, details = {}) {
    try {
      const fs = await fb();
      await fs.setDoc(ref(fs, 'auditLogs', `${now().replace(/[^0-9]/g, '')}-${Math.random().toString(36).slice(2, 8)}`), plain({ at: now(), action, target: String(target ?? ''), details, uid: user.uid, email: user.email ?? null, role: staff.role }));
    } catch (error) {
      console.warn(`[Audit] Could not record ${action}: ${error.message}`);
    }
  }

  /** Products and categories from Firestore, or the bundled catalogue (read-only) before the import. */
  async function catalogue() {
    if (cache && Date.now() - cachedAt < 20_000) return cache;
    const [stored, categories, wholesalePrices] = await Promise.all([all('products'), all('categories'), all(WHOLESALE_PRICES)]);
    const inDatabase = stored.length > 0;
    // Wholesale prices are kept apart from the public record (see putProduct below); staff see both together.
    const priceIndex = new Map(wholesalePrices.map((prices) => [prices.id, prices]));
    const products = stored.map((product) => joinWholesalePrices(product, priceIndex.get(product.handle ?? product.id)));
    const list = (inDatabase ? products : bundledProducts).map(normalizeProduct);
    cache = {
      inDatabase,
      products: list,
      categories: (categories.length ? categories : bundledCategories).map(normalizeCategory).sort((a, b) => a.order - b.order),
      index: new Map(list.map((product) => [product.handle, product])),
    };
    cachedAt = Date.now();
    return cache;
  }
  const changed = () => {
    cache = null;
  };
  const requireDatabase = async () => {
    const data = await catalogue();
    if (!data.inDatabase) bad('The catalogue is not in the database yet. An admin can import it from the Retail products page first.', 409);
    return data;
  };

  /**
   * Asks the order server to follow up a change saved here: the status email, and the invoice
   * or credit note when one is due. The change itself is already saved; this never throws.
   * Returns { ok, ... } or { ok: false, error } so the page can say whether customers were emailed.
   */
  const followUp = async (path) => {
    try {
      return { ok: true, ...(await api(`/api/admin${path}`, { method: 'POST', token: await user.getIdToken(), timeout: 20000 })) };
    } catch (error) {
      return { ok: false, unavailable: Boolean(error.unavailable), error: error.message };
    }
  };

  // Wholesale prices never go into the public product record anyone can read: they are written to
  // wholesalePrices/{handle}, which only staff and approved wholesale accounts can read
  // (lib/productData.js, splitWholesalePrices; enforced by firestore.rules). `tx` is a transaction or a batch.
  const PRICE_FIELDS = ['channel', 'price', 'compare_at_price', 'variants', 'wholesale', 'wholesalePricesPrivate'];
  const putPrices = (fs, tx, handle, prices) => {
    if (prices) tx.set(ref(fs, WHOLESALE_PRICES, handle), plain({ ...prices, updatedAt: now() }));
    else tx.delete(ref(fs, WHOLESALE_PRICES, handle));
  };
  /** Saves a whole product record (with its prices): the public part and the private wholesale prices. */
  const putProduct = (fs, tx, handle, record, options) => {
    const { public: open, prices } = splitWholesalePrices(record);
    if (options) tx.set(ref(fs, 'products', handle), plain(open), options);
    else tx.set(ref(fs, 'products', handle), plain(open));
    putPrices(fs, tx, handle, prices);
    return open;
  };
  /** Changes some fields of a product (as staff see it, prices included). Price fields are split again. */
  const patchProduct = (fs, tx, product, patch) => {
    if (!Object.keys(patch).some((key) => PRICE_FIELDS.includes(key))) {
      tx.update(ref(fs, 'products', product.handle), patch);
      return;
    }
    const { public: open, prices } = splitWholesalePrices({ ...product, ...patch });
    const publicPatch = { ...patch };
    for (const key of PRICE_FIELDS) if (key in open) publicPatch[key] = open[key];
    tx.update(ref(fs, 'products', product.handle), plain(publicPatch));
    putPrices(fs, tx, product.handle, prices);
  };
  const deleteProduct = (fs, tx, handle) => {
    tx.delete(ref(fs, 'products', handle));
    tx.delete(ref(fs, WHOLESALE_PRICES, handle));
  };

  const movement = (fs, tx, { handle, sku, before, after, reason, ref: reference = null }) =>
    tx.set(ref(fs, 'inventoryMovements', randomId()), plain({ handle, sku: sku ?? '', change: after - before, before, after, reason, ref: reference, at: now(), by: user.email ?? user.uid }));

  // ---- Request handlers, matched by method and path ---------------------------------

  const routes = [
    ['GET', /^\/me$/, async () => ({ uid: user.uid, email: user.email, name: user.displayName, role: staff.role, roleName: ROLES[staff.role], permissions: permissionsFor(staff.role), store: 'firestore' })],

    ['GET', /^\/notifications$/, async () => {
      const items = [];
      if (can(staff.role, 'orders.read')) {
        const pending = (await all('orders', { order: 'createdAt', max: 200 })).filter((order) => orderStatus(order) === 'pending');
        if (pending.length) items.push({ id: 'orders', tone: 'info', text: `${pending.length} pending ${pending.length === 1 ? 'order' : 'orders'} to confirm`, to: '/admin/orders?status=pending' });
      }
      if (can(staff.role, 'customers.write')) {
        const waiting = (await all('customers')).filter((profile) => profile.wholesale?.status === 'pending');
        if (waiting.length) items.push({ id: 'wholesale', tone: 'warning', text: `${waiting.length} wholesale ${waiting.length === 1 ? 'request' : 'requests'} to review`, to: '/admin/wholesale' });
      }
      if (can(staff.role, 'enquiries.read')) {
        const fresh = (await all('inquiries', { order: 'createdAt', max: 200 })).filter((item) => item.type !== 'newsletter' && (item.status ?? 'new') === 'new');
        if (fresh.length) items.push({ id: 'enquiries', tone: 'info', text: `${fresh.length} new ${fresh.length === 1 ? 'enquiry' : 'enquiries'}`, to: '/admin/enquiries?status=new' });
      }
      if (can(staff.role, 'inventory.read')) {
        const { products } = await catalogue();
        const low = products.filter((p) => p.status !== 'archived' && p.stock != null && p.stock <= p.lowStockThreshold);
        const out = low.filter((p) => p.stock === 0);
        if (out.length) items.push({ id: 'out', tone: 'danger', text: `${out.length} ${out.length === 1 ? 'product is' : 'products are'} out of stock`, to: '/admin/inventory?stock=out' });
        if (low.length > out.length) items.push({ id: 'low', tone: 'warning', text: `${low.length - out.length} low on stock`, to: '/admin/inventory?stock=low' });
      }
      return items;
    }],

    // Products
    ['GET', /^\/products$/, async () => {
      allow('products.read');
      const { inDatabase, products, categories } = await catalogue();
      return { inDatabase, products, categories };
    }],
    ['POST', /^\/products$/, async ({ body }) => {
      allow('products.write');
      const { categories, products } = await requireDatabase();
      const product = productInput(body, { categories });
      const clash = skuConflict(product, products);
      if (clash) bad(clash, 409);
      const record = plain({ ...product, createdAt: now(), updatedAt: now() });
      const fs = await fb();
      await fs.runTransaction(fs.db, async (tx) => {
        if ((await tx.get(ref(fs, 'products', product.handle))).exists()) bad('A product with this slug already exists.', 409);
        putProduct(fs, tx, product.handle, record);
        if (product.stock != null) movement(fs, tx, { handle: product.handle, sku: product.sku, before: 0, after: product.stock, reason: 'Opening stock' });
      });
      changed();
      await audit('product.create', product.handle, { title: product.title, channel: product.channel });
      return normalizeProduct(record);
    }],
    ['PUT', /^\/products\/([^/]+)$/, async ({ body, params: [from] }) => {
      allow('products.write');
      const { categories, products } = await requireDatabase();
      const product = productInput(body, { categories });
      const clash = skuConflict(product, products, products.find((item) => item.handle === from));
      if (clash) bad(clash, 409);
      const fs = await fb();
      let saved;
      await fs.runTransaction(fs.db, async (tx) => {
        const existing = await tx.get(ref(fs, 'products', from));
        if (!existing.exists()) bad('Product not found.', 404);
        if (product.handle !== from && (await tx.get(ref(fs, 'products', product.handle))).exists()) bad('A product with this slug already exists.', 409);
        const before = existing.data().stock ?? null;
        saved = plain({ ...existing.data(), ...product, createdAt: existing.data().createdAt ?? now(), updatedAt: now() });
        if (product.handle !== from) deleteProduct(fs, tx, from);
        putProduct(fs, tx, product.handle, saved);
        if (product.stock != null && product.stock !== before) movement(fs, tx, { handle: product.handle, sku: product.sku, before: before ?? 0, after: product.stock, reason: 'Edited on product form' });
      });
      changed();
      await audit('product.update', product.handle, product.handle !== from ? { renamedFrom: from } : {});
      return normalizeProduct(saved);
    }],
    ['POST', /^\/products\/([^/]+)\/duplicate$/, async ({ params: [handle] }) => {
      allow('products.write');
      const { index } = await requireDatabase();
      const source = index.get(handle) ?? bad('Product not found.', 404);
      let copyHandle = `${source.handle}-copy`;
      for (let n = 2; index.has(copyHandle); n += 1) copyHandle = `${source.handle}-copy-${n}`;
      const copy = plain({ ...source, id: undefined, handle: copyHandle, title: `${source.title} (copy)`, sku: '', status: 'draft', stock: source.stock == null ? null : 0, createdAt: now(), updatedAt: now() });
      const fs = await fb();
      const batch = fs.writeBatch(fs.db);
      putProduct(fs, batch, copyHandle, copy);
      await batch.commit();
      changed();
      await audit('product.duplicate', copyHandle, { from: source.handle });
      return normalizeProduct(copy);
    }],
    ['DELETE', /^\/products\/([^/]+)$/, async ({ params: [handle], query }) => {
      allow('products.write');
      const { index } = await requireDatabase();
      if (!index.has(handle)) bad('Product not found.', 404);
      const fs = await fb();
      const permanent = query.get('permanent') === 'true';
      if (permanent) {
        allow('products.delete');
        const batch = fs.writeBatch(fs.db);
        deleteProduct(fs, batch, handle);
        await batch.commit();
      } else {
        await fs.updateDoc(ref(fs, 'products', handle), { status: 'archived', updatedAt: now() });
      }
      changed();
      await audit(permanent ? 'product.delete' : 'product.archive', handle);
      return { ok: true };
    }],
    ['POST', /^\/products\/bulk$/, async ({ body }) => {
      allow('products.write');
      const { index, categories } = await requireDatabase();
      const handles = (Array.isArray(body?.handles) ? body.handles : []).filter((value) => index.has(value)).slice(0, 450);
      if (!handles.length) bad('Select at least one product.');
      const patches = {
        activate: { status: 'active' },
        draft: { status: 'draft' },
        archive: { status: 'archived' },
        feature: (p) => ({ flags: { ...p.flags, featured: true } }),
        unfeature: (p) => ({ flags: { ...p.flags, featured: false } }),
        'channel-retail': { channel: 'retail' },
        'channel-wholesale': { channel: 'wholesale' },
        'channel-both': { channel: 'both' },
      };
      const fs = await fb();
      const batch = fs.writeBatch(fs.db);
      let count = handles.length;
      if (body.action === 'delete') {
        allow('products.delete');
        handles.forEach((handle) => deleteProduct(fs, batch, handle));
      } else if (body.action === 'price') {
        const { percent, target } = bulkPriceInput(body);
        count = 0;
        handles.forEach((handle) => {
          const patch = repricePatch(index.get(handle), percent, target);
          if (!patch) return;
          patchProduct(fs, batch, index.get(handle), { ...patch, updatedAt: now() });
          count += 1;
        });
        if (!count) bad(`None of the selected products has a ${target} price to change.`);
      } else if (body.action === 'category') {
        // Top-level categories only; a subcategory of the old category no longer applies.
        const category = categories.find((item) => item.handle === body.category && !item.parent);
        if (!category) bad('Choose a category.');
        handles.forEach((handle) => batch.update(ref(fs, 'products', handle), { category: category.handle, subcategory: null, updatedAt: now() }));
      } else if (body.action === 'in-stock' || body.action === 'out-of-stock') {
        // Counted stock decides availability by itself: only products without a stock count change here.
        const counted = (product) => (product.stock != null && product.stock !== '') || (product.variants ?? []).some((variant) => variant.stock != null && variant.stock !== '');
        const free = handles.filter((handle) => !counted(index.get(handle)));
        count = free.length;
        if (!count) bad('All the selected products have a stock count. Change their stock on each product instead.');
        free.forEach((handle) => batch.update(ref(fs, 'products', handle), { in_stock: body.action === 'in-stock', updatedAt: now() }));
      } else if (patches[body.action]) {
        handles.forEach((handle) => {
          const patch = typeof patches[body.action] === 'function' ? patches[body.action](index.get(handle)) : patches[body.action];
          patchProduct(fs, batch, index.get(handle), { ...patch, updatedAt: now() });
        });
      } else bad('Unknown bulk action.');
      await batch.commit();
      changed();
      await audit(`product.bulk.${body.action}`, `${count} products`, body.action === 'price' ? { handles, percent: body.percent, target: body.target } : body.action === 'category' ? { handles, category: body.category } : { handles });
      return { ok: true, count, skipped: handles.length - count };
    }],
    ['POST', /^\/products\/import$/, async ({ body }) => {
      allow('products.write');
      const { categories, products, index } = await requireDatabase();
      const { clean, summary } = importInput(body?.rows, { categories, products });
      if (body.dryRun || summary.errors.length) return summary;
      const fs = await fb();
      for (let i = 0; i < clean.length; i += 400) {
        const batch = fs.writeBatch(fs.db);
        // The row is merged into the product as staff see it (prices included), then split again.
        clean.slice(i, i + 400).forEach((product) => putProduct(fs, batch, product.handle, { ...(index.get(product.handle) ?? {}), ...product, updatedAt: now(), createdAt: index.get(product.handle)?.createdAt ?? now() }, { merge: true }));
        await batch.commit();
      }
      changed();
      await audit('product.import', `${clean.length} rows`, { creates: summary.creates, updates: summary.updates });
      return { ...summary, imported: clean.length };
    }],
    // One-time copy of the bundled catalogue into Firestore.
    ['POST', /^\/catalogue\/import$/, async () => {
      allow('catalogue.import');
      const data = await catalogue();
      if (data.inDatabase) bad('The catalogue is already in the database.', 409);
      const fs = await fb();
      const existingCategories = await all('categories');
      const writes = [
        ...(existingCategories.length ? [] : bundledCategories.map((category, order) => ['categories', category.handle, normalizeCategory(category, order)])),
        ...bundledProducts.map((product) => {
          const normal = normalizeProduct(product);
          return ['products', normal.handle, splitWholesalePrices({ ...normal, createdAt: now(), updatedAt: now() }).public];
        }),
      ];
      for (let i = 0; i < writes.length; i += 400) {
        const batch = fs.writeBatch(fs.db);
        writes.slice(i, i + 400).forEach(([col, id, value]) => batch.set(ref(fs, col, id), plain(value)));
        await batch.commit();
      }
      changed();
      await audit('catalogue.import', `${bundledProducts.length} products`);
      return { ok: true, products: bundledProducts.length, categories: bundledCategories.length };
    }],

    // Categories
    ['GET', /^\/categories$/, async () => (await catalogue()).categories],
    ['POST', /^\/categories$/, async ({ body }) => {
      allow('categories.write');
      const { categories } = await requireDatabase();
      const category = categoryInput(body, { categories });
      if (categories.some((item) => item.handle === category.handle)) bad('A category with this slug already exists.', 409);
      const fs = await fb();
      await fs.setDoc(ref(fs, 'categories', category.handle), plain({ ...category, createdAt: now() }));
      changed();
      await audit('category.create', category.handle);
      return category;
    }],
    ['POST', /^\/categories\/reorder$/, async ({ body }) => {
      allow('categories.write');
      const { categories } = await requireDatabase();
      const handles = Array.isArray(body?.handles) ? body.handles : bad('Missing order.');
      const known = new Set(categories.map((item) => item.handle));
      if (handles.some((value) => !known.has(value))) bad('Unknown category in the new order.');
      const fs = await fb();
      const batch = fs.writeBatch(fs.db);
      handles.forEach((handle, order) => batch.update(ref(fs, 'categories', handle), { order }));
      await batch.commit();
      changed();
      await audit('category.reorder', `${handles.length} categories`);
      return { ok: true };
    }],
    ['PUT', /^\/categories\/([^/]+)$/, async ({ body, params: [from] }) => {
      allow('categories.write');
      const { categories, products } = await requireDatabase();
      if (!categories.some((item) => item.handle === from)) bad('Category not found.', 404);
      const category = categoryInput({ ...body, handle: from }, { categories, editing: from });
      if (category.parent && categories.some((item) => item.parent === from)) bad('A category with subcategories cannot become a subcategory.');
      if (category.parent && products.some((product) => product.category === from)) bad('Move this category’s products first: products sit in top-level categories, with an optional subcategory.');
      const fs = await fb();
      await fs.setDoc(ref(fs, 'categories', from), plain({ ...category, updatedAt: now() }), { merge: true });
      changed();
      await audit('category.update', from);
      return category;
    }],
    ['DELETE', /^\/categories\/([^/]+)$/, async ({ params: [target] }) => {
      allow('categories.write');
      const { categories, products } = await requireDatabase();
      if (products.some((product) => product.category === target || product.subcategory === target)) bad('This category still has products. Move or archive them first, or disable the category instead.', 409);
      if (categories.some((item) => item.parent === target)) bad('Delete or move its subcategories first.', 409);
      const fs = await fb();
      await fs.deleteDoc(ref(fs, 'categories', target));
      changed();
      await audit('category.delete', target);
      return { ok: true };
    }],

    // Inventory
    ['GET', /^\/inventory\/movements$/, async ({ query }) => {
      allow('inventory.read');
      const list = await all('inventoryMovements', { order: 'at', max: 1000 });
      const handle = query.get('handle');
      return handle ? list.filter((item) => item.handle === handle) : list.slice(0, 300);
    }],
    ['POST', /^\/inventory\/adjust$/, async ({ body }) => {
      allow('inventory.write');
      await requireDatabase();
      const handle = str(body?.handle, 'Product', { min: 1, max: 250 });
      const mode = ['add', 'remove', 'set'].includes(body?.mode) ? body.mode : bad('Choose add, remove or set.');
      const quantity = Number(body?.quantity);
      if (!Number.isInteger(quantity) || quantity < 0) bad('Quantity must be a whole number.');
      if (mode !== 'set' && quantity === 0) bad('Enter a quantity above zero.');
      const reason = str(body?.reason, 'Reason', { min: 2, max: 200 });
      const fs = await fb();
      let result;
      // One transaction: two adjustments at the same time can't overwrite each other.
      await fs.runTransaction(fs.db, async (tx) => {
        const snap = await tx.get(ref(fs, 'products', handle));
        if (!snap.exists()) bad('Product not found.', 404);
        const product = snap.data();
        const before = product.stock ?? 0;
        const after = mode === 'set' ? quantity : mode === 'add' ? before + quantity : before - quantity;
        if (after < 0) bad(`Only ${before} in stock: you can remove at most ${before}.`, 409);
        const patch = { stock: after, in_stock: after > 0, updatedAt: now() };
        if (body.lowStockThreshold !== '' && body.lowStockThreshold != null) {
          const value = Number(body.lowStockThreshold);
          if (!Number.isInteger(value) || value < 0) bad('The low stock threshold must be a whole number.');
          patch.lowStockThreshold = value;
        }
        tx.update(ref(fs, 'products', handle), patch);
        movement(fs, tx, { handle, sku: product.sku, before, after, reason });
        result = { handle, before, after };
      });
      changed();
      await audit('inventory.adjust', handle, result);
      return result;
    }],

    // Orders
    ['GET', /^\/orders$/, async () => {
      allow('orders.read');
      return (await all('orders', { order: 'createdAt', max: 5000 })).map((order) => ({ ...order, orderStatus: orderStatus(order) }));
    }],
    ['GET', /^\/orders\/([^/]+)$/, async ({ params: [id] }) => {
      allow('orders.read');
      const order = (await one('orders', id)) ?? bad('Order not found.', 404);
      return { ...order, orderStatus: orderStatus(order) };
    }],
    ['PATCH', /^\/orders\/([^/]+)$/, async ({ body, params: [id] }) => {
      allow('orders.write');
      const fs = await fb();
      let updated;
      await fs.runTransaction(fs.db, async (tx) => {
        const snap = await tx.get(ref(fs, 'orders', id));
        if (!snap.exists()) bad('Order not found.', 404);
        const order = snap.data();
        const current = orderStatus(order);
        const patch = { updatedAt: now() };
        const history = [...(order.statusHistory ?? [])];
        let restock = [];
        if (body.status && body.status !== current) {
          const statusIssue = statusProblem(current, body.status);
          if (statusIssue) bad(statusIssue.message, statusIssue.status);
          patch.orderStatus = body.status;
          history.push({ status: body.status, at: now(), by: user.email, note: str(body.note, 'Note', { max: 300 }) });
          if (['cancelled', 'returned'].includes(body.status) && !order.restocked) {
            restock = (order.items ?? []).filter((line) => line.stockTracked);
            patch.restocked = true;
          }
        }
        if (body.tracking) {
          patch.tracking = { carrier: str(body.tracking.carrier, 'Carrier', { max: 80 }), number: str(body.tracking.number, 'Tracking number', { max: 80 }), url: str(body.tracking.url, 'Tracking link', { max: 300 }) };
          if (patch.tracking.url && !/^https:\/\//i.test(patch.tracking.url)) bad('The tracking link must start with https://.');
        }
        if (body.paymentStatus && body.paymentStatus !== order.paymentStatus) {
          const reference = str(body.paymentReference, 'Payment reference', { max: 120 });
          // Status order, offline methods only, and proof for "paid" (see orderRules).
          const paymentIssue = paymentProblem({ method: order.paymentMethod, current: order.paymentStatus ?? 'pending', next: body.paymentStatus, reference, orderStatus: patch.orderStatus ?? current });
          if (paymentIssue) bad(paymentIssue.message, paymentIssue.status);
          patch.paymentStatus = body.paymentStatus;
          patch.paymentReference = reference || order.paymentReference || '';
          history.push({ payment: body.paymentStatus, at: now(), by: user.email, note: reference });
        }
        const handles = [...new Set(restock.map((line) => line.handle))];
        const products = await Promise.all(handles.map((handle) => tx.get(ref(fs, 'products', handle))));
        handles.forEach((handle, i) => {
          const back = products[i].exists() ? moveStock(products[i].data(), restock.filter((line) => line.handle === handle), 1) : null;
          if (!back?.patch) return;
          tx.update(ref(fs, 'products', handle), { ...back.patch, updatedAt: now() });
          back.moves.forEach(({ sku, before, after }) => movement(fs, tx, { handle, sku, before, after, reason: `Order ${patch.orderStatus}`, ref: id }));
        });
        patch.statusHistory = history;
        tx.update(ref(fs, 'orders', id), plain(patch));
        updated = { id, ...order, ...patch };
      });
      changed();
      await audit('order.update', id, { status: body.status ?? null, paymentStatus: body.paymentStatus ?? null, tracking: Boolean(body.tracking) });
      // Emails and invoices only follow a status or payment change, not a tracking edit.
      if (!body.status && !body.paymentStatus) return updated;
      const notification = await followUp(`/orders/${encodeURIComponent(id)}/notify`);
      return { ...updated, ...(notification.invoice ? { invoice: notification.invoice } : {}), ...(notification.creditNote ? { creditNote: notification.creditNote } : {}), notification };
    }],

    // Customers: business profiles plus everyone who has ordered. (Sign-in accounts without
    // orders or a profile can only be listed with the Admin SDK, so they don't appear here.)
    ['GET', /^\/customers$/, async () => {
      allow('customers.read');
      const [profiles, orders] = await Promise.all([all('customers'), all('orders', { order: 'createdAt', max: 5000 })]);
      const byKey = new Map();
      const entry = (key) => {
        if (!byKey.has(key)) byKey.set(key, { key, uid: null, name: '', email: '', phone: '', business: null, wholesale: { status: 'none' }, registeredAt: null, disabled: false, orders: [], totalSpent: 0, addresses: [] });
        return byKey.get(key);
      };
      // Profiles: everyone who has signed in on the store (customers/{uid}).
      profiles.forEach((profile) => {
        const row = entry((profile.email || profile.id).toLowerCase());
        const w = profile.wholesale ?? (profile.businessName ? { status: 'pending', businessName: profile.businessName, emirate: profile.emirate, area: profile.area, address: profile.address, phone: profile.phone } : { status: 'none' });
        // Customer and wholesale accounts are separate (older profiles: wholesale if they ever applied).
        row.accountType = profile.accountType === 'wholesale' || profile.accountType === 'customer' ? profile.accountType : w.status === 'none' ? 'customer' : 'wholesale';
        Object.assign(row, { uid: profile.uid ?? profile.id, email: profile.email ?? '', name: profile.name || profile.contactName || w.contactName || '', phone: profile.phone || w.phone || '', registeredAt: profile.createdAt ?? profile.updatedAt ?? null, wholesale: w, disabled: profile.blocked === true });
        if (w.businessName) row.business = { name: w.businessName, emirate: w.emirate, area: w.area, address: w.address, tradeLicense: w.tradeLicense ?? '' };
        (profile.addresses ?? []).forEach((a) => {
          const text = [a.buildingVilla, a.address, a.city, a.emirate].filter(Boolean).join(', ');
          if (text && !row.addresses.includes(text)) row.addresses.push(text);
        });
      });
      orders.forEach((order) => {
        const email = (order.customer?.email ?? '').toLowerCase();
        if (!email) return;
        const row = entry(email);
        row.email ||= email;
        row.name ||= order.customer?.name ?? '';
        row.phone ||= order.customer?.phone ?? '';
        row.uid ||= order.customerUid ?? null;
        row.registeredAt ??= order.createdAt;
        const status = orderStatus(order);
        row.orders.push({ id: order.id, createdAt: order.createdAt, totalAmount: order.totalAmount, status, channel: order.channel ?? 'retail' });
        if (!['cancelled', 'returned'].includes(status)) row.totalSpent += order.totalAmount ?? 0;
        // Each different delivery address the customer has used, newest first.
        const a = order.shippingAddress ?? {};
        const address = [a.buildingVilla, a.address, a.city, a.emirate].filter(Boolean).join(', ');
        if (address && !row.addresses.includes(address)) row.addresses.push(address);
      });
      return [...byKey.values()]
        .map((row) => {
          const purchases = row.orders.filter((order) => !['cancelled', 'returned'].includes(order.status)).length;
          // New: one purchase so far. Returning: two or more.
          return { ...row, type: row.accountType === 'wholesale' ? 'business' : 'retail', totalSpent: Math.round(row.totalSpent * 100) / 100, guest: !row.uid, purchases, loyalty: purchases >= 2 ? 'returning' : purchases === 1 ? 'new' : 'none', lastOrderAt: row.orders.reduce((last, order) => (String(order.createdAt) > last ? String(order.createdAt) : last), '') || null };
        })
        .sort((a, b) => String(b.registeredAt ?? '').localeCompare(String(a.registeredAt ?? '')));
    }],
    // Approves or rejects a wholesale request (admins only; firestore.rules check the same).
    ['PATCH', /^\/customers\/([^/]+)\/wholesale$/, async ({ body, params: [uid] }) => {
      allow('customers.write');
      const status = body?.status;
      if (!['approved', 'rejected'].includes(status)) bad('Choose approve or reject.');
      const note = str(body?.note, 'Note', { max: 300 });
      const fs = await fb();
      let saved;
      await fs.runTransaction(fs.db, async (tx) => {
        const snap = await tx.get(ref(fs, 'customers', uid));
        if (!snap.exists()) bad('Customer not found.', 404);
        const current = snap.data().wholesale ?? { status: 'none' };
        if (!current.businessName) bad('This customer hasn’t sent shop details.', 409);
        saved = { ...current, status, note, reviewedAt: now(), reviewedBy: user.email };
        tx.update(ref(fs, 'customers', uid), plain({ wholesale: saved, updatedAt: now() }));
      });
      await audit(`customer.wholesale.${status}`, uid, { note });
      return { ...saved, notification: await followUp(`/customers/${encodeURIComponent(uid)}/wholesale-email`) };
    }],
    // Blocks or unblocks online ordering for a customer (admins only; firestore.rules check the
    // same). The order server refuses orders from a blocked account or its email. Disabling the
    // sign-in itself needs the Firebase console (Authentication → Users).
    ['PATCH', /^\/customers\/([^/]+)$/, async ({ body, params: [uid] }) => {
      allow('customers.write');
      if (typeof body?.blocked !== 'boolean') bad('Choose block or unblock.');
      const fs = await fb();
      (await one('customers', uid)) ?? bad('This customer has no account profile.', 404);
      await fs.updateDoc(ref(fs, 'customers', uid), { blocked: body.blocked, updatedAt: now() });
      await audit(body.blocked ? 'customer.block' : 'customer.unblock', uid, { note: str(body.note, 'Note', { max: 300 }) });
      return { uid, blocked: body.blocked };
    }],

    // Banners and homepage
    ['GET', /^\/banners$/, async () => {
      allow('content.write');
      return all('banners');
    }],
    ['POST', /^\/banners$/, async ({ body }) => {
      allow('content.write');
      const banner = bannerInput(body);
      await checkHomeSlots(banner, null);
      const id = `${banner.placement}-${Date.now().toString(36)}`;
      const fs = await fb();
      await fs.setDoc(ref(fs, 'banners', id), plain({ ...banner, createdAt: now(), updatedAt: now() }));
      await audit('banner.create', id, { placement: banner.placement });
      return { id, ...banner };
    }],
    ['PUT', /^\/banners\/([^/]+)$/, async ({ body, params: [id] }) => {
      allow('content.write');
      if (!(await one('banners', id))) bad('Banner not found.', 404);
      const banner = bannerInput(body);
      await checkHomeSlots(banner, id);
      const fs = await fb();
      await fs.setDoc(ref(fs, 'banners', id), plain({ ...banner, updatedAt: now() }), { merge: true });
      await audit('banner.update', id);
      return { id, ...banner };
    }],
    ['DELETE', /^\/banners\/([^/]+)$/, async ({ params: [id] }) => {
      allow('content.write');
      const fs = await fb();
      await fs.deleteDoc(ref(fs, 'banners', id));
      await audit('banner.delete', id);
      return { ok: true };
    }],
    ['GET', /^\/homepage$/, async () => {
      allow('content.write');
      return (await one('settings', 'homepage')) ?? DEFAULT_HOMEPAGE;
    }],
    ['PUT', /^\/homepage$/, async ({ body }) => {
      allow('content.write');
      const { index } = await catalogue();
      const isRetailHandle = (value) => {
        const product = index.get(value);
        return Boolean(product && product.status === 'active' && sellsRetail(product));
      };
      const homepage = homepageInput(body, { isRetailHandle });
      const fs = await fb();
      await fs.setDoc(ref(fs, 'settings', 'homepage'), plain({ ...homepage, updatedAt: now() }));
      await audit('homepage.update', 'homepage');
      return homepage;
    }],

    // Coupons
    ['GET', /^\/coupons$/, async () => {
      allow('offers.read');
      return all('coupons');
    }],
    ['POST', /^\/coupons$/, async ({ body }) => {
      allow('offers.write');
      const coupon = couponInput(body);
      if (await one('coupons', coupon.code)) bad('A coupon with this code already exists.', 409);
      const fs = await fb();
      await fs.setDoc(ref(fs, 'coupons', coupon.code), plain({ ...coupon, used: 0, createdAt: now() }));
      await audit('coupon.create', coupon.code);
      return coupon;
    }],
    ['PUT', /^\/coupons\/([^/]+)$/, async ({ body, params: [code] }) => {
      allow('offers.write');
      const existing = (await one('coupons', code)) ?? bad('Coupon not found.', 404);
      const coupon = couponInput({ ...body, code });
      const fs = await fb();
      await fs.setDoc(ref(fs, 'coupons', code), plain({ ...coupon, used: existing.used ?? 0, updatedAt: now() }), { merge: true });
      await audit('coupon.update', code);
      return { ...coupon, used: existing.used ?? 0 };
    }],
    ['DELETE', /^\/coupons\/([^/]+)$/, async ({ params: [code] }) => {
      allow('offers.write');
      const fs = await fb();
      await fs.deleteDoc(ref(fs, 'coupons', code));
      await audit('coupon.delete', code);
      return { ok: true };
    }],
    // Switches a coupon on or off without changing anything else.
    ['PATCH', /^\/coupons\/([^/]+)$/, async ({ body, params: [code] }) => {
      allow('offers.write');
      if (typeof body?.active !== 'boolean') bad('Choose active or inactive.');
      const fs = await fb();
      (await one('coupons', code)) ?? bad('Coupon not found.', 404);
      await fs.updateDoc(ref(fs, 'coupons', code), { active: body.active, updatedAt: now() });
      await audit(body.active ? 'coupon.activate' : 'coupon.deactivate', code);
      return { code, active: body.active };
    }],
    // Usage history: every order that used the coupon (written by the order server).
    ['GET', /^\/coupons\/([^/]+)\/uses$/, async ({ params: [code] }) => {
      allow('offers.read');
      const fs = await fb();
      const snap = await fs.getDocs(fs.query(fs.collection(fs.db, 'couponUses'), fs.where('code', '==', code)));
      return snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })).sort((a, b) => String(b.at ?? '').localeCompare(String(a.at ?? '')));
    }],

    // Enquiries
    ['GET', /^\/enquiries$/, async () => {
      allow('enquiries.read');
      return (await all('inquiries', { order: 'createdAt', max: 2000 })).map((item) => ({ ...item, status: item.status ?? 'new' }));
    }],
    ['PATCH', /^\/enquiries\/([^/]+)$/, async ({ body, params: [id] }) => {
      allow('enquiries.write');
      const existing = (await one('inquiries', id)) ?? bad('Enquiry not found.', 404);
      const patch = { updatedAt: now() };
      if (body?.status) {
        if (!ENQUIRY_STATUSES.includes(body.status)) bad('Unknown status.');
        patch.status = body.status;
      }
      const note = str(body?.note, 'Note', { max: 1000, multiline: true });
      if (note) patch.notes = [...(existing.notes ?? []), { text: note, at: now(), by: user.email }];
      const fs = await fb();
      await fs.updateDoc(ref(fs, 'inquiries', id), plain(patch));
      await audit('enquiry.update', id, { status: patch.status ?? null });
      return { ...existing, ...patch, status: patch.status ?? existing.status ?? 'new' };
    }],

    // Settings, team, audit
    ['GET', /^\/settings$/, async () => {
      allow('settings.read');
      const site = await one('settings', 'site');
      return { ...DEFAULT_SETTINGS, ...(site ?? {}), inDatabase: (await catalogue()).inDatabase };
    }],
    // The sales launch date, for every staff role's dashboard (settings/site is public anyway).
    ['GET', /^\/sales-start$/, async () => ({ salesStartDate: (await one('settings', 'site'))?.salesStartDate ?? '' })],
    ['PUT', /^\/settings$/, async ({ body }) => {
      allow('settings.write');
      const settings = settingsInput(body);
      const fs = await fb();
      await fs.setDoc(ref(fs, 'settings', 'site'), plain({ ...settings, updatedAt: now() }));
      await audit('settings.update', 'site');
      return settings;
    }],
    ['GET', /^\/team$/, async () => {
      allow('team.manage');
      return (await all('admins')).map((member) => ({ uid: member.id, email: member.email ?? '', name: member.name ?? '', role: member.role, disabled: member.active === false }));
    }],
    // Gives an account a staff role (by its user ID), changes it, or removes it (role: null).
    ['POST', /^\/team$/, async ({ body }) => {
      allow('team.manage');
      const uid = str(body?.uid, 'Account ID', { min: 6, max: 128 });
      if (!/^[A-Za-z0-9_-]+$/.test(uid)) bad('The account ID can only contain letters, numbers, - and _. Copy it from the “no access” screen or Firebase → Authentication → Users.');
      if (uid === user.uid) bad('You cannot change your own role.');
      const role = body?.role ?? null;
      if (role !== null && !isRole(role)) bad('Unknown role.');
      const fs = await fb();
      if (role === null) {
        await fs.deleteDoc(ref(fs, 'admins', uid));
      } else {
        const email = str(body?.email, 'Email', { max: 200 }).toLowerCase();
        await fs.setDoc(ref(fs, 'admins', uid), plain({ role, email, active: true, updatedAt: now(), updatedBy: user.uid }), { merge: true });
      }
      await audit(role ? 'team.role' : 'team.remove', uid, { role });
      return { uid, role };
    }],
    ['GET', /^\/audit$/, async () => {
      allow('audit.read');
      return all('auditLogs', { order: 'at', max: 300 });
    }],
  ];

  async function checkHomeSlots(banner, id) {
    if (banner.placement !== 'home' || !banner.active) return;
    const others = (await all('banners')).filter((item) => item.id !== id && item.placement === 'home' && item.active);
    if (others.length >= 2) bad('The homepage shows two hero slides. Turn another homepage banner off first.', 409);
  }

  /** `call(path, { method, body })`: the interface the dashboard pages use. */
  return async function call(path, { method = 'GET', body } = {}) {
    const [pathname, search = ''] = path.split('?');
    const route = routes.find(([m, pattern]) => m === method && pattern.test(pathname));
    if (!route) throw new InvalidRequest(`Unknown admin request: ${method} ${pathname}`, 404);
    const params = pathname.match(route[1]).slice(1).map(decodeURIComponent);
    try {
      return await route[2]({ body, params, query: new URLSearchParams(search) });
    } catch (error) {
      throw explain(error);
    }
  };
}

/** The staff record for a signed-in user, or null when they have no admin access. */
export async function readStaff(user) {
  const fs = await loadFirestore();
  if (!fs) throw new InvalidRequest('Firebase is not set up on this site.', 503);
  try {
    const snap = await fs.getDoc(fs.doc(fs.db, 'admins', user.uid));
    const data = snap.exists() ? snap.data() : null;
    return data && isRole(data.role) && data.active !== false ? data : null;
  } catch (error) {
    throw explain(error);
  }
}


/** Uploads one image to Firebase Storage (catalog/<folder>/…); the rules check the role, type and size. */
export async function uploadToStorage(file, folder) {
  if (!['products', 'categories', 'banners', 'brand'].includes(folder)) throw new Error('Unknown upload folder.');
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Please choose a JPG, PNG or WebP image.');
  if (file.size > 5 * 1024 * 1024) throw new Error('Images can be up to 5 MB.');
  const st = await loadStorage();
  if (!st) throw new Error('Firebase is not set up on this site.');
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[file.type];
  const target = st.ref(st.storage, `catalog/${folder}/${randomId()}.${ext}`);
  try {
    await st.uploadBytes(target, file, { contentType: file.type, cacheControl: 'public, max-age=31536000, immutable' });
    return await st.getDownloadURL(target);
  } catch (error) {
    if (error.code === 'storage/unauthorized') throw new Error('Upload refused: your role can’t upload images here, or the Storage rules are not deployed yet.', { cause: error });
    if (error.code === 'storage/unknown' || error.code === 'storage/bucket-not-found') throw new Error('Firebase Storage is not set up for this project yet. You can paste an image link instead.', { cause: error });
    throw new Error(error.message, { cause: error });
  }
}
