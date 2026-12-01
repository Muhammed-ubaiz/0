  const sample = products.find((p) => p.category === 'kraft-products');
  await step('headerSearch', async () => {
    await nav('/', 2500);
    const info = await ev(`return [...document.querySelectorAll('input')].filter(i => i.offsetParent !== null).map(i => ({ label: i.getAttribute('aria-label'), inHeader: !!i.closest('header'), type: i.type }))`);
    await setInput('input[aria-label="Search products"]', 'foil');
    await wait(1000);
    const suggest = await ev(`return { options: document.querySelectorAll('[role=option]').length, listbox: !!document.querySelector('[role=listbox]'), productLinks: [...document.querySelectorAll('a[href^="/product/"]')].filter(a => a.closest('form, [role=listbox], [role=dialog]')).length }`);
    await shot('header-suggest');
    await ev(`document.querySelector('input[aria-label="Search products"]').closest('form').requestSubmit(); return 1`); await wait(1800);
    const after = { url: await ev(`return location.pathname + location.search`), count: await liveCount(), scrollY: await ev(`return Math.round(scrollY)`) };
    await nav('/', 2000);
    await setInput('input[aria-label="Search products"]', '');
    await ev(`document.querySelector('input[aria-label="Search products"]').closest('form').requestSubmit(); return 1`); await wait(1200);
    const empty = await ev(`return location.pathname + location.search`);
    const focusStyle = await ev(`const i = document.querySelector('input[aria-label="Search products"]'); i.focus(); await new Promise(r => setTimeout(r, 200)); const s = getComputedStyle(i.closest('form') || i.parentElement); return { border: s.borderColor, shadow: s.boxShadow.slice(0, 60) }`);
    const blurStyle = await ev(`document.activeElement.blur(); await new Promise(r => setTimeout(r, 200)); const s = getComputedStyle(document.querySelector('input[aria-label="Search products"]').closest('form')); return { border: s.borderColor, shadow: s.boxShadow.slice(0, 60) }`);
    return { info, suggest, after, empty, focusStyle, blurStyle };
  });

  const addBtn = `[...document.querySelectorAll('main button')].find(b => /^Add (?!to wishlist)/.test(b.getAttribute('aria-label') || ''))`;
  await step('cardAdd', async () => {
    await ev(`localStorage.clear(); return 1`);
    await nav('/shop', 2500);
    const labels = await ev(`return [...document.querySelectorAll('#all-products button')].slice(0, 6).map(b => b.getAttribute('aria-label') || b.textContent.trim())`);
    const click = await ev(`const b = ${addBtn}; if (!b) return 'missing'; b.click(); await new Promise(r => setTimeout(r, 900)); const d = document.querySelector('[role=dialog]'); return { label: b.getAttribute('aria-label').slice(0, 50), drawer: d && d.getAttribute('aria-label'), drawerText: d && d.innerText.slice(0, 200).replace(/\\n/g, ' | ') }`);
    await shot('cart-drawer');
    const s1 = await storage();
    const focusInDrawer = await ev(`const d = document.querySelector('[role=dialog]'); return d ? d.contains(document.activeElement) : null`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await wait(700);
    const escClosed = await ev(`return !document.querySelector('[role=dialog]')`);
    await ev(`${addBtn}.click(); await new Promise(r => setTimeout(r, 700)); return 1`);
    const s2 = await storage();
    await nav('/category/kraft-products', 2500);
    const cat = await ev(`const b = ${addBtn}; if (!b) return 'missing'; b.click(); await new Promise(r => setTimeout(r, 700)); return 'ok'`);
    await nav('/', 2500);
    const home = await ev(`const b = ${addBtn}; if (!b) return 'missing'; b.scrollIntoView(); b.click(); await new Promise(r => setTimeout(r, 700)); return 'ok'`);
    const s3 = await storage();
    await ev(`localStorage.setItem('idealpack_wishlist', JSON.stringify([{ handle: ${JSON.stringify(sample.handle)}, title: 'x', price: ${sample.price}, image: ${JSON.stringify(sample.image)}, category: 'kraft-products' }])); return 1`);
    await nav('/wishlist', 2200);
    const wishButtons = await ev(`return [...document.querySelectorAll('main button')].map(b => (b.getAttribute('aria-label') || b.textContent).trim().slice(0, 40))`);
    await shot('wishlist-filled');
    await nav(`/product/${sample.handle}`, 2500);
    const pdpQty = await ev(`const plus = [...document.querySelectorAll('main button')].find(b => /increase/i.test(b.getAttribute('aria-label') || '')); const box = plus.parentElement; const before = box.innerText; plus.click(); await new Promise(r => setTimeout(r, 300)); plus.click(); await new Promise(r => setTimeout(r, 300)); return { before, after: box.innerText }`);
    const pdpText = await ev(`return document.querySelector('main').innerText.slice(0, 900)`);
    await nav('/product/no-such-product', 2200);
    const missing = await ev(`return document.querySelector('main').innerText.slice(0, 200)`);
    await nav('/category/no-such-category', 2200);
    const missingCat = await ev(`return document.querySelector('main').innerText.slice(0, 200)`);
    return { labels, click, s1, focusInDrawer, escClosed, s2, cat, home, s3, wishButtons, pdpQty, pdpText, missing, missingCat };
  });

  const fillCheckout = async () => {
    for (const [k, v] of Object.entries({ firstName: 'Audit', email: 'audit@example.com', phone: '+971500000000', address: 'Test address 1' })) await setInput(`main form [name=${k}]`, v);
  };
  const seedCart = (price, qty, title = 'x') => ev(`localStorage.setItem('idealpack_cart', JSON.stringify([{ id: 'a', handle: ${JSON.stringify(sample.handle)}, title: ${JSON.stringify(title)}, price: ${price}, image: '', category: 'kraft-products', quantity: ${qty} }])); return 1`);
  await step('orderBody', async () => {
    await seedCart(0.01, 5, 'Tampered title');
    await nav('/checkout', 2500);
    await fillCheckout();
    apiMode = 'ok'; apiCalls = [];
    await ev(`document.querySelector('main form button[type=submit]').click(); return 1`); await wait(2000);
    const post = apiCalls.find((c) => c.method === 'POST');
    const confirm = await ev(`return document.querySelector('main')?.innerText.slice(0, 300).replace(/\\n/g, ' | ')`);

    await seedCart(sample.price, 1);
    await nav('/checkout', 2500);
    await fillCheckout();
    apiMode = 'hold'; holdMs = 2500; apiCalls = [];
    await ev(`document.querySelector('main form button[type=submit]').scrollIntoView({ block: 'center' }); return 1`);
    await wait(300);
    const pos = await ev(`const r = document.querySelector('main form button[type=submit]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }`);
    for (let i = 0; i < 2; i++) {
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pos.x, y: pos.y, button: 'left', clickCount: i + 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pos.x, y: pos.y, button: 'left', clickCount: i + 1 });
      await wait(80);
    }
    await wait(3200);
    const realDouble = apiCalls.filter((c) => c.method === 'POST').length;

    await seedCart(sample.price, 1);
    await nav('/checkout', 2500);
    await fillCheckout();
    apiCalls = [];
    await ev(`document.querySelector('main form [name=address]').focus(); return 1`);
    for (let i = 0; i < 2; i++) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
    }
    await wait(3200);
    const doubleEnter = apiCalls.filter((c) => c.method === 'POST').length;
    apiMode = 'refuse';
    return { body: post && post.body, confirm, realDouble, doubleEnter };
  });
  writeFileSync(`${DIR}/audit2-results.json`, JSON.stringify(R, null, 2));
  console.log('done');
} finally { ws?.close(); chrome.kill(); }
