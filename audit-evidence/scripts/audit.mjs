// Production audit of the live store over CDP. All backend calls are intercepted:
// nothing reaches a real API, so no orders or enquiries are created.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';

const DIR = process.argv[2];
const CHROME = process.argv[3];
const BASE = process.argv[4] || 'https://idealpack-store.web.app';
const SHOTS = `${DIR}/shots`;
mkdirSync(SHOTS, { recursive: true });
const PORT = 9334;
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT}`, `--user-data-dir=${DIR}/chrome-audit`, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const products = JSON.parse(readFileSync(process.argv[5], 'utf8'));

let ws; let id = 0;
const pending = new Map();
const listeners = [];
const send = (method, params = {}) => new Promise((resolve) => { const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) return { __error: r.result.exceptionDetails.exception?.description?.slice(0, 200) };
  return r.result?.result?.value;
};
const shot = async (name, full = false) => {
  const params = { format: 'png' };
  if (full) {
    const m = await send('Page.getLayoutMetrics');
    const h = Math.min(m.result.cssContentSize.height, 9000);
    params.clip = { x: 0, y: 0, width: m.result.cssLayoutViewport.clientWidth, height: h, scale: 1 };
    params.captureBeyondViewport = true;
  }
  const r = await send('Page.captureScreenshot', params);
  writeFileSync(`${SHOTS}/${name}.png`, Buffer.from(r.result.data, 'base64'));
  return `shots/${name}.png`;
};

// Collected browser events
let consoleLog = []; let failed = []; let badStatus = []; let apiCalls = [];
let apiMode = 'refuse'; // refuse | hold | ok | error
let holdMs = 2500;
const R = {};
const viewport = (width, height = 900, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
const nav = async (path, settle = 2200) => {
  await send('Page.navigate', { url: path.startsWith('http') ? path : BASE + path });
  await wait(settle);
};
const setInput = (selector, value) => ev(`
  const el = document.querySelector(${JSON.stringify(selector)});
  if (!el) return 'missing';
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  return 'ok';`);
const clickText = (selector, re) => ev(`
  const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => ${re}.test(e.textContent) && e.offsetParent !== null) || [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => ${re}.test(e.textContent));
  if (!el) return 'missing'; el.click(); return 'clicked';`);
const liveCount = () => ev(`return document.querySelector('[aria-live=polite]')?.textContent?.trim()`);
const storage = () => ev(`return { cart: JSON.parse(localStorage.getItem('idealpack_cart') || '[]').map(i => [i.handle.slice(0,40), i.quantity, i.price]), wish: JSON.parse(localStorage.getItem('idealpack_wishlist') || '[]').map(i => i.handle.slice(0,40)) }`);
const step = async (key, fn) => { try { R[key] = await fn(); } catch (e) { R[key] = { __error: String(e).slice(0, 300) }; } };

try {
  let target;
  for (let i = 0; i < 40 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((t) => t.type === 'page'); } catch { await wait(250); } }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = async (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    const p = m.params || {};
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'warn'].includes(p.type)) consoleLog.push(`${p.type}: ${p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 220)}`);
    if (m.method === 'Runtime.exceptionThrown') consoleLog.push(`exception: ${p.exceptionDetails?.exception?.description?.slice(0, 220)}`);
    if (m.method === 'Log.entryAdded' && ['error', 'warning'].includes(p.entry.level)) consoleLog.push(`log-${p.entry.level}: ${p.entry.text.slice(0, 220)} ${p.entry.url || ''}`);
    if (m.method === 'Network.loadingFailed' && !/localhost:5000/.test(p.requestId)) failed.push(`${p.errorText} ${p.type} ${p.blockedReason || ''}`);
    if (m.method === 'Network.responseReceived' && p.response.status >= 400) badStatus.push(`${p.response.status} ${p.response.url.slice(0, 140)}`);
    if (m.method === 'Fetch.requestPaused') {
      const req = p.request;
      apiCalls.push({ t: Date.now(), method: req.method, url: req.url, body: req.postData ? req.postData.slice(0, 1500) : null });
      if (req.method === 'OPTIONS') return send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 204, responseHeaders: [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }] });
      if (apiMode === 'refuse') return send('Fetch.failRequest', { requestId: p.requestId, errorReason: 'ConnectionRefused' });
      const respond = (code, obj) => send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: code, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }], body: Buffer.from(JSON.stringify(obj)).toString('base64') });
      if (apiMode === 'error') return respond(500, { error: 'mock failure' });
      if (apiMode === 'hold') await wait(holdMs);
      let body = {}; try { body = JSON.parse(req.postData || '{}'); } catch { /* ignore */ }
      if (/\/api\/orders/.test(req.url)) return respond(201, { success: true, order: { orderId: 'IP-TEST-000', totalAmount: body.totalAmount, customer: body.customer, items: body.items } });
      return respond(201, { success: true, inquiryId: 'INQ-TEST' });
    }
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*localhost:5000*' }, { urlPattern: '*/api/*' }] });
  await viewport(1440, 900);

  // ---------- 1. Route inventory + SEO + images ----------
  const sampleProduct = products.find((p) => p.category === 'kraft-products') || products[0];
  const ampProduct = products.find((p) => /&amp;/.test(p.title));
  R.sampleProduct = sampleProduct.handle; R.ampProduct = ampProduct?.handle;
  const routes = ['/', '/shop', '/categories', '/category/kraft-products', `/product/${sampleProduct.handle}`, `/product/${ampProduct.handle}`, '/wishlist', '/cart', '/login', '/register', '/about', '/contact', '/contact?type=wholesale', '/admin', '/no-such-page', '/product/no-such-product', '/category/no-such-category', '/products', `/products/${sampleProduct.handle}`, '/collections/all', '/collections/kraft-products', '/about-us', '/contact-us', '/checkout'];
  R.routes = [];
  for (const route of routes) {
    consoleLog = []; failed = []; badStatus = [];
    await nav(route, 2600);
    await ev(`window.scrollTo(0, document.body.scrollHeight); await new Promise(r => setTimeout(r, 900)); window.scrollTo(0, 0); await new Promise(r => setTimeout(r, 500)); return 1`);
    const info = await ev(`
      const meta = (sel) => document.querySelector(sel)?.getAttribute('content') ?? null;
      const imgs = [...document.images];
      const heads = [...document.querySelectorAll('h1,h2,h3,h4')].map(h => +h.tagName[1]);
      let skips = 0; for (let i = 1; i < heads.length; i++) if (heads[i] - heads[i-1] > 1) skips++;
      return {
        finalPath: location.pathname + location.search,
        title: document.title,
        description: meta('meta[name=description]'),
        canonical: document.querySelector('link[rel=canonical]')?.href ?? null,
        ogTitle: meta('meta[property="og:title"]'), ogImage: meta('meta[property="og:image"]'),
        jsonLd: [...document.querySelectorAll('script[type="application/ld+json"]')].map(s => { try { return JSON.parse(s.textContent)['@type'] } catch { return 'invalid' } }),
        h1: [...document.querySelectorAll('h1')].map(h => h.textContent.trim().slice(0, 90)),
        headingSkips: skips,
        notFound: /Page not found/.test(document.body.innerText),
        imgs: imgs.length,
        imgNoAltAttr: imgs.filter(i => !i.hasAttribute('alt')).map(i => i.src.slice(0, 90)),
        imgEmptyAlt: imgs.filter(i => i.getAttribute('alt') === '').length,
        broken: imgs.filter(i => i.complete && i.naturalWidth === 0 && i.src).map(i => i.src.slice(0, 120)),
        lazy: imgs.filter(i => i.loading === 'lazy').length,
        eagerBelowFold: imgs.filter(i => i.loading !== 'lazy' && i.getBoundingClientRect().top > innerHeight * 1.5).length,
        overflowX: document.documentElement.scrollWidth - innerWidth,
        rawEntities: (document.body.innerText.match(/&amp;|&quot;|&#\\d+;/g) || []).length,
        bodyChars: document.body.innerText.length,
      };`);
    R.routes.push({ route, ...info, console: [...new Set(consoleLog)].slice(0, 8), failed: [...new Set(failed)].slice(0, 6), badStatus: [...new Set(badStatus)].slice(0, 6) });
  }
  await nav('/', 2500); await shot('home-desktop');

  // ---------- 2. Links in header and footer ----------
  await step('links', async () => {
    await nav('/', 2500);
    const links = await ev(`return [...document.querySelectorAll('header a[href], footer a[href]')].map(a => ({ href: a.getAttribute('href'), text: (a.textContent.trim() || a.getAttribute('aria-label') || '').slice(0, 40), where: a.closest('footer') ? 'footer' : 'header', target: a.target, rel: a.rel }))`);
    const internal = [...new Set(links.filter((l) => l.href.startsWith('/')).map((l) => l.href))];
    const results = [];
    for (const href of internal) {
      await nav(href, 1800);
      results.push({ href, notFound: await ev(`return /Page not found/.test(document.body.innerText)`), final: await ev(`return location.pathname + location.search`) });
    }
    const external = links.filter((l) => /^(https?:|mailto:|tel:)/.test(l.href));
    return { total: links.length, internal: results, external, hashOrEmpty: links.filter((l) => l.href === '#' || l.href === '') };
  });

  // ---------- 3. Search ----------
  await step('search', async () => {
    const out = {};
    for (const [label, q] of [['valid', 'paper cup'], ['partial', 'alum'], ['units', '500ml'], ['invalid', 'zzqqxx'], ['xss', '<img src=x onerror=alert(1)>'], ['caseMixed', 'KRAFT bowl']]) {
      await nav(`/shop?q=${encodeURIComponent(q)}`, 2200);
      out[label] = { q, count: await liveCount(), firstTitle: await ev(`return document.querySelector('#all-products h3, #all-products a[href^="/product/"]')?.textContent?.trim().slice(0,70)`), noResultsUi: await ev(`return /No products|no results|nothing matches|0 products/i.test(document.querySelector('#all-products')?.innerText || '')`), injectedImg: await ev(`return !!document.querySelector('img[src="x"]')`) };
    }
    await nav('/shop', 2200);
    out.emptyHeader = await ev(`
      const input = document.querySelector('header input[type=search], header input[aria-label*="earch"]');
      if (!input) return 'no header input';
      const form = input.closest('form'); const before = location.href;
      form.requestSubmit(); await new Promise(r => setTimeout(r, 800));
      return { before, after: location.href };`);
    // header live suggestions
    await setInput('header input[aria-label*="earch"]', 'foil');
    await wait(900);
    out.headerSuggestions = await ev(`return [...document.querySelectorAll('header [role=listbox] [role=option], header [role=option], header ul a[href^="/product/"]')].length`);
    out.headerEnter = await ev(`document.querySelector('header input[aria-label*="earch"]').closest('form').requestSubmit(); await new Promise(r => setTimeout(r, 1500)); return { url: location.pathname + location.search }`);
    out.headerEnterCount = await liveCount();
    // hero search
    await nav('/shop', 2200);
    await setInput('input[aria-label="Search the shop"]', 'black base');
    await ev(`document.querySelector('input[aria-label="Search the shop"]').closest('form').requestSubmit(); return 1`);
    await wait(1500);
    out.hero = { url: await ev(`return location.search`), count: await liveCount(), scrollY: await ev(`return Math.round(scrollY)`) };
    await setInput('input[aria-label="Search the shop"]', '   ');
    out.heroWhitespace = await ev(`const before = location.search; document.querySelector('input[aria-label="Search the shop"]').closest('form').requestSubmit(); await new Promise(r => setTimeout(r, 600)); return { before, after: location.search }`);
    return out;
  });

  // ---------- 4. Filters + sort ----------
  await step('filters', async () => {
    const out = {};
    const prices = `return [...document.querySelectorAll('#all-products [data-price], #all-products .font-mono')].map(e => e.textContent).filter(t => /AED/.test(t)).slice(0, 40)`;
    await nav('/shop', 2200);
    out.total = await liveCount();
    await ev(`document.getElementById('all-products').scrollIntoView(); return 1`); await wait(500);
    out.category = { click: await clickText('aside button', '/Kraft Products/'), }; await wait(900);
    out.category.url = await ev(`return location.search`); out.category.count = await liveCount();
    await setInput('aside input[aria-label="Min price in AED"]', '5'); await wait(500);
    await setInput('aside input[aria-label="Max price in AED"]', '20'); await wait(900);
    out.combined = { url: await ev(`return location.search`), count: await liveCount() };
    out.combinedCheck = products.filter((p) => p.category === 'kraft-products' && p.price >= 5 && p.price <= 20).length;
    out.priceOnlyCheck = products.filter((p) => p.price >= 5 && p.price <= 20).length;
    await clickText('aside button', '/Clear price/'); await wait(700);
    out.afterClearPrice = { url: await ev(`return location.search`), count: await liveCount() };
    await setInput('aside input[aria-label="Min price in AED"]', '50'); await wait(400);
    await setInput('aside input[aria-label="Max price in AED"]', '10'); await wait(800);
    out.minGreaterThanMax = { url: await ev(`return location.search`), count: await liveCount(), message: await ev(`return (document.querySelector('#all-products')?.innerText || '').slice(0, 0) + (/min.*max|invalid/i.test(document.querySelector('#all-products')?.innerText || '') )`) };
    await setInput('aside input[aria-label="Min price in AED"]', '-5'); await wait(800);
    out.negativeMin = { url: await ev(`return location.search`), count: await liveCount() };
    out.clearAll = { click: await clickText('aside a', '/Clear all/') }; await wait(1200);
    out.clearAll.url = await ev(`return location.search`); out.clearAll.count = await liveCount();
    // sort
    for (const s of ['price-asc', 'price-desc', 'title-asc', 'title-desc', 'newest']) {
      await nav(`/shop?sort=${s}`, 2000);
      const opts = await ev(`return [...document.querySelector('select[aria-label="Sort products"]').options].map(o => o.value)`);
      out.sortOptions = opts;
      if (!opts.includes(s)) continue;
      const list = await ev(`return [...document.querySelectorAll('#all-products a[href^="/product/"]')].map(a => a.getAttribute('href').split('/').pop()).filter((v, i, a) => a.indexOf(v) === i).slice(0, 24)`);
      const ps = list.map((h) => products.find((p) => p.handle === h)).filter(Boolean);
      const asc = ps.every((p, i) => i === 0 || ps[i - 1].price <= p.price);
      const desc = ps.every((p, i) => i === 0 || ps[i - 1].price >= p.price);
      const tAsc = ps.every((p, i) => i === 0 || ps[i - 1].title.localeCompare(p.title) <= 0);
      const tDesc = ps.every((p, i) => i === 0 || ps[i - 1].title.localeCompare(p.title) >= 0);
      out[`sort_${s}`] = { n: ps.length, asc, desc, tAsc, tDesc, first: ps.slice(0, 3).map((p) => p.price) };
    }
    // pagination
    await nav('/shop', 2200);
    out.pageNext = await ev(`document.querySelector('nav[aria-label=Pagination] button[aria-label="Next page"]')?.click(); await new Promise(r => setTimeout(r, 1200)); return location.search`);
    await nav('/shop?page=999', 2000); out.pageOutOfRange = { count: await liveCount(), cards: await ev(`return document.querySelectorAll('#all-products a[href^="/product/"]').length`) };
    await nav('/shop?min=abc&max=xyz&category=nope', 2000); out.garbageParams = { count: await liveCount(), cards: await ev(`return document.querySelectorAll('#all-products a[href^="/product/"]').length`), text: await ev(`return (document.querySelector('#all-products')?.innerText || '').slice(0, 160)`) };
    void prices;
    return out;
  });

  // ---------- 5. Wishlist ----------
  await step('wishlist', async () => {
    const out = {};
    await ev(`localStorage.clear(); return 1`);
    await nav('/wishlist', 2000); out.emptyText = await ev(`return document.querySelector('main')?.innerText.slice(0, 200)`); await shot('wishlist-empty');
    await nav('/shop', 2500);
    out.addClick = await ev(`const b = document.querySelector('#all-products button[aria-label*="ishlist"]'); if (!b) return 'missing'; const label = b.getAttribute('aria-label'); b.click(); await new Promise(r => setTimeout(r, 500)); return { before: label, after: b.getAttribute('aria-label'), pressed: b.getAttribute('aria-pressed') }`);
    out.afterAdd = await storage();
    out.headerBadge = await ev(`return document.querySelector('header a[href="/wishlist"]')?.getAttribute('aria-label')`);
    await nav('/shop', 2500); out.afterReload = await storage();
    out.stillMarked = await ev(`return document.querySelector('#all-products button[aria-label*="ishlist"]')?.getAttribute('aria-label')`);
    await nav('/wishlist', 2000); out.pageItems = await ev(`return document.querySelectorAll('main a[href^="/product/"]').length`); await shot('wishlist-filled');
    out.removeClick = await ev(`const b = [...document.querySelectorAll('main button')].find(b => /remove|wishlist/i.test(b.getAttribute('aria-label') || b.textContent)); if (!b) return 'missing'; const l = b.getAttribute('aria-label') || b.textContent; b.click(); await new Promise(r => setTimeout(r, 700)); return l`);
    out.afterRemove = await storage();
    out.addToCartFromWishlist = await ev(`return [...document.querySelectorAll('main button')].some(b => /add to cart/i.test(b.textContent))`);
    return out;
  });

  // ---------- 6. Cart ----------
  await step('cart', async () => {
    const out = {};
    await ev(`localStorage.clear(); return 1`);
    await nav('/cart', 2000); out.emptyText = await ev(`return document.querySelector('main')?.innerText.slice(0, 200)`); await shot('cart-empty');
    // from shop card
    await nav('/shop', 2500);
    out.fromCard = await ev(`const b = [...document.querySelectorAll('#all-products button')].find(b => /add to cart/i.test(b.getAttribute('aria-label') || b.textContent)); if (!b) return 'missing'; b.click(); await new Promise(r => setTimeout(r, 900)); return { drawer: !!document.querySelector('[role=dialog]'), label: document.querySelector('[role=dialog]')?.getAttribute('aria-label') }`);
    await shot('cart-drawer');
    out.afterCard = await storage();
    await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await new Promise(r => setTimeout(r, 600)); return 1`);
    out.drawerClosedByEsc = await ev(`return !document.querySelector('[role=dialog]')`);
    await ev(`[...document.querySelectorAll('[role=dialog] button')].find(b => /close/i.test(b.getAttribute('aria-label') || ''))?.click(); await new Promise(r => setTimeout(r, 500)); return 1`);
    // from quick view
    out.fromQuickView = await ev(`const q = document.querySelector('button[aria-label^="Quick view"]'); if (!q) return 'missing'; q.click(); await new Promise(r => setTimeout(r, 900)); const b = [...document.querySelectorAll('[role=dialog] button')].find(b => /add to cart/i.test(b.textContent)); if (!b) return 'no add button'; b.click(); await new Promise(r => setTimeout(r, 900)); return 'ok'`);
    out.afterQuick = await storage();
    // from product page with quantity
    await nav(`/product/${sampleProduct.handle}`, 2500);
    out.pdpButtons = await ev(`return [...document.querySelectorAll('main button')].map(b => (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 30)).slice(0, 20)`);
    out.pdpQtyPlus = await ev(`const plus = [...document.querySelectorAll('main button')].find(b => /increase/i.test(b.getAttribute('aria-label') || '')); if (!plus) return 'missing'; plus.click(); plus.click(); await new Promise(r => setTimeout(r, 300)); return document.querySelector('main input[type=number], main [aria-live]')?.value ?? 'n/a'`);
    out.pdpAdd = await ev(`const b = [...document.querySelectorAll('main button')].find(b => /add to cart/i.test(b.textContent)); if (!b) return 'missing'; b.click(); await new Promise(r => setTimeout(r, 900)); return 'ok'`);
    out.afterPdp = await storage();
    await shot('pdp-desktop');
    out.pdpInfo = await ev(`return { stock: /in stock|out of stock|available/i.test(document.querySelector('main').innerText), stockText: (document.querySelector('main').innerText.match(/(in stock|out of stock)[^\\n]{0,40}/i) || [''])[0], moq: /minimum order|MOQ/i.test(document.querySelector('main').innerText), carton: /carton/i.test(document.querySelector('main').innerText), vatText: (document.querySelector('main').innerText.match(/[^\\n]*VAT[^\\n]*/i) || [''])[0] }`);
    // cart page qty
    await nav('/cart', 2200); await shot('cart-page');
    out.cartPageBefore = await storage();
    out.inc = await ev(`const b = [...document.querySelectorAll('main button')].find(b => /increase/i.test(b.getAttribute('aria-label') || '')); if (!b) return 'missing'; b.click(); await new Promise(r => setTimeout(r, 400)); return 'ok'`);
    out.afterInc = await storage();
    out.dec = await ev(`const b = [...document.querySelectorAll('main button')].find(b => /decrease/i.test(b.getAttribute('aria-label') || '')); if (!b) return 'missing'; b.click(); await new Promise(r => setTimeout(r, 400)); return 'ok'`);
    out.afterDec = await storage();
    out.qtyInput = await ev(`const i = document.querySelector('main input[type=number], main input[inputmode=numeric]'); return i ? { type: i.type, value: i.value, max: i.max } : 'none (buttons only)'`);
    out.summary = await ev(`return (document.querySelector('main')?.innerText.match(/Subtotal[\\s\\S]{0,160}/) || [''])[0].replace(/\\n/g, ' | ')`);
    out.remove = await ev(`const b = [...document.querySelectorAll('main button')].find(b => /remove/i.test(b.getAttribute('aria-label') || b.textContent)); if (!b) return 'missing'; b.click(); await new Promise(r => setTimeout(r, 600)); return 'ok'`);
    out.afterRemove = await storage();
    await nav('/cart', 2200); out.afterReload = await storage();
    // tampered storage
    await ev(`localStorage.setItem('idealpack_cart', JSON.stringify([{ id: 'x', handle: ${JSON.stringify(sampleProduct.handle)}, title: 'Tampered', price: 0.01, image: '', category: 'kraft-products', quantity: 3 }, { handle: 'neg', title: 'Neg', price: 10, quantity: -4 }])); return 1`);
    await nav('/cart', 2200);
    out.tampered = await ev(`return (document.querySelector('main')?.innerText.match(/Subtotal[\\s\\S]{0,120}/) || [''])[0].replace(/\\n/g, ' | ')`);
    await ev(`localStorage.setItem('idealpack_cart', '{not json'); return 1`);
    await nav('/cart', 2000); out.corruptStorage = await ev(`return document.querySelector('main')?.innerText.slice(0, 80)`);
    return out;
  });

  // ---------- 7. Checkout ----------
  await step('checkout', async () => {
    const out = {};
    await ev(`localStorage.clear(); return 1`);
    await nav('/checkout', 2000); out.emptyRedirect = await ev(`return location.pathname`);
    const p1 = products.find((p) => p.price < 20 && p.category === 'paper-products') || products[1];
    await ev(`localStorage.setItem('idealpack_cart', JSON.stringify([{ id: ${JSON.stringify(p1.handle)}, handle: ${JSON.stringify(p1.handle)}, title: ${JSON.stringify(p1.title)}, price: ${p1.price}, image: ${JSON.stringify(p1.image)}, category: ${JSON.stringify(p1.category)}, quantity: 2 }])); return 1`);
    out.expectedSubtotal = p1.price * 2;
    await nav('/checkout', 2500); await shot('checkout-desktop', true);
    const fieldState = `return [...document.querySelectorAll('main form input, main form select, main form textarea')].filter(e => e.type !== 'radio').map(e => ({ name: e.name, type: e.type, required: e.required, valid: e.checkValidity(), msg: e.validationMessage.slice(0, 60), pattern: e.pattern || null }))`;
    out.empty = { formValid: await ev(`return document.querySelector('main form').checkValidity()`), fields: await ev(fieldState) };
    const fill = async (v) => { for (const [k, val] of Object.entries(v)) await setInput(`main form [name=${k}]`, val); };
    await fill({ firstName: 'Audit', email: 'not-an-email', phone: 'abc', address: 'Test street' });
    out.invalidEmail = await ev(`const e = document.querySelector('main form [name=email]'); return { valid: e.checkValidity(), msg: e.validationMessage }`);
    out.invalidPhoneAccepted = await ev(`const e = document.querySelector('main form [name=phone]'); return { value: e.value, valid: e.checkValidity() }`);
    await fill({ email: 'a@b', phone: '1', address: '   ', firstName: '   ' });
    out.weakValues = await ev(`return { emailAB: document.querySelector('main form [name=email]').checkValidity(), phone1: document.querySelector('main form [name=phone]').checkValidity(), whitespaceAddress: document.querySelector('main form [name=address]').checkValidity(), whitespaceName: document.querySelector('main form [name=firstName]').checkValidity(), formValid: document.querySelector('main form').checkValidity() }`);
    out.summary = await ev(`return (document.querySelector('main')?.innerText.match(/Order summary[\\s\\S]{0,220}/) || [''])[0].replace(/\\n/g, ' | ')`);
    // real-world: API unreachable
    await fill({ firstName: 'Audit', lastName: 'Test', email: 'audit@example.com', phone: '+971500000000', address: 'Test address 1', city: 'Test' });
    apiMode = 'refuse'; apiCalls = [];
    await ev(`document.querySelector('main form button[type=submit]').click(); return 1`); await wait(2500);
    out.unreachable = { calls: apiCalls.map((c) => c.url), alert: await ev(`return document.querySelector('[role=alert]')?.textContent`), cartKept: (await storage()).cart.length };
    await shot('checkout-error');
    // body sent to server (tamper evidence)
    out.requestBody = apiCalls[0]?.body;
    // duplicate submission while request pending
    apiMode = 'hold'; holdMs = 3000; apiCalls = [];
    await ev(`const b = document.querySelector('main form button[type=submit]'); b.click(); b.click(); await new Promise(r => setTimeout(r, 60)); b.click(); document.querySelector('main form').requestSubmit(); return 1`);
    await wait(400);
    out.duringSubmit = await ev(`const b = document.querySelector('main form button[type=submit]'); return b ? { disabled: b.disabled, text: b.textContent } : 'gone'`);
    await wait(3600);
    out.duplicate = { postCount: apiCalls.filter((c) => c.method === 'POST').length };
    out.success = { heading: await ev(`return document.querySelector('main h1')?.textContent`), orderId: await ev(`return (document.querySelector('main')?.innerText.match(/IP-[A-Z0-9-]+/) || [''])[0]`), cartCleared: (await storage()).cart.length === 0 };
    await shot('checkout-success');
    out.afterSuccessReload = await (async () => { await nav('/checkout', 2000); return await ev(`return location.pathname`); })();
    // server error response
    await ev(`localStorage.setItem('idealpack_cart', JSON.stringify([{ id: 'a', handle: ${JSON.stringify(p1.handle)}, title: 'x', price: ${p1.price}, image: '', category: 'x', quantity: 1 }])); return 1`);
    await nav('/checkout', 2200);
    await fill({ firstName: 'Audit', email: 'audit@example.com', phone: '+971500000000', address: 'Test address 1' });
    apiMode = 'error'; apiCalls = [];
    await ev(`document.querySelector('main form button[type=submit]').click(); return 1`); await wait(1500);
    out.serverError = { alert: await ev(`return document.querySelector('[role=alert]')?.textContent`) };
    out.shippingCheck = await ev(`return (document.querySelector('main')?.innerText.match(/UAE delivery[^\\n]*\\n?[^\\n]*/) || [''])[0].replace(/\\n/g, ' ')`);
    out.payments = await ev(`return [...document.querySelectorAll('main input[type=radio]')].map(r => r.value)`);
    out.coupon = await ev(`return /coupon|promo code|discount code/i.test(document.body.innerText)`);
    apiMode = 'refuse';
    return out;
  });

  // ---------- 8. Contact / wholesale / auth / admin ----------
  await step('contact', async () => {
    const out = {};
    await nav('/contact?type=wholesale', 2500);
    out.wholesaleSelected = await ev(`return document.querySelector('[role=radio][aria-checked=true]')?.textContent`);
    out.emptyValid = await ev(`return document.querySelector('main form').checkValidity()`);
    await setInput('main form input[autocomplete=name]', 'Audit'); await setInput('main form input[type=email]', 'audit@example.com'); await setInput('main form input[type=tel]', 'x'); await setInput('main form textarea', 'Audit test – not a real enquiry');
    apiMode = 'refuse'; apiCalls = [];
    await ev(`document.querySelector('main form').requestSubmit(); return 1`); await wait(2000);
    out.unreachable = { calls: apiCalls.map((c) => c.url), alert: await ev(`return document.querySelector('[role=alert]')?.textContent`) };
    apiMode = 'ok'; apiCalls = [];
    await ev(`document.querySelector('main form').requestSubmit(); return 1`); await wait(1500);
    out.mockSuccess = await ev(`return document.querySelector('[role=status]')?.textContent?.slice(0, 80)`);
    out.body = apiCalls[0]?.body;
    apiMode = 'refuse';
    return out;
  });
  await step('auth', async () => {
    const out = {};
    await nav('/login', 2200); out.login = await ev(`return document.querySelector('main')?.innerText.slice(0, 300)`); await shot('login');
    out.loginSubmit = await ev(`const f = document.querySelector('main form'); if (!f) return 'no form'; const e = f.querySelector('input[type=email]'); const p = f.querySelector('input[type=password]'); if (e) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'audit@example.com'); e.dispatchEvent(new Event('input',{bubbles:true})); } if (p) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(p,'wrongpass1'); p.dispatchEvent(new Event('input',{bubbles:true})); } f.requestSubmit(); await new Promise(r => setTimeout(r, 1500)); return [...document.querySelectorAll('main [role=alert], main [role=status]')].map(x => x.textContent).join(' | ')`);
    await nav('/register', 2200); out.register = await ev(`return document.querySelector('main')?.innerText.slice(0, 200)`);
    await nav('/admin', 3000); out.admin = await ev(`return document.body.innerText.slice(0, 300)`); await shot('admin');
    out.adminCalls = apiCalls.filter((c) => /admin/.test(c.url)).length;
    return out;
  });

  // ---------- 9. UI consistency on /shop ----------
  await step('cards', async () => {
    await nav('/shop', 2500);
    await ev(`document.getElementById('all-products').scrollIntoView(); await new Promise(r => setTimeout(r, 1500)); return 1`);
    return ev(`
      const grid = document.querySelector('#all-products [class*="grid-cols"]');
      const cards = [...document.querySelectorAll('#all-products article, #all-products li')].filter(c => c.querySelector('a[href^="/product/"]'));
      const rows = {}; cards.forEach(c => { const r = c.getBoundingClientRect(); const k = Math.round(r.top + scrollY); (rows[k] ||= []).push(Math.round(r.height)); });
      const rowVariance = Object.values(rows).map(h => Math.max(...h) - Math.min(...h));
      const imgBoxes = cards.map(c => c.querySelector('img')).filter(Boolean).map(i => { const r = i.parentElement.getBoundingClientRect(); return +(r.width / r.height).toFixed(2); });
      const perRow = Object.values(rows)[0]?.length;
      const btns = [...document.querySelectorAll('#all-products button')].filter(b => /add to cart/i.test(b.getAttribute('aria-label') || b.textContent)).map(b => Math.round(b.getBoundingClientRect().height));
      return { cards: cards.length, perRow, maxRowHeightDiff: Math.max(0, ...rowVariance), aspectRatios: [...new Set(imgBoxes)], addBtnHeights: [...new Set(btns)], gridClass: grid?.className?.slice(0, 120) };`);
  });

  // ---------- 10. Image format ----------
  await step('imageFormat', async () => {
    await nav('/shop', 2500);
    return ev(`const entries = performance.getEntriesByType('resource').filter(e => /cdn.shopify|idealpackstore/.test(e.name)); const sample = entries.slice(0, 6).map(e => e.name.slice(0, 140)); const sizes = entries.map(e => e.transferSize || e.encodedBodySize || 0); return { count: entries.length, avgKB: Math.round(sizes.reduce((a, b) => a + b, 0) / Math.max(1, sizes.length) / 1024), totalKB: Math.round(sizes.reduce((a, b) => a + b, 0) / 1024), sample }`);
  });

  // ---------- 11. Keyboard + a11y basics ----------
  await step('keyboard', async () => {
    await nav('/', 2500);
    const out = { skipLink: await ev(`const a = document.querySelector('a[href="#main"], a[href="#content"], a.skip-link, a[class*="skip"]'); return a ? a.textContent.trim() : null`), mainLandmark: await ev(`return { main: !!document.querySelector('main'), mainId: document.querySelector('main')?.id || null, lang: document.documentElement.lang }`) };
    const seq = [];
    for (let i = 0; i < 14; i++) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await wait(120);
      seq.push(await ev(`const a = document.activeElement; const s = getComputedStyle(a); return { el: a.tagName + (a.getAttribute('aria-label') ? '[' + a.getAttribute('aria-label').slice(0, 25) + ']' : ':' + a.textContent.trim().slice(0, 25)), outline: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0, ring: s.boxShadow !== 'none' }`));
    }
    out.tabOrder = seq;
    out.noVisibleFocus = seq.filter((s) => !s.outline && !s.ring).map((s) => s.el);
    out.unlabeledButtons = await ev(`return [...document.querySelectorAll('button, a[href]')].filter(b => !(b.textContent.trim() || b.getAttribute('aria-label') || b.getAttribute('title') || b.querySelector('img[alt]:not([alt=""])'))).map(b => b.outerHTML.slice(0, 100)).slice(0, 8)`);
    out.inputsNoLabel = await ev(`return [...document.querySelectorAll('input, select, textarea')].filter(i => i.type !== 'hidden' && !(i.labels?.length || i.getAttribute('aria-label') || i.getAttribute('aria-labelledby'))).map(i => i.outerHTML.slice(0, 100))`);
    // mobile menu keyboard
    return out;
  });

  // ---------- 12. Responsive ----------
  await step('responsive', async () => {
    const out = [];
    const pages = ['/', '/shop', `/product/${sampleProduct.handle}`, '/cart', '/checkout', '/contact'];
    const p1 = products[5];
    for (const w of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
      await viewport(w, w < 768 ? 844 : 900, w < 768);
      for (const page of pages) {
        if (page === '/cart' || page === '/checkout') await ev(`localStorage.setItem('idealpack_cart', JSON.stringify([{ id: 'a', handle: ${JSON.stringify(p1.handle)}, title: ${JSON.stringify(p1.title)}, price: ${p1.price}, image: ${JSON.stringify(p1.image)}, category: 'x', quantity: 1 }])); return 1`);
        await nav(page, 1800);
        const r = await ev(`await new Promise(r => setTimeout(r, 300)); const over = [...document.querySelectorAll('body *')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right > innerWidth + 1 && getComputedStyle(e).position !== 'fixed'; }).filter(e => !e.closest('[class*="overflow-hidden"], [class*="overflow-x"], .no-scrollbar')).slice(0, 3).map(e => e.tagName + '.' + String(e.className).slice(0, 50)); const cols = (() => { const g = document.querySelector('#all-products [class*="grid-cols"]'); if (!g) return null; return getComputedStyle(g).gridTemplateColumns.split(' ').length; })(); const smallText = [...document.querySelectorAll('main p, main a, main button, main span')].filter(e => e.childElementCount === 0 && e.textContent.trim() && parseFloat(getComputedStyle(e).fontSize) < 11).length; const tapSmall = [...document.querySelectorAll('main button, main a[href]')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.height < 24 || b.width < 24); }).length; return { overflowX: document.documentElement.scrollWidth - innerWidth, offenders: over, gridCols: cols, smallText, tapSmall }`);
        out.push({ w, page, ...r });
        if ([320, 390, 768, 1024, 1920].includes(w) && ['/', '/shop', '/checkout'].includes(page)) await shot(`r-${w}-${page.replace(/\//g, '') || 'home'}`);
      }
    }
    await viewport(390, 844, true);
    await nav('/shop', 2200);
    const mobile = {};
    mobile.menu = await ev(`const b = document.querySelector('button[aria-label="Open menu"]'); if (!b) return 'missing'; b.click(); await new Promise(r => setTimeout(r, 700)); const d = document.querySelector('[aria-label="Menu"]'); return d ? { links: d.querySelectorAll('a').length, focusInside: d.contains(document.activeElement) } : 'no dialog'`);
    await shot('mobile-menu');
    mobile.menuEsc = await ev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await new Promise(r => setTimeout(r, 600)); return !document.querySelector('[aria-label="Menu"]')`);
    await nav('/shop', 2200);
    mobile.searchVisible = await ev(`const i = [...document.querySelectorAll('header input')].find(i => i.offsetParent !== null); return !!i`);
    mobile.filterSheet = await ev(`document.getElementById('all-products').scrollIntoView(); await new Promise(r => setTimeout(r, 500)); const b = [...document.querySelectorAll('#all-products button')].find(b => /filter/i.test(b.textContent) && b.offsetParent !== null); if (!b) return 'no filter button'; b.click(); await new Promise(r => setTimeout(r, 800)); return !!document.querySelector('[aria-label="Filters"]')`);
    await shot('mobile-filters');
    out.push({ mobile });
    await viewport(1440, 900);
    return out;
  });

  // ---------- 13. Performance timing ----------
  await step('perf', async () => {
    await ev(`localStorage.clear(); return 1`);
    await send('Network.clearBrowserCache');
    await nav('/shop', 5000);
    return ev(`const n = performance.getEntriesByType('navigation')[0]; const res = performance.getEntriesByType('resource'); const js = res.filter(r => /\\.js/.test(r.name)); const css = res.filter(r => /\\.css|fonts.googleapis/.test(r.name)); return { ttfb: Math.round(n.responseStart), domContentLoaded: Math.round(n.domContentLoadedEventEnd), load: Math.round(n.loadEventEnd), requests: res.length, jsKB: Math.round(js.reduce((a, r) => a + (r.transferSize || 0), 0) / 1024), jsFiles: js.map(r => r.name.split('/').pop().slice(0, 40)), cssKB: Math.round(css.reduce((a, r) => a + (r.transferSize || 0), 0) / 1024), images: res.filter(r => r.initiatorType === 'img').length, renderBlocking: res.filter(r => r.renderBlockingStatus === 'blocking').map(r => r.name.slice(0, 80)) }`);
  });

  writeFileSync(`${DIR}/audit-results.json`, JSON.stringify(R, null, 2));
  console.log('done', Object.keys(R).join(','));
} finally {
  ws?.close();
  chrome.kill();
}
