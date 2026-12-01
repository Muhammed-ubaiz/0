  // ===== Re-test after fixes. BASE = production build on the Hosting emulator; DEV = dev server + local backend. =====
  const DEV = 'http://localhost:5173';
  const sample = products.find((p) => p.category === 'kraft-products');
  const ampProduct = products.find((p) => /&amp;/.test(p.title));
  const routes = ['/', '/shop', '/categories', '/category/kraft-products', `/product/${sample.handle}`, `/product/${ampProduct.handle}`, '/wishlist', '/cart', '/login', '/register', '/about', '/contact', '/contact?type=wholesale', '/privacy-policy', '/terms', '/refund-policy', '/admin', '/no-such-page', '/product/no-such-product', '/category/no-such-category', '/products', `/products/${sample.handle}`, '/collections/all', '/collections/kraft-products'];

  await step('routes', async () => {
    const list = [];
    for (const route of routes) {
      consoleLog = []; failed = []; badStatus = [];
      await nav(route, 2600);
      await ev(`window.scrollTo(0, document.body.scrollHeight); await new Promise(r => setTimeout(r, 800)); window.scrollTo(0, 0); await new Promise(r => setTimeout(r, 400)); return 1`);
      const info = await ev(`
        const meta = (sel) => document.querySelector(sel)?.getAttribute('content') ?? null;
        const heads = [...document.querySelectorAll('h1,h2,h3,h4')].map(h => +h.tagName[1]);
        let skips = 0; for (let i = 1; i < heads.length; i++) if (heads[i] - heads[i-1] > 1) skips++;
        return {
          final: location.pathname + location.search,
          title: document.title,
          description: meta('meta[name=description]'),
          robots: meta('meta[name=robots]'),
          canonical: document.querySelector('link[rel=canonical]')?.href ?? null,
          ogTitle: meta('meta[property="og:title"]'), ogImage: meta('meta[property="og:image"]'),
          jsonLd: [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap(s => { try { const d = JSON.parse(s.textContent); return (Array.isArray(d) ? d : [d]).map(x => x['@type']); } catch { return ['invalid']; } }),
          h1: [...document.querySelectorAll('h1')].map(h => h.textContent.trim().slice(0, 60)),
          headingSkips: skips,
          broken: [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.src).length,
          overflowX: document.documentElement.scrollWidth - innerWidth,
          rawEntities: (document.body.innerText.match(/&amp;|&quot;|&#\\d+;/g) || []).length,
          skipLink: !!document.querySelector('a[href="#main"]'),
        };`);
      list.push({ route, ...info, console: [...new Set(consoleLog)].slice(0, 5), failed: [...new Set(failed)].slice(0, 4), badStatus: [...new Set(badStatus)].slice(0, 4) });
    }
    return list;
  });

  await step('links', async () => {
    await nav('/', 2500);
    const hrefs = await ev(`return [...new Set([...document.querySelectorAll('header a[href^="/"], footer a[href^="/"]')].map(a => a.getAttribute('href')))]`);
    const results = [];
    for (const href of hrefs) {
      await nav(href, 1800);
      results.push({ href, notFound: await ev(`return /Page not found/.test(document.body.innerText)`) });
    }
    return { count: hrefs.length, broken: results.filter((r) => r.notFound).map((r) => r.href), legal: hrefs.filter((h) => /privacy|terms|refund/.test(h)) };
  });

  await step('searchFilters', async () => {
    const out = {};
    for (const [label, q] of [['valid', 'paper cup'], ['partial', 'alum'], ['units', '500ml'], ['none', 'zzqqxx'], ['xss', '<img src=x onerror=alert(1)>'], ['ampersand', 'hot & cold']]) {
      await nav(`/shop?q=${encodeURIComponent(q)}`, 2000);
      out[label] = { count: await liveCount(), injected: await ev(`return !!document.querySelector('img[src="x"]')`) };
    }
    await nav('/shop?min=50&max=10', 2000); out.reversedRange = await liveCount();
    out.reversedRangeExpected = products.filter((p) => p.price >= 10 && p.price <= 50).length;
    await nav('/shop?min=-5&max=10', 2000); out.negativeMin = await liveCount();
    out.negativeMinExpected = products.filter((p) => p.price <= 10).length;
    await nav('/shop?category=nope', 2000); out.unknownCategory = await liveCount();
    await nav('/shop', 2200);
    await ev(`document.getElementById('all-products').scrollIntoView(); return 1`); await wait(400);
    await clickText('aside button', '/Kraft Products/'); await wait(800);
    await setInput('aside input[aria-label="Min price in AED"]', '5'); await wait(400);
    await setInput('aside input[aria-label="Max price in AED"]', '20'); await wait(800);
    out.combined = { url: await ev(`return location.search`), count: await liveCount(), expected: products.filter((p) => p.category === 'kraft-products' && p.price >= 5 && p.price <= 20).length };
    await setInput('aside input[aria-label="Min price in AED"]', '-7'); await wait(600);
    out.typedNegative = await ev(`return location.search`);
    for (const s of ['price-asc', 'price-desc', 'title-asc']) {
      await nav(`/shop?sort=${s}`, 1800);
      const list = await ev(`return [...document.querySelectorAll('#all-products a[href^="/product/"]')].map(a => a.getAttribute('href').split('/').pop()).filter((v, i, a) => a.indexOf(v) === i).slice(0, 24)`);
      const ps = list.map((h) => products.find((p) => p.handle === h)).filter(Boolean);
      out[s] = s === 'price-asc' ? ps.every((p, i) => !i || ps[i - 1].price <= p.price) : s === 'price-desc' ? ps.every((p, i) => !i || ps[i - 1].price >= p.price) : ps.length === 24;
    }
    return out;
  });

  await step('cartWishlist', async () => {
    const out = {};
    await ev(`localStorage.clear(); return 1`);
    await nav('/shop', 2500);
    out.wishAdd = await ev(`const b = document.querySelector('#all-products button[aria-label*="ishlist"]'); b.click(); await new Promise(r => setTimeout(r, 400)); return b.getAttribute('aria-label')`);
    await nav('/shop', 2200); out.wishPersist = (await storage()).wish.length;
    out.cardAdd = await ev(`const b = [...document.querySelectorAll('#all-products button')].find(b => /^Add (?!to wishlist)/.test(b.getAttribute('aria-label') || '')); b.click(); await new Promise(r => setTimeout(r, 900)); const d = document.querySelector('[role=dialog]'); return { drawer: d?.getAttribute('aria-label'), focusInside: !!d && d.contains(document.activeElement), focused: document.activeElement?.getAttribute('aria-label') }`);
    // Tab cycles inside the drawer
    const tabs = [];
    for (let i = 0; i < 25; i++) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      tabs.push(await ev(`return !!document.querySelector('[role=dialog]')?.contains(document.activeElement)`));
    }
    out.tabStaysInDrawer = tabs.every(Boolean);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await wait(700);
    out.escCloses = await ev(`return !document.querySelector('[role=dialog]')`);
    out.focusReturned = await ev(`return document.activeElement?.getAttribute('aria-label')?.slice(0, 40) ?? document.activeElement?.tagName`);
    out.bodyScrollRestored = await ev(`return document.body.style.overflow`);
    await nav(`/product/${sample.handle}`, 2500);
    await ev(`const plus = [...document.querySelectorAll('main button')].find(b => /increase/i.test(b.getAttribute('aria-label') || '')); plus.click(); await new Promise(r => setTimeout(r, 200)); [...document.querySelectorAll('main button')].find(b => /add to cart/i.test(b.textContent)).click(); await new Promise(r => setTimeout(r, 800)); return 1`);
    out.afterPdp = await storage();
    await nav('/cart', 2200);
    await ev(`[...document.querySelectorAll('main button')].find(b => /increase/i.test(b.getAttribute('aria-label') || '')).click(); await new Promise(r => setTimeout(r, 300)); return 1`);
    out.afterInc = (await storage()).cart.map((c) => c[1]);
    await ev(`[...document.querySelectorAll('main button')].find(b => /decrease/i.test(b.getAttribute('aria-label') || '')).click(); await new Promise(r => setTimeout(r, 300)); return 1`);
    out.afterDec = (await storage()).cart.map((c) => c[1]);
    out.summary = await ev(`return (document.querySelector('main')?.innerText.match(/Subtotal[\\s\\S]{0,170}/) || [''])[0].replace(/\\n/g, ' | ')`);
    await nav('/cart', 2000); out.afterReload = (await storage()).cart.length;
    // Tampered storage is rebuilt from the catalogue
    await ev(`localStorage.setItem('idealpack_cart', JSON.stringify([{ handle: ${JSON.stringify(sample.handle)}, title: 'Tampered', price: 0.01, quantity: 3 }, { handle: 'neg', title: 'Neg', price: 10, quantity: -4 }, { handle: ${JSON.stringify(sample.handle)}, quantity: 5000 }])); return 1`);
    await nav('/cart', 2200);
    out.tampered = { storage: await storage(), summary: await ev(`return (document.querySelector('main')?.innerText.match(/Subtotal[\\s\\S]{0,120}/) || [''])[0].replace(/\\n/g, ' | ')`), plusDisabledAtMax: await ev(`return [...document.querySelectorAll('main button')].find(b => /increase/i.test(b.getAttribute('aria-label') || ''))?.disabled`) };
    return out;
  });

  await step('checkoutProdBuild', async () => {
    const out = {};
    await ev(`localStorage.setItem('idealpack_cart', JSON.stringify([{ handle: ${JSON.stringify(sample.handle)}, quantity: 1 }])); return 1`);
    await nav('/checkout', 2500);
    apiCalls = [];
    await ev(`document.querySelector('main form button[type=submit]').click(); return 1`); await wait(600);
    out.emptySubmit = { errors: await ev(`return [...document.querySelectorAll('main form [aria-invalid=true]')].map(e => e.name)`), focused: await ev(`return document.activeElement?.name`), requests: apiCalls.length };
    for (const [k, v] of Object.entries({ firstName: '   ', email: 'a@b', phone: 'abc', address: '    ' })) await setInput(`main form [name=${k}]`, v);
    await ev(`document.querySelector('main form button[type=submit]').click(); return 1`); await wait(600);
    out.badValues = { messages: await ev(`return [...document.querySelectorAll('main form [aria-invalid=true]')].map(e => e.name + ': ' + document.getElementById(e.getAttribute('aria-describedby'))?.textContent)`), requests: apiCalls.length };
    await shot('v2-checkout-errors', true);
    for (const [k, v] of Object.entries({ firstName: 'Audit', lastName: 'Test', email: 'audit@example.com', phone: '050 123 4567', address: 'Test street 1', city: 'Al Nahda' })) await setInput(`main form [name=${k}]`, v);
    await ev(`document.querySelector('main form button[type=submit]').click(); return 1`); await wait(1500);
    const wa = await ev(`return document.querySelector('[role=alert] a[href*="wa.me"]')?.href || null`);
    out.noApiFallback = { requests: apiCalls.length, alert: await ev(`return document.querySelector('[role=alert]')?.innerText.replace(/\\n/g, ' | ').slice(0, 200)`), whatsappMessage: wa ? decodeURIComponent(wa.split('text=')[1]).slice(0, 400) : null, cartKept: (await storage()).cart.length };
    out.legalLinks = await ev(`return [...document.querySelectorAll('main form a[href]')].map(a => a.getAttribute('href')).filter(h => /terms|refund/.test(h))`);
    out.vatLine = await ev(`return (document.querySelector('main')?.innerText.match(/Includes 5% VAT[^\\n]*/) || [''])[0]`);
    await shot('v2-checkout-whatsapp');
    return out;
  });

  await step('contactProdBuild', async () => {
    const out = {};
    await nav('/contact?type=wholesale', 2500);
    await ev(`document.querySelector('main form').requestSubmit(); return 1`); await wait(500);
    out.emptyErrors = await ev(`return [...document.querySelectorAll('main form [aria-invalid=true]')].map(e => e.name)`);
    for (const [k, v] of Object.entries({ name: 'Audit', email: 'audit@example.com', phone: 'x', message: 'Audit test – not a real enquiry' })) await setInput(`main form [name=${k}]`, v);
    await ev(`document.querySelector('main form').requestSubmit(); return 1`); await wait(500);
    out.badPhone = await ev(`return [...document.querySelectorAll('main form [aria-invalid=true]')].map(e => e.name)`);
    await setInput('main form [name=phone]', '+971 50 123 4567');
    await ev(`document.querySelector('main form').requestSubmit(); return 1`); await wait(1200);
    out.fallback = await ev(`return { text: document.querySelector('[role=alert]')?.innerText.replace(/\\n/g, ' | ').slice(0, 160), whatsapp: !!document.querySelector('[role=alert] a[href*="wa.me"]') }`);
    return out;
  });

  await step('mobileA11y', async () => {
    const out = {};
    await viewport(390, 844, true);
    await nav('/shop', 2500);
    out.menuOpen = await ev(`document.querySelector('button[aria-label="Open menu"]').focus(); document.querySelector('button[aria-label="Open menu"]').click(); await new Promise(r => setTimeout(r, 700)); const d = document.querySelector('[aria-label="Menu"]'); return { open: !!d, focusInside: !!d && d.contains(document.activeElement) }`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await wait(700);
    out.menuEscCloses = await ev(`return !document.querySelector('[aria-label="Menu"]')`);
    out.focusBackOnMenuButton = await ev(`return document.activeElement?.getAttribute('aria-label')`);
    out.filterSheet = await ev(`document.getElementById('all-products').scrollIntoView(); await new Promise(r => setTimeout(r, 400)); const b = [...document.querySelectorAll('#all-products button')].find(b => /filter/i.test(b.textContent) && b.offsetParent !== null); b.click(); await new Promise(r => setTimeout(r, 800)); const d = document.querySelector('[aria-label="Filters"]'); return { open: !!d, focusInside: !!d && d.contains(document.activeElement) }`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await wait(700);
    out.filterEscCloses = await ev(`return !document.querySelector('[aria-label="Filters"]')`);
    await shot('v2-mobile-shop');
    const widths = {};
    for (const w of [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920]) {
      await viewport(w, w < 768 ? 844 : 900, w < 768);
      const per = [];
      for (const page of ['/', '/shop', `/product/${sample.handle}`, '/checkout', '/contact', '/terms']) {
        await nav(page, 1500);
        per.push(await ev(`return document.documentElement.scrollWidth - innerWidth`));
      }
      widths[w] = Math.max(...per);
    }
    out.maxOverflowByWidth = widths;
    await viewport(1440, 900);
    // Skip link: first Tab focuses it, Enter moves focus to main
    await nav('/', 2200);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    out.firstTab = await ev(`const a = document.activeElement; const r = a.getBoundingClientRect(); return { text: a.textContent.trim(), visible: r.width > 1 && r.height > 1 }`);
    return out;
  });

  await step('quickViewDialog', async () => {
    await viewport(1440, 900);
    await nav('/shop', 2500);
    const r = await ev(`const q = document.querySelector('button[aria-label^="Quick view"]'); q.click(); await new Promise(r => setTimeout(r, 900)); const d = document.querySelector('[role=dialog][aria-label^="Quick view"]'); return { open: !!d, focusInside: !!d && d.contains(document.activeElement), title: d?.getAttribute('aria-label').slice(0, 70) }`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await wait(700);
    r.escCloses = await ev(`return !document.querySelector('[role=dialog][aria-label^="Quick view"]')`);
    r.focusReturned = await ev(`return document.activeElement?.getAttribute('aria-label')?.slice(0, 30)`);
    return r;
  });

  // ---- End to end against the dev server + local backend (memory storage, nothing saved to Firestore) ----
  await step('e2eCheckout', async () => {
    const out = {};
    apiMode = 'pass';
    await send('Page.navigate', { url: `${DEV}/` }); await wait(4000);
    await ev(`localStorage.setItem('idealpack_cart', JSON.stringify([{ handle: ${JSON.stringify(sample.handle)}, title: 'Tampered', price: 0.01, quantity: 2 }])); return 1`);
    await send('Page.navigate', { url: `${DEV}/checkout` }); await wait(4000);
    out.summaryShown = await ev(`return (document.querySelector('main')?.innerText.match(/Order summary[\\s\\S]{0,140}/) || [''])[0].replace(/\\n/g, ' | ')`);
    for (const [k, v] of Object.entries({ firstName: 'Audit', lastName: 'Test', email: 'audit@example.com', phone: '050 123 4567', address: 'Test street 1' })) await setInput(`main form [name=${k}]`, v);
    apiCalls = [];
    const pos = await ev(`const b = document.querySelector('main form button[type=submit]'); b.scrollIntoView({ block: 'center' }); await new Promise(r => setTimeout(r, 300)); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`);
    for (let i = 0; i < 3; i++) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pos.x, y: pos.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pos.x, y: pos.y, button: 'left', clickCount: 1 });
      await wait(40);
    }
    await wait(5000);
    const posts = apiCalls.filter((c) => c.method === 'POST' && /orders/.test(c.url));
    out.postsSent = posts.length;
    out.requestBody = posts[0]?.body;
    out.confirmation = await ev(`return document.querySelector('main')?.innerText.slice(0, 260).replace(/\\n/g, ' | ')`);
    out.cartCleared = (await storage()).cart.length === 0;
    await shot('v2-e2e-confirmation');
    apiMode = 'refuse';
    return out;
  });

  writeFileSync(`${DIR}/audit3-results.json`, JSON.stringify(R, null, 2));
  console.log('done', Object.keys(R).join(','));
} finally { ws?.close(); chrome.kill(); }
