// The admin API: /api/admin/*. Every route needs a signed-in staff member (a role on their
// token, or their admins/{uid} record in the store) and the permission for that action (lib/roles.js).
import express from 'express';
import { InvalidRequest } from '../lib/orders.js';
import { audit } from '../lib/adminAuth.js';
import { moveStock, normalizeCategory, normalizeProduct, repricePatch, sellsRetail } from '../lib/product.js';
import { WHOLESALE_PRICES, skuConflict, splitWholesalePrices } from '../lib/productData.js';
import { ROLES, isRole, permissionsFor } from '../lib/roles.js';
import { Conflict } from '../lib/store.js';
import { bannerInput, bulkPriceInput, categoryInput, couponInput, homepageInput, importInput, productInput, settingsInput, str } from '../lib/validate.js';
import { ORDER_STATUSES, paymentProblem, statusProblem } from '../lib/orderRules.js';
import { addNotificationRoutes } from './notifications.js';

export { ORDER_STATUSES };
// Orders saved before statuses existed were "received".
export const orderStatus = (order) => (order.orderStatus === 'received' || !order.orderStatus ? 'pending' : order.orderStatus);
const ENQUIRY_STATUSES = ['new', 'in_progress', 'replied', 'closed'];

const now = () => new Date().toISOString();
const bad = (message, status = 400) => {
  throw new InvalidRequest(message, status);
};

export function adminRouter({ store, catalog, auth, bundled, saveImage, notifications, delivery }) {
  const router = express.Router();
  const { requireStaff, allow } = auth;

  // Wraps async handlers: validation errors become 4xx, anything else a logged 500.
  const handle = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof InvalidRequest) return res.status(err.status).json({ error: err.message });
      if (err instanceof Conflict) return res.status(409).json({ error: 'That record already exists.' });
      console.error(`[Admin] ${req.method} ${req.originalUrl} failed:`, err);
      res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
    }
  };

  router.use(requireStaff);

  const changed = () => catalog.invalidate();
  const requireDatabase = async () => {
    const data = await catalog.load();
    if (!data.inDatabase) bad('The catalogue is not in the database yet. An admin can import it from the Retail products page first.', 409);
    return data;
  };

  // ---- Session ---------------------------------------------------------------------

  router.get('/me', (req, res) => {
    res.json({ ...req.staff, roleName: ROLES[req.staff.role], permissions: permissionsFor(req.staff.role), store: store.name });
  });

  router.get(
    '/notifications',
    handle(async (req, res) => {
      const perms = permissionsFor(req.staff.role);
      const items = [];
      if (perms.includes('orders.read')) {
        const orders = await store.all('orders', { orderBy: 'createdAt', limit: 200 });
        const pending = orders.filter((order) => orderStatus(order) === 'pending');
        if (pending.length) items.push({ id: 'orders', tone: 'info', text: `${pending.length} pending ${pending.length === 1 ? 'order' : 'orders'} to confirm`, to: '/admin/orders?status=pending', at: pending[0].createdAt });
      }
      if (perms.includes('enquiries.read')) {
        const enquiries = (await store.all('inquiries', { orderBy: 'createdAt', limit: 200 })).filter((item) => item.type !== 'newsletter' && (item.status ?? 'new') === 'new');
        if (enquiries.length) items.push({ id: 'enquiries', tone: 'info', text: `${enquiries.length} new ${enquiries.length === 1 ? 'enquiry' : 'enquiries'}`, to: '/admin/enquiries?status=new', at: enquiries[0].createdAt });
      }
      if (perms.includes('inventory.read')) {
        const { products } = await catalog.load();
        const low = products.filter((product) => product.status !== 'archived' && product.stock != null && product.stock <= product.lowStockThreshold);
        const out = low.filter((product) => product.stock === 0);
        if (out.length) items.push({ id: 'out', tone: 'danger', text: `${out.length} ${out.length === 1 ? 'product is' : 'products are'} out of stock`, to: '/admin/inventory?stock=out' });
        if (low.length > out.length) items.push({ id: 'low', tone: 'warning', text: `${low.length - out.length} ${low.length - out.length === 1 ? 'product is' : 'products are'} low on stock`, to: '/admin/inventory?stock=low' });
      }
      res.json(items);
    }),
  );

  // ---- Products ----------------------------------------------------------------------

  router.get(
    '/products',
    allow('products.read'),
    handle(async (req, res) => {
      const data = await catalog.load();
      res.json({ inDatabase: data.inDatabase, products: data.products, categories: data.categories });
    }),
  );

  // Wholesale prices never go into the public product record (the public catalogue): they are
  // saved to wholesalePrices/{handle}, which only staff and approved wholesale accounts can read. The catalogue (lib/catalog.js) joins the two again for staff and for orders.
  // `target` is the store or a transaction: both have set, create, update and remove.
  const PRICE_FIELDS = ['channel', 'price', 'compare_at_price', 'variants', 'wholesale', 'wholesalePricesPrivate'];
  const split = (record) => {
    const { public: open, prices } = splitWholesalePrices(record);
    return { open, prices: prices && { ...prices, updatedAt: now() } };
  };
  const savePrices = (target, productHandle, prices) => (prices ? target.set(WHOLESALE_PRICES, productHandle, prices) : target.remove(WHOLESALE_PRICES, productHandle));
  const removeProduct = (target, productHandle) => Promise.all([target.remove('products', productHandle), target.remove(WHOLESALE_PRICES, productHandle)]);
  /** Changes some fields of a product (as the catalogue has it, prices included). Price fields are split again. */
  const patchProduct = async (product, patch) => {
    if (!Object.keys(patch).some((key) => PRICE_FIELDS.includes(key))) return store.update('products', product.handle, patch);
    const { open, prices } = split({ ...product, ...patch });
    const publicPatch = { ...patch };
    for (const key of PRICE_FIELDS) if (key in open) publicPatch[key] = open[key];
    await store.update('products', product.handle, publicPatch);
    await savePrices(store, product.handle, prices);
  };

  const recordMovement = (tx, { handle: productHandle, sku, before, after, reason, req, ref = null }) =>
    tx.create('inventoryMovements', `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, {
      handle: productHandle,
      sku: sku ?? '',
      change: after - before,
      before,
      after,
      reason,
      ref,
      at: now(),
      by: req?.staff?.email ?? 'system',
    });

  router.post(
    '/products',
    allow('products.write'),
    handle(async (req, res) => {
      const { categories, products } = await requireDatabase();
      const product = productInput(req.body, { categories });
      const clash = skuConflict(product, products);
      if (clash) bad(clash, 409);
      const record = { ...product, createdAt: now(), updatedAt: now() };
      await store.transaction(async (tx) => {
        if (await tx.get('products', product.handle)) bad('A product with this slug already exists.', 409);
        const { open, prices } = split(record);
        tx.create('products', product.handle, open);
        savePrices(tx, product.handle, prices);
        if (product.stock != null) recordMovement(tx, { handle: product.handle, sku: product.sku, before: 0, after: product.stock, reason: 'Opening stock', req });
      });
      changed();
      await audit(store, req, 'product.create', product.handle, { title: product.title, channel: product.channel });
      res.status(201).json(normalizeProduct(record));
    }),
  );

  router.put(
    '/products/:handle',
    allow('products.write'),
    handle(async (req, res) => {
      const { categories, products } = await requireDatabase();
      const product = productInput(req.body, { categories });
      const from = req.params.handle;
      const clash = skuConflict(product, products, products.find((item) => item.handle === from));
      if (clash) bad(clash, 409);
      let saved;
      await store.transaction(async (tx) => {
        const existing = await tx.get('products', from);
        if (!existing) bad('Product not found.', 404);
        if (product.handle !== from && (await tx.get('products', product.handle))) bad('A product with this slug already exists.', 409);
        saved = { ...existing, ...product, id: undefined, createdAt: existing.createdAt ?? now(), updatedAt: now() };
        delete saved.id;
        const before = existing.stock ?? null;
        const { open, prices } = split(saved);
        if (product.handle !== from) {
          tx.create('products', product.handle, open);
          tx.remove('products', from);
          tx.remove(WHOLESALE_PRICES, from);
        } else {
          tx.set('products', from, open);
        }
        savePrices(tx, product.handle, prices);
        if (product.stock != null && product.stock !== before) {
          recordMovement(tx, { handle: product.handle, sku: product.sku, before: before ?? 0, after: product.stock, reason: 'Edited on product form', req });
        }
      });
      changed();
      await audit(store, req, 'product.update', product.handle, { renamedFrom: product.handle !== from ? from : undefined });
      res.json(normalizeProduct(saved));
    }),
  );

  router.post(
    '/products/:handle/duplicate',
    allow('products.write'),
    handle(async (req, res) => {
      const { index } = await requireDatabase();
      const source = index.get(req.params.handle);
      if (!source) bad('Product not found.', 404);
      let copyHandle = `${source.handle}-copy`;
      for (let n = 2; index.has(copyHandle); n += 1) copyHandle = `${source.handle}-copy-${n}`;
      const { id, ...rest } = source; // eslint-disable-line no-unused-vars
      const copy = { ...rest, handle: copyHandle, title: `${source.title} (copy)`, sku: '', status: 'draft', stock: source.stock == null ? null : 0, createdAt: now(), updatedAt: now() };
      const { open, prices } = split(copy);
      await store.create('products', copyHandle, open);
      await savePrices(store, copyHandle, prices);
      changed();
      await audit(store, req, 'product.duplicate', copyHandle, { from: source.handle });
      res.status(201).json(normalizeProduct(copy));
    }),
  );

  router.delete(
    '/products/:handle',
    allow('products.write'),
    handle(async (req, res) => {
      const { index } = await requireDatabase();
      if (!index.has(req.params.handle)) bad('Product not found.', 404);
      const hard = req.query.permanent === 'true';
      if (hard) {
        if (!permissionsFor(req.staff.role).includes('products.delete')) bad('Only admins can delete products permanently. Archive it instead.', 403);
        await removeProduct(store, req.params.handle);
      } else {
        await store.update('products', req.params.handle, { status: 'archived', updatedAt: now() });
      }
      changed();
      await audit(store, req, hard ? 'product.delete' : 'product.archive', req.params.handle);
      res.json({ ok: true });
    }),
  );

  router.post(
    '/products/bulk',
    allow('products.write'),
    handle(async (req, res) => {
      const { index } = await requireDatabase();
      const handles = Array.isArray(req.body?.handles) ? req.body.handles.filter((value) => index.has(value)).slice(0, 500) : [];
      if (!handles.length) bad('Select at least one product.');
      const action = req.body?.action;
      const patches = {
        activate: { status: 'active' },
        draft: { status: 'draft' },
        archive: { status: 'archived' },
        feature: (product) => ({ flags: { ...product.flags, featured: true } }),
        unfeature: (product) => ({ flags: { ...product.flags, featured: false } }),
        'channel-retail': { channel: 'retail' },
        'channel-wholesale': { channel: 'wholesale' },
        'channel-both': { channel: 'both' },
      };
      let count = handles.length;
      if (action === 'delete') {
        if (!permissionsFor(req.staff.role).includes('products.delete')) bad('Only admins can delete products permanently.', 403);
        for (const value of handles) await removeProduct(store, value);
      } else if (action === 'price') {
        const { percent, target } = bulkPriceInput(req.body);
        const updates = handles.map((value) => [value, repricePatch(index.get(value), percent, target)]).filter(([, patch]) => patch);
        if (!updates.length) bad(`None of the selected products has a ${target} price to change.`);
        for (const [value, patch] of updates) await patchProduct(index.get(value), { ...patch, updatedAt: now() });
        count = updates.length;
      } else if (patches[action]) {
        for (const value of handles) {
          const patch = typeof patches[action] === 'function' ? patches[action](index.get(value)) : patches[action];
          await patchProduct(index.get(value), { ...patch, updatedAt: now() });
        }
      } else {
        bad('Unknown bulk action.');
      }
      changed();
      await audit(store, req, `product.bulk.${action}`, `${count} products`, action === 'price' ? { handles, percent: req.body.percent, target: req.body.target } : { handles });
      res.json({ ok: true, count });
    }),
  );

  // CSV import: the dashboard parses the file into rows; every row is validated here.
  // dryRun reports problems without saving; a real import saves only when no row has errors.
  router.post(
    '/products/import',
    allow('products.write'),
    handle(async (req, res) => {
      const { categories, products, index } = await requireDatabase();
      const { clean, summary } = importInput(req.body?.rows, { categories, products });
      if (req.body.dryRun || summary.errors.length) return res.status(summary.errors.length ? 422 : 200).json(summary);
      // Each row is merged into the product as the catalogue has it (prices included), then split again.
      const rows = clean.map((product) => split({ ...(index.get(product.handle) ?? {}), ...product, updatedAt: now(), createdAt: index.get(product.handle)?.createdAt ?? now() }));
      await store.batchSet('products', rows.map(({ open }) => ({ ...open, id: open.handle })));
      for (const { open, prices } of rows) await savePrices(store, open.handle, prices);
      changed();
      await audit(store, req, 'product.import', `${clean.length} rows`, { creates: summary.creates, updates: summary.updates });
      res.json({ ...summary, imported: clean.length });
    }),
  );

  // One-time copy of the bundled catalogue into the database, so it can be edited here.
  router.post(
    '/catalogue/import',
    allow('catalogue.import'),
    handle(async (req, res) => {
      const data = await catalog.load();
      if (data.inDatabase) bad('The catalogue is already in the database.', 409);
      const records = bundled.products.map((product) => {
        const normal = normalizeProduct(product);
        return split({ ...normal, createdAt: now(), updatedAt: now() });
      });
      const products = records.map(({ open }) => ({ ...open, id: open.handle }));
      const categories = bundled.categories.map((category, order) => ({ ...normalizeCategory(category, order), id: category.handle }));
      if ((await store.count('categories')) === 0) await store.batchSet('categories', categories);
      await store.batchSet('products', products);
      const priced = records.filter(({ prices }) => prices).map(({ open, prices }) => ({ ...prices, id: open.handle }));
      if (priced.length) await store.batchSet(WHOLESALE_PRICES, priced);
      changed();
      await audit(store, req, 'catalogue.import', `${products.length} products`, { categories: categories.length });
      res.json({ ok: true, products: products.length, categories: categories.length });
    }),
  );

  // ---- Categories --------------------------------------------------------------------

  router.get('/categories', allow('products.read'), handle(async (req, res) => res.json((await catalog.load()).categories)));

  router.post(
    '/categories',
    allow('categories.write'),
    handle(async (req, res) => {
      const { categories } = await requireDatabase();
      const category = categoryInput(req.body, { categories });
      await store.create('categories', category.handle, { ...category, createdAt: now() });
      changed();
      await audit(store, req, 'category.create', category.handle);
      res.status(201).json(category);
    }),
  );

  router.put(
    '/categories/:handle',
    allow('categories.write'),
    handle(async (req, res) => {
      const { categories, products } = await requireDatabase();
      const from = req.params.handle;
      if (!categories.some((item) => item.handle === from)) bad('Category not found.', 404);
      const category = categoryInput({ ...req.body, handle: from }, { categories, editing: from });
      if (category.parent && categories.some((item) => item.parent === from)) bad('A category with subcategories cannot become a subcategory.');
      if (category.parent && products.some((product) => product.category === from)) bad('Move this category’s products first: products sit in top-level categories, with an optional subcategory.');
      await store.update('categories', from, { ...category, updatedAt: now() });
      changed();
      await audit(store, req, 'category.update', from);
      res.json(category);
    }),
  );

  router.post(
    '/categories/reorder',
    allow('categories.write'),
    handle(async (req, res) => {
      const { categories } = await requireDatabase();
      const handles = Array.isArray(req.body?.handles) ? req.body.handles : bad('Missing order.');
      const known = new Set(categories.map((item) => item.handle));
      if (handles.some((value) => !known.has(value))) bad('Unknown category in the new order.');
      for (const [order, value] of handles.entries()) await store.update('categories', value, { order });
      changed();
      await audit(store, req, 'category.reorder', `${handles.length} categories`);
      res.json({ ok: true });
    }),
  );

  router.delete(
    '/categories/:handle',
    allow('categories.write'),
    handle(async (req, res) => {
      const { categories, products } = await requireDatabase();
      const target = req.params.handle;
      if (products.some((product) => product.category === target || product.subcategory === target)) bad('This category still has products. Move or archive them first, or disable the category instead.', 409);
      if (categories.some((item) => item.parent === target)) bad('Delete or move its subcategories first.', 409);
      await store.remove('categories', target);
      changed();
      await audit(store, req, 'category.delete', target);
      res.json({ ok: true });
    }),
  );

  // ---- Inventory ---------------------------------------------------------------------

  router.get(
    '/inventory/movements',
    allow('inventory.read'),
    handle(async (req, res) => {
      const all = await store.all('inventoryMovements', { orderBy: 'at', limit: 1000 });
      res.json(req.query.handle ? all.filter((item) => item.handle === req.query.handle) : all.slice(0, 300));
    }),
  );

  router.post(
    '/inventory/adjust',
    allow('inventory.write'),
    handle(async (req, res) => {
      await requireDatabase();
      const handleValue = str(req.body?.handle, 'Product', { min: 1, max: 250 });
      const mode = ['add', 'remove', 'set'].includes(req.body?.mode) ? req.body.mode : bad('Choose add, remove or set.');
      const quantity = Number(req.body?.quantity);
      if (!Number.isInteger(quantity) || quantity < 0 || quantity > 10_000_000) bad('Quantity must be a whole number.');
      if (mode !== 'set' && quantity === 0) bad('Enter a quantity above zero.');
      const reason = str(req.body?.reason, 'Reason', { min: 2, max: 200 });
      const threshold = req.body?.lowStockThreshold;
      let result;
      // Read and write in one transaction, so two adjustments can't overwrite each other.
      await store.transaction(async (tx) => {
        const product = await tx.get('products', handleValue);
        if (!product) bad('Product not found.', 404);
        const before = product.stock ?? 0;
        const after = mode === 'set' ? quantity : mode === 'add' ? before + quantity : before - quantity;
        if (after < 0) bad(`Only ${before} in stock: you can remove at most ${before}.`, 409);
        const patch = { stock: after, in_stock: after > 0, updatedAt: now() };
        if (threshold != null && threshold !== '') {
          const value = Number(threshold);
          if (!Number.isInteger(value) || value < 0) bad('The low stock threshold must be a whole number.');
          patch.lowStockThreshold = value;
        }
        tx.update('products', handleValue, patch);
        recordMovement(tx, { handle: handleValue, sku: product.sku, before, after, reason, req });
        result = { handle: handleValue, before, after };
      });
      changed();
      await audit(store, req, 'inventory.adjust', handleValue, result);
      res.json(result);
    }),
  );

  // ---- Orders ------------------------------------------------------------------------

  router.get(
    '/orders',
    allow('orders.read'),
    handle(async (req, res) => {
      const orders = await store.all('orders', { orderBy: 'createdAt', limit: 5000 });
      res.json(orders.map((order) => ({ ...order, orderStatus: orderStatus(order) })));
    }),
  );

  router.get(
    '/orders/:id',
    allow('orders.read'),
    handle(async (req, res) => {
      const order = await store.get('orders', req.params.id);
      if (!order) bad('Order not found.', 404);
      res.json({ ...order, orderStatus: orderStatus(order) });
    }),
  );

  router.patch(
    '/orders/:id',
    allow('orders.write'),
    handle(async (req, res) => {
      const body = req.body ?? {};
      let updated;
      await store.transaction(async (tx) => {
        const order = await tx.get('orders', req.params.id);
        if (!order) bad('Order not found.', 404);
        const current = orderStatus(order);
        const patch = { updatedAt: now() };
        const history = [...(order.statusHistory ?? [])];
        let restock = [];

        if (body.status && body.status !== current) {
          const statusIssue = statusProblem(current, body.status);
          if (statusIssue) bad(statusIssue.message, statusIssue.status);
          patch.orderStatus = body.status;
          history.push({ status: body.status, at: now(), by: req.staff.email, note: str(body.note, 'Note', { max: 300 }) });
          // Cancelled or returned: put tracked stock back, once.
          if (['cancelled', 'returned'].includes(body.status) && !order.restocked) {
            restock = (order.items ?? []).filter((line) => line.stockTracked);
            patch.restocked = true;
          }
        }
        if (body.tracking) {
          patch.tracking = {
            carrier: str(body.tracking.carrier, 'Carrier', { max: 80 }),
            number: str(body.tracking.number, 'Tracking number', { max: 80 }),
            url: body.tracking.url ? str(body.tracking.url, 'Tracking link', { max: 300 }) : '',
          };
          if (patch.tracking.url && !/^https:\/\//i.test(patch.tracking.url)) bad('The tracking link must start with https://.');
        }
        if (body.paymentStatus && body.paymentStatus !== order.paymentStatus) {
          const reference = str(body.paymentReference, 'Payment reference', { max: 120 });
          // Status order, offline methods only, and proof for "paid" (see orderRules).
          const paymentIssue = paymentProblem({ method: order.paymentMethod, current: order.paymentStatus ?? 'pending', next: body.paymentStatus, reference, orderStatus: patch.orderStatus ?? current });
          if (paymentIssue) bad(paymentIssue.message, paymentIssue.status);
          patch.paymentStatus = body.paymentStatus;
          patch.paymentReference = reference || order.paymentReference || '';
          history.push({ payment: body.paymentStatus, at: now(), by: req.staff.email, note: reference });
        }
        const handles = [...new Set(restock.map((line) => line.handle))];
        const products = await Promise.all(handles.map((id) => tx.get('products', id)));
        handles.forEach((id, i) => {
          const back = products[i] ? moveStock(products[i], restock.filter((line) => line.handle === id), 1) : null;
          if (!back?.patch) return;
          tx.update('products', id, { ...back.patch, updatedAt: now() });
          back.moves.forEach(({ sku, before, after }) => recordMovement(tx, { handle: id, sku, before, after, reason: `Order ${patch.orderStatus}`, req, ref: order.id }));
        });
        patch.statusHistory = history;
        tx.update('orders', req.params.id, patch);
        updated = { ...order, ...patch };
      });
      changed();
      await audit(store, req, 'order.update', req.params.id, { status: body.status, paymentStatus: body.paymentStatus, tracking: Boolean(body.tracking) });
      // Status email, and the invoice or credit note when due. Never fails the update.
      const notified = notifications ? await notifications.orderUpdated(req.params.id) : null;
      res.json({ ...updated, ...(notified?.invoice ? { invoice: notified.invoice } : {}), ...(notified?.creditNote ? { creditNote: notified.creditNote } : {}), notification: notified });
    }),
  );

  // ---- Customers ---------------------------------------------------------------------

  router.get(
    '/customers',
    allow('customers.read'),
    handle(async (req, res) => {
      const [profiles, orders, staff] = await Promise.all([store.all('customers'), store.all('orders', { orderBy: 'createdAt', limit: 5000 }), store.all('admins')]);
      const staffIds = new Set(staff.filter((member) => isRole(member.role)).map((member) => member.id));
      const byKey = new Map();
      const entry = (key) => {
        if (!byKey.has(key)) byKey.set(key, { key, uid: null, name: '', email: '', phone: '', business: null, wholesale: { status: 'none' }, registeredAt: null, disabled: false, staff: false, orders: [], totalSpent: 0 });
        return byKey.get(key);
      };
      // Profiles: everyone with an account on the store (customers/{uid}).
      profiles.forEach((profile) => {
        const uid = profile.uid ?? profile.id;
        const row = entry((profile.email || uid).toLowerCase());
        const w = profile.wholesale ?? (profile.businessName ? { status: 'pending', businessName: profile.businessName, emirate: profile.emirate, area: profile.area, address: profile.address, phone: profile.phone } : { status: 'none' });
        row.accountType = profile.accountType === 'wholesale' || profile.accountType === 'customer' ? profile.accountType : w.status === 'none' ? 'customer' : 'wholesale';
        Object.assign(row, { uid, email: profile.email ?? '', name: profile.name || profile.contactName || w.contactName || '', phone: profile.phone || w.phone || '', registeredAt: profile.createdAt ?? profile.updatedAt ?? null, wholesale: w, disabled: profile.blocked === true, staff: staffIds.has(uid) });
        if (w.businessName) row.business = { name: w.businessName, emirate: w.emirate, area: w.area, address: w.address, tradeLicense: w.tradeLicense ?? '' };
      });
      orders.forEach((order) => {
        const email = (order.customer?.email ?? '').toLowerCase();
        if (!email) return;
        const row = entry(email);
        row.email ||= email;
        row.name ||= order.customer?.name ?? '';
        row.phone ||= order.customer?.phone ?? '';
        row.registeredAt ??= order.createdAt;
        row.orders.push({ id: order.id, createdAt: order.createdAt, totalAmount: order.totalAmount, status: orderStatus(order), channel: order.channel ?? 'retail' });
        if (!['cancelled', 'returned'].includes(orderStatus(order))) row.totalSpent += order.totalAmount ?? 0;
      });
      const list = [...byKey.values()]
        .filter((row) => !row.staff)
        .map((row) => ({ ...row, type: row.accountType === 'wholesale' || (!row.accountType && row.business) ? 'business' : 'retail', totalSpent: Math.round(row.totalSpent * 100) / 100, guest: !row.uid }));
      res.json(list.sort((a, b) => String(b.registeredAt ?? '').localeCompare(String(a.registeredAt ?? ''))));
    }),
  );

  // Approves or rejects a wholesale request, then emails the customer (best effort).
  router.patch(
    '/customers/:uid/wholesale',
    allow('customers.write'),
    handle(async (req, res) => {
      const status = req.body?.status;
      if (!['approved', 'rejected'].includes(status)) bad('Choose approve or reject.');
      const note = str(req.body?.note, 'Note', { max: 300 });
      let saved;
      await store.transaction(async (tx) => {
        const profile = await tx.get('customers', req.params.uid);
        if (!profile) bad('Customer not found.', 404);
        const current = profile.wholesale ?? { status: 'none' };
        if (!current.businessName) bad('This customer hasn’t sent shop details.', 409);
        saved = { ...current, status, note, reviewedAt: now(), reviewedBy: req.staff.email };
        tx.update('customers', req.params.uid, { wholesale: saved, updatedAt: now() });
      });
      await audit(store, req, `customer.wholesale.${status}`, req.params.uid, { note });
      let notification = { ok: false, error: 'Email notifications are not set up.' };
      if (notifications) {
        const result = await notifications.wholesaleDecision(req.params.uid).catch((err) => ({ error: err.message }));
        notification = result.error ? { ok: false, error: result.error } : { ok: true, ...result };
      }
      res.json({ ...saved, notification });
    }),
  );

  // Blocks or unblocks online ordering for a customer. The order server refuses orders from a
  // blocked account or its email.
  router.patch(
    '/customers/:uid',
    allow('customers.write'),
    handle(async (req, res) => {
      if (req.params.uid === req.staff.uid) bad('You cannot change your own account here.');
      if (typeof req.body?.blocked !== 'boolean') bad('Choose block or unblock.');
      if (isRole((await store.get('admins', req.params.uid))?.role)) bad('Staff accounts are managed under Settings → Team.', 403);
      (await store.get('customers', req.params.uid)) ?? bad('This customer has no account profile.', 404);
      await store.update('customers', req.params.uid, { blocked: req.body.blocked, updatedAt: now() });
      await audit(store, req, req.body.blocked ? 'customer.block' : 'customer.unblock', req.params.uid, { note: str(req.body.note, 'Note', { max: 300 }) });
      res.json({ uid: req.params.uid, blocked: req.body.blocked });
    }),
  );

  // ---- Banners and homepage ----------------------------------------------------------

  router.get('/banners', allow('content.write'), handle(async (req, res) => res.json(await store.all('banners'))));

  const checkHomeSlots = async (banner, id) => {
    if (banner.placement !== 'home' || !banner.active) return;
    const others = (await store.all('banners')).filter((item) => item.id !== id && item.placement === 'home' && item.active);
    if (others.length >= 2) bad('The homepage shows two hero slides. Turn another homepage banner off first.', 409);
  };

  router.post(
    '/banners',
    allow('content.write'),
    handle(async (req, res) => {
      const banner = bannerInput(req.body);
      await checkHomeSlots(banner, null);
      const id = `${banner.placement}-${Date.now().toString(36)}`;
      await store.create('banners', id, { ...banner, createdAt: now(), updatedAt: now() });
      changed();
      await audit(store, req, 'banner.create', id, { placement: banner.placement });
      res.status(201).json({ id, ...banner });
    }),
  );

  router.put(
    '/banners/:id',
    allow('content.write'),
    handle(async (req, res) => {
      if (!(await store.get('banners', req.params.id))) bad('Banner not found.', 404);
      const banner = bannerInput(req.body);
      await checkHomeSlots(banner, req.params.id);
      await store.update('banners', req.params.id, { ...banner, updatedAt: now() });
      changed();
      await audit(store, req, 'banner.update', req.params.id);
      res.json({ id: req.params.id, ...banner });
    }),
  );

  router.delete(
    '/banners/:id',
    allow('content.write'),
    handle(async (req, res) => {
      await store.remove('banners', req.params.id);
      changed();
      await audit(store, req, 'banner.delete', req.params.id);
      res.json({ ok: true });
    }),
  );

  router.get('/homepage', allow('content.write'), handle(async (req, res) => res.json((await catalog.load()).homepage)));

  router.put(
    '/homepage',
    allow('content.write'),
    handle(async (req, res) => {
      const { index } = await catalog.load();
      const isRetailHandle = (value) => {
        const product = index.get(value);
        return Boolean(product && product.status === 'active' && sellsRetail(product));
      };
      const homepage = homepageInput(req.body, { isRetailHandle });
      await store.set('settings', 'homepage', { ...homepage, updatedAt: now() });
      changed();
      await audit(store, req, 'homepage.update', 'homepage');
      res.json(homepage);
    }),
  );

  // ---- Offers (coupons) --------------------------------------------------------------

  router.get('/coupons', allow('offers.read'), handle(async (req, res) => res.json(await store.all('coupons'))));

  router.post(
    '/coupons',
    allow('offers.write'),
    handle(async (req, res) => {
      const coupon = couponInput(req.body);
      try {
        await store.create('coupons', coupon.code, { ...coupon, used: 0, createdAt: now() });
      } catch (err) {
        if (err instanceof Conflict) bad('A coupon with this code already exists.', 409);
        throw err;
      }
      await audit(store, req, 'coupon.create', coupon.code);
      res.status(201).json(coupon);
    }),
  );

  router.put(
    '/coupons/:code',
    allow('offers.write'),
    handle(async (req, res) => {
      const existing = await store.get('coupons', req.params.code);
      if (!existing) bad('Coupon not found.', 404);
      const coupon = couponInput({ ...req.body, code: req.params.code });
      await store.update('coupons', req.params.code, { ...coupon, updatedAt: now() });
      await audit(store, req, 'coupon.update', req.params.code);
      res.json({ ...coupon, used: existing.used ?? 0 });
    }),
  );

  router.delete(
    '/coupons/:code',
    allow('offers.write'),
    handle(async (req, res) => {
      await store.remove('coupons', req.params.code);
      await audit(store, req, 'coupon.delete', req.params.code);
      res.json({ ok: true });
    }),
  );

  // ---- Enquiries ---------------------------------------------------------------------

  router.get(
    '/enquiries',
    allow('enquiries.read'),
    handle(async (req, res) => {
      const list = await store.all('inquiries', { orderBy: 'createdAt', limit: 2000 });
      res.json(list.map((item) => ({ ...item, status: item.status ?? 'new' })));
    }),
  );

  router.patch(
    '/enquiries/:id',
    allow('enquiries.write'),
    handle(async (req, res) => {
      const existing = await store.get('inquiries', req.params.id);
      if (!existing) bad('Enquiry not found.', 404);
      const patch = { updatedAt: now() };
      if (req.body?.status) {
        if (!ENQUIRY_STATUSES.includes(req.body.status)) bad('Unknown status.');
        patch.status = req.body.status;
      }
      const note = str(req.body?.note, 'Note', { max: 1000, multiline: true });
      if (note) patch.notes = [...(existing.notes ?? []), { text: note, at: now(), by: req.staff.email }];
      await store.update('inquiries', req.params.id, patch);
      await audit(store, req, 'enquiry.update', req.params.id, { status: patch.status });
      res.json({ ...existing, ...patch, status: patch.status ?? existing.status ?? 'new' });
    }),
  );

  // ---- Settings, team and audit --------------------------------------------------------

  // The sales launch date alone, for anyone who reads orders: dashboard and report figures leave
  // out orders placed before it (test orders). The full settings need settings.read.
  router.get('/sales-start', allow('orders.read'), handle(async (req, res) => res.json({ salesStartDate: (await catalog.load()).settings.salesStartDate ?? '' })));
  router.get('/settings', allow('settings.read'), handle(async (req, res) => res.json({ ...(await catalog.load()).settings, inDatabase: (await catalog.load()).inDatabase })));

  router.put(
    '/settings',
    allow('settings.write'),
    handle(async (req, res) => {
      const settings = settingsInput(req.body);
      await store.set('settings', 'site', { ...settings, updatedAt: now() });
      changed();
      await audit(store, req, 'settings.update', 'site');
      res.json(settings);
    }),
  );

  router.get(
    '/team',
    allow('team.manage'),
    handle(async (req, res) => {
      const members = await store.all('admins');
      res.json(members.filter((member) => isRole(member.role)).map((member) => ({ uid: member.id, email: member.email ?? '', name: member.name ?? '', role: member.role, disabled: member.active === false })));
    }),
  );

  // Gives an account a staff role (by its user ID), changes it, or removes it (role: null).
  router.post(
    '/team',
    allow('team.manage'),
    handle(async (req, res) => {
      const uid = str(req.body?.uid, 'Account ID', { min: 6, max: 128 });
      if (!/^[A-Za-z0-9_-]+$/.test(uid)) bad('The account ID can only contain letters, numbers, - and _.');
      if (uid === req.staff.uid) bad('You cannot change your own role.');
      const role = req.body?.role ?? null;
      if (role !== null && !isRole(role)) bad('Unknown role.');
      if (role === null) {
        await store.remove('admins', uid);
      } else {
        const email = str(req.body?.email, 'Email', { max: 200 }).toLowerCase();
        await store.update('admins', uid, { role, email, active: true, updatedAt: now(), updatedBy: req.staff.uid });
      }
      await audit(store, req, role ? 'team.role' : 'team.remove', uid, { role });
      res.json({ uid, role });
    }),
  );

  router.get('/audit', allow('audit.read'), handle(async (req, res) => res.json(await store.all('auditLogs', { orderBy: 'at', limit: 300 }))));

  // ---- Uploads -------------------------------------------------------------------------

  router.post(
    '/uploads',
    (req, res, next) => {
      const permission = req.query.folder === 'brand' ? 'settings.write' : req.query.folder === 'banners' ? 'content.write' : 'products.write';
      return allow(permission)(req, res, next);
    },
    express.raw({ type: () => true, limit: '6mb' }),
    handle(async (req, res) => {
      const base = process.env.PUBLIC_API_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
      const url = await saveImage(req.body, String(req.query.folder ?? ''), base);
      await audit(store, req, 'upload.image', url);
      res.status(201).json({ url });
    }),
  );

  if (notifications) addNotificationRoutes(router, { store, notifications, delivery, allow, handle });

  return router;
}
