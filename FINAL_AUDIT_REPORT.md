# Ideal Pack Store: Final Audit Report (after fixes)

| | |
|---|---|
| **Date** | 26 November 2026 |
| **Site** | https://idealpack-store.firebaseapp.com (same site as https://idealpack-store.web.app) |
| **Baseline** | `ECOMMERCE_AUDIT_REPORT.md` (25 Nov 2026), 161 tests on the live site |
| **What was tested after the fixes** | The new production build, served locally by the Firebase Hosting emulator, plus the dev server against the local backend for end-to-end checkout. **Nothing has been deployed or pushed yet.** |
| **Test tools** | Headless Chrome over the DevTools Protocol (Playwright-style scripted flows), Lighthouse 12.6.1, Node's built-in test runner, `curl`, ESLint, the Vite production build, `npm audit` |

## Production readiness: **Ready to deploy as a storefront with WhatsApp ordering. Not yet ready for online ordering.**

All code-level issues from the audit that could be fixed without business decisions or paid services are fixed and verified. The site can go live once you approve, but:

- **Online orders still need the backend deployed.** The order API (`backend/`) is not hosted anywhere. The new production build no longer calls `localhost`. When the API is unavailable, checkout and the contact form offer **"Send order on WhatsApp"** with the full order filled in, so customers can still buy. Real online orders need the backend on Cloud Run or Cloud Functions (Firebase Blaze plan) and `VITE_API_URL` set.
- **The legal pages are drafts.** They are written from how the store works today, but you must confirm the return window (7 days), the damage-report window (48 hours) and the refund timing (14 days) before launch.

---

## 1. Scores

| Score | Before (25 Nov, live site) | After (26 Nov, new build) | Basis |
|---|---|---|---|
| **Performance** | 74 | **88** | Lighthouse median of 3 runs per page, mobile weighted 2:1. Mobile mean 84 (Home 78, Shop 76, Product 86, Category 94); desktop mean 98 (Home 99, Shop 97, Product 98) |
| **SEO** | 27 | **92** | Lighthouse SEO 100 on all 7 measured page/device pairs; titles, descriptions, canonical, Open Graph, JSON-LD, sitemap and robots all present. Points off for no prerendering, a soft 404 status, and the custom domain not connected |
| **UI/UX** | 71 | **89** | Brand kept (white base, navy/blue dominant, red only for calls to action and accents). Fixed: `&amp;` titles, low-contrast text, a hidden floating button over checkout, field error messages, legal pages. Remaining: WhatsApp button contrast (your decision), "Accounts coming soon" |
| **Functionality** | 40 | **80** | Every browsing, cart, wishlist and checkout flow passes; end-to-end order verified against the local backend. Capped because online ordering on the live site needs the backend deployed |
| Accessibility | 75 | **97** | Lighthouse 100 on mobile, 96 on desktop (the WhatsApp button only); keyboard, dialog and skip-link tests pass |
| Security | 33 | **84** | Server-side pricing and validation, rate limits, limited CORS, closed endpoints, locked rules file, security headers configured. Remaining: rules and headers not yet deployed, Firebase SDK advisories |
| **Overall** | 30 | **88** | Mean of the six scores above |

**How the scores were set:**
- **Performance** is the measured Lighthouse result, with no adjustment.
- **The other scores** start from the share of that area's checks that passed. Points come off for each remaining issue in proportion to its severity, as listed in section 4.
- **Untested items are never counted as passed.**

### Lighthouse detail

The runs used the production build on the Hosting emulator. Lighthouse's CPU benchmark was between 2,006 and 2,302 for every run, so all runs are comparable.

| Page | Mobile Performance | Mobile LCP | Desktop Performance | Accessibility (m/d) | Best practices | SEO |
|---|---|---|---|---|---|---|
| Home `/` | 78 / 78 / 78 | 3.5–3.8 s | 98 / 99 / 100 | 100 / 96 | 100 | 100 |
| Shop `/shop` | 75 / 76 / 78 | 3.6–3.9 s | 96 / 97 / 99 | 100 / 96 | 100 | 100 |
| Product `/product/20-oz-kraft-…` | 79 / 86 / 91 | 2.9–4.3 s | 97 / 98 / 98 | 100 / 96 | 100 | 100 |
| Category `/category/kraft-products` | 94 / 94 / 95 | 2.1–2.2 s | not run | 98 / — | 100 | 100 |

CLS (layout shift) was 0 to 0.004 on every run; it was 0.21 on the product page and 0.09 on Shop before the fixes.

**The "above 90" target:**
- **Met:** all desktop pages, mobile Category, and mobile Product in one of three runs.
- **Not met:** mobile Home and mobile Shop (76–78).
- **Why:** this is a client-rendered app. On Lighthouse's simulated slow 4G, the browser must download and run about 200 KB (gzipped) of JavaScript before the hero heading can appear.
- **What would close the gap** is pre-rendering the HTML at build time (see R-05). That is a build-architecture change, so I did not make it without asking.

---

## 2. Issues fixed and verified

Every row was verified after the change, by the browser re-test (`audit-evidence/after-fixes/browser-retest-results.json`), the API test, unit tests, or Lighthouse. The IDs refer to the 25 Nov report.

### Ordering and checkout

| ID | Issue | Fix | Verified |
|---|---|---|---|
| F-48, F-55, T-10 | Live build called `http://localhost:5000`, so every order and enquiry failed | A production build never calls localhost. With no API configured, or when the API can't be reached, checkout and contact show **Send on WhatsApp** with the full order or message filled in; the cart is kept | Production build: 0 API requests, the WhatsApp link carries items, total, payment method, name, phone, email and address |
| SEC-09, B-04 | Server trusted browser prices and totals | `backend/lib/orders.js` prices every line from the catalogue, adds delivery (AED 15 under AED 200) and returns the totals; the browser now sends only handle and quantity | A tampered order (AED 0.01 × 2) was saved at AED 377.06 × 2 = AED 754.12; the E2E request body has no prices |
| SEC-10, F-40, F-41 | No quantity or price checks; a negative cart total was possible | The cart is rebuilt from the catalogue on load; quantities are whole numbers from 1 to 999 on the client and server; + is disabled at 999 | A tampered cart (price 0.01, quantity −4, quantity 5000) became 1 line at the catalogue price, quantity 999; server returns 400 for −4 and 100000 |
| F-53 | Order IDs could collide and overwrite orders | Random 40-bit IDs (`IP-YYMMDD-XXXXXXXXXX`) saved with `create()`, which can never overwrite | Unit test plus API test |
| F-51 | Possible duplicate orders | Submit guard in the page, plus an `Idempotency-Key` header: a repeated submit returns the same order | 3 rapid clicks gave 1 request; a repeated key returned 200 with the same order number |
| F-45, F-46, F-47, F-56, SEC-15 | Phone `abc`, spaces-only names and `a@b` accepted | Shared validators (UAE mobile and landline, real email, trimmed text) on checkout, the contact form and the server, with inline messages and focus on the first error | Browser: 4 inline errors, 0 requests sent. API: 400 with a clear message for each case |
| T-11 | Orders silently kept in memory | Production returns 503 instead of pretending to save; memory fallback is development-only and logged | Code plus log (`[Memory] … (development)`) |
| SEC-07, SEC-08 | Public order lookup, open seed endpoint | `GET /api/orders/:id` removed; `/api/seed` requires an admin | 404 and 401 |
| SEC-16 | CORS open to every site; no rate limits | CORS limited to the store's own sites; 10 orders and 5 enquiries per 10 minutes per IP; 50 KB body limit; JSON errors for malformed requests | Foreign origin gets no CORS header; enquiry limit returned 429 on the 5th request; 413 for oversized and 400 for malformed bodies |
| B-02 | VAT shown only as "Included" | Summary shows "Includes 5% VAT of AED x"; the server stores `vatIncluded` | Browser: "Includes 5% VAT of AED 17.96" |
| SEC-17 | No legal pages | New `/privacy-policy`, `/terms` and `/refund-policy` pages, linked in the footer and on checkout (**drafts: owner must review**) | Pages render, are linked, and are in the sitemap |

### SEO

| ID | Issue | Fix | Verified |
|---|---|---|---|
| S-01, S-02 | Same title and description on every page | `Seo` component sets the title, description, canonical and Open Graph per page | Every distinct page has its own title; Lighthouse SEO 100 |
| S-04 | No structured data | JSON-LD: Organization (home, about), Product with an AED Offer and BreadcrumbList (products), BreadcrumbList with ItemList (categories), BreadcrumbList (shop, contact, policies) | Read back from the rendered page |
| S-06, S-07 | No robots.txt or sitemap | Generated before every build: 397 URLs, with private pages disallowed | Served as `text/plain` and `application/xml` |
| S-08, S-09 | No canonical or Open Graph tags | Per page, plus static defaults in `index.html` for crawlers that don't run JavaScript | Read back from every route |
| S-10 (partly) | Not-found pages indexable | `noindex` and a real H1 on not-found, cart, wishlist, checkout, login, register and admin pages | `robots: noindex, follow` on those routes |

### Accessibility

| ID | Issue | Fix | Verified |
|---|---|---|---|
| A-06, M-03 | Dialogs didn't move focus or trap Tab; mobile menu ignored Escape | Shared `useDialog` hook for the cart drawer, quick view, mobile menu and filter sheet: focus moves in, Tab is trapped, Escape closes, focus returns | Drawer: focus inside, 25 Tabs stayed inside, Escape closed it; the menu returned focus to "Open menu" |
| A-07 | Contrast failures (red buttons 4.43:1, grey text 4.24:1) | Brand red deepened one shade, `#ED171F` to `#E8161E` (4.60:1, looks the same); small grey text raised to 70% ink | Lighthouse colour-contrast passes on mobile |
| A-08, A-09, A-05 | Label mismatches, skipped heading levels, no skip link | Visible text used as accessible names; footer and filter headings fixed; "Skip to content" link added | 0 heading skips on 24 routes; first Tab reaches the skip link |
| M-08 | Price slider targets were 20 px | 24 px | Code |

### UI/UX and data

| ID | Issue | Fix | Verified |
|---|---|---|---|
| U-05 | 52 titles showed `&amp;` | Entities decoded when the catalogue loads (frontend and backend) | 0 raw entities on 24 routes; unit test checks all 377 titles; search "hot & cold" finds 3 |
| F-21, F-22, F-23 | Reversed price range, negative minimum, unknown category | Range swapped, negatives treated as 0, unknown category shows all | 284 = 284, 58 = 58, unknown category shows 377 |
| U-13 | Hero heading faded in from invisible (delayed LCP) | Heading visible on first paint; the smaller elements still animate | LCP element paints with the page |
| new | Floating WhatsApp button covered the checkout summary buttons on desktop | Hidden on `/checkout`, which has its own WhatsApp ordering button | Code (screenshot `v2-checkout-whatsapp.png` was taken before this fix) |
| T-06 | No error boundary | App-level and page-level error boundaries with Reload and WhatsApp options; navigating clears the error | Code |

### Performance

| ID | Issue | Fix | Verified |
|---|---|---|---|
| P-02, P-05 | Google Fonts stylesheet blocked rendering for about 1 s | `@font-face` rules moved into the app CSS (font files still on Google's server); the two brand fonts are preloaded | Render-blocking request removed; CLS 0 |
| P-04 | One 933 KB bundle | Pages people rarely land on load on demand; unused and duplicate catalogue fields left out of the bundle | Main bundle 663 KB (183 KB gzipped), down from 933 KB (217 KB gzipped); 11 pages load on demand |
| new | Product page layout shift 0.21 (lazy page pushed the footer) | Product and category pages load with the app; loading placeholder is a full screen tall | CLS 0 |
| P-08 | No responsive images | Product cards use `srcset` (240–640 px) and `sizes` | Code |
| P-06 | Assets cached for 1 hour | `firebase.json`: `/assets/**` cached 1 year, immutable; HTML `no-cache` | **Not verifiable until deployed** (see 3.2) |

### Security and repository

| ID | Issue | Fix | Verified |
|---|---|---|---|
| SEC-04 | Repository rules allowed public reads of orders | `firestore.rules`: orders and enquiries closed to browsers; catalogue read-only; everything else denied | File reviewed. The live rules already deny all browser access (tested 25 Nov) |
| SEC-18 | No security headers | `firebase.json`: CSP, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy | **Not verifiable until deployed** (see 3.2) |
| S-14 | Old Shopify URLs only redirected by JavaScript | `firebase.json` 301 redirects for `/products/*`, `/collections/*`, `/pages/*`, `/about-us`, `/contact-us` | **Not verifiable until deployed**; the in-app redirects still work |
| SEC-13 | No root `.gitignore`; `.env` not ignored | Root `.gitignore` covers `.env*`, keys, `node_modules`, `dist`, `.firebase`, `__pycache__` | File. Untracking `backend/node_modules` and the other junk happens in the commit (needs your approval) |
| T-04, T-05 | 8 lint errors, no tests | Lint clean (contexts split into hook and provider files); 18 unit tests (10 frontend, 8 backend) with Node's built-in runner, no new packages | `npm run lint` clean; `npm test` 10/10 and 8/8 |
| dev | `node --watch` restarted the backend mid-request when `node_modules` changed | Watch limited to the backend's own source files | No restarts during the API test |

---

## 3. Results of every test run

| Check | Result |
|---|---|
| `npm run build` (frontend) | Passes. Generates 397 sitemap URLs. One size warning remains for the 663 KB main chunk |
| `npx eslint .` (frontend) | 0 errors, 0 warnings |
| `npm test` (frontend) | 10 / 10 pass |
| `npm test` (backend) | 8 / 8 pass. One test was corrected: it expected the numeric string `"3"` to be rejected, which the server reasonably accepts |
| Browser re-test, 24 routes | 0 console errors, 0 failed requests, 0 broken images, 0 horizontal overflow, one H1 per page |
| Browser re-test, flows | Search (6 queries), filters (7 cases), sorting (3), wishlist, cart (add from card, quick view, product page; + / −; reload; tampered storage), checkout (empty, invalid, fallback), contact (empty, invalid, fallback), dialogs (4), skip link, 9 widths × 6 pages: all pass |
| End-to-end checkout (dev site + local backend, memory storage) | 3 rapid clicks gave 1 request with no prices in it, and the confirmation showed order `IP-261126-…` with the server total of AED 754.12; the cart cleared |
| API test (`apitest.mjs`, plus 2 CORS checks with `curl`) | 20 + 2 checks pass (see the table in section 2) |
| `npm audit --omit=dev` | Frontend: 4 high (`@grpc/grpc-js` ≤ 1.13.5, inside `firebase`; Node-only, not in the browser bundle). Backend: 8 moderate (`uuid`, inside `firebase-admin`). Not fixed: the only fix is a breaking major update |

**No test was skipped or faked.** During testing, no order or enquiry reached Firestore: the machine has no Google credentials, the backend log shows every write failing over to development memory, and the live site was not touched.

### 3.2 What can only be verified after deploying

The local Firebase server (firebase-tools 15.34.1) does not apply `redirects` or `headers`. I confirmed this with a one-line test config that also got neither. These four items are configured but **unverified until deployed**:

1. Security headers, including the CSP. **Watch the browser console after deploying:** if the CSP blocks something, remove or adjust that header.
2. Cache headers.
3. The 301 redirects.
4. The new `firestore.rules`.

---

## 4. Remaining issues

| # | Issue | Severity | Why it is not fixed | What's needed |
|---|---|---|---|---|
| R-01 | **Order API not deployed**, so the live site takes orders through WhatsApp, not online | High | Needs the Firebase Blaze plan or Cloud Run, a service account, and your approval to deploy | Deploy `backend/` (Cloud Run, or Functions with a Hosting rewrite `/api/** → api`), set `NODE_ENV=production`, set `VITE_API_URL`, rebuild |
| R-02 | **Policy pages are drafts** | High | They contain business terms only you can confirm | Review `frontend/src/data/policies.js` (return window 7 days, damage reports 48 hours, refunds 14 days) |
| R-03 | **Custom domain** `idealpackstore.com` still serves Shopify | High | DNS change and the Shopify switch-over are business decisions | Connect the domain in Firebase Hosting; set `VITE_SITE_URL` and rebuild (it updates canonical tags and the sitemap) |
| R-04 | **Product images load from the Shopify store's CDN** | High | Downloading 377 sets of images into the project needs your approval | Copy the images to Firebase Storage or Hosting before Shopify is closed |
| R-05 | Mobile Performance 76–78 on Home and Shop (target 90) | Medium | Needs pre-rendering (static HTML at build time): an architecture change | Pre-render the main routes at build (e.g. `vite-plugin-ssg` or a Puppeteer step), and/or self-host the fonts and slim down animation code |
| R-06 | No stock levels or out-of-stock handling | High | No stock data exists | Add stock to the catalogue and Firestore; decrement it in the order transaction |
| R-07 | No order confirmation emails, invoice or TRN, or order tracking | Medium | Needs an email provider and your TRN | Firebase "Trigger Email" or SendGrid; a PDF tax invoice with TRN |
| R-08 | Customer accounts not enabled ("coming soon") | Medium | Needs Firebase Auth web keys and enabling Auth | Set `VITE_FIREBASE_API_KEY` and `VITE_FIREBASE_APP_ID`, or hide the account links |
| R-09 | Floating WhatsApp button: white on WhatsApp green is 1.98:1 contrast | Low | You asked for the original WhatsApp green | If you agree, use navy text (7.9:1) and keep the green |
| R-10 | Unknown URLs return HTTP 200 (soft 404) | Low | Needs pre-rendering (same as R-05) | Not-found pages are now `noindex`, which avoids the SEO harm |
| R-11 | Firebase SDK advisories (`npm audit`) | Low | Fix requires breaking major updates | Update `firebase` and `firebase-admin` when new versions resolve them |
| R-12 | No online card payments | Info | Business decision | Telr, PayTabs, Network International or Stripe with server-side verification, if wanted |

---

## 5. Changed files

- **Frontend:**
  - `src/App.jsx`, `main.jsx`, `index.html`, `index.css`, `vite.config.js`, `package.json`
  - Most components and pages (`Seo` added to each page, accessibility and contrast fixes)
  - New: `lib/{useDialog,pricing,validation,text,seo}.js`, `components/ui/Seo.jsx`, `components/layout/ErrorBoundary.jsx`, `context/{cart,auth}.js`, `data/policies.js`, `pages/Policy.jsx`, `fonts.css`, `scripts/generate-seo-files.mjs`, `tests/logic.test.mjs`, `public/{robots.txt,sitemap.xml}`
- **Backend:** `server.js`, `package.json`, `.env.example`; new `lib/orders.js`, `lib/text.js`, `tests/orders.test.mjs`
- **Root:** `firebase.json`, `firestore.rules`; new `.gitignore`
- **Evidence:** `audit-evidence/after-fixes/` (browser re-test results, Lighthouse runs, screenshots, test scripts)

## 6. Next steps (need your approval)

1. **Review the diff and the policy text** (R-02).
2. **Commit and push to GitHub.** The commit should also untrack `backend/node_modules`, `.firebase/` and `__pycache__/` now that they are ignored.
3. **Deploy:**
   - Hosting: `firebase deploy --only hosting`.
   - Firestore rules: `firebase deploy --only firestore:rules`.
   - Then verify the headers, redirects and CSP on the live site (section 3.2).
4. **Decide on R-01:** the backend hosting (Blaze plan), R-03 and R-04.

---

## 7. Full audit pass, 18 December 2026

Local only: nothing in this pass is committed, pushed or deployed. Production data was read only, never written.

### 7.1 Problems found and fixed

| # | Severity | Problem | Fix | Files |
|---|---|---|---|---|
| A1 | **Critical** (development only) | Vite 8.3.0–8.3.6: the dev server allowed remote code execution when exposed to the network (GHSA-p4f5-76q4-ffq7). Not part of the built site. | Updated to Vite 8.4.4 (lockfile only). `npm audit`: 0 vulnerabilities in both packages. | `frontend/package-lock.json` |
| A2 | High | App Check exemptions never matched: the middleware is mounted at `/api`, so it saw `/health`, not `/api/health`. With `APPCHECK_MODE=enforce`, the health check (and any server-to-server call) would have been refused. The unit test passed only because it faked the path. | Exemptions are matched on the full URL (`originalUrl`, query removed). The test now uses what Express really passes, including a query that tries to fake the path. | `backend/lib/security.js`, `backend/tests/security.test.mjs` |
| A3 | Medium | Search: no tolerance for spelling mistakes ("aluminum contaner", "papr cup", "karft bowl" found nothing). | When nothing matches exactly, words of 4+ letters may have 1 typo (8+ letters: 2). Sizes and numbers must still match exactly. | `frontend/src/lib/catalog.js` |
| A4 | Medium | Search: "500ml" also matched "1500 ml", "8 oz" matched "18 oz". | A term that starts with a number matches whole numbers only. | `frontend/src/lib/catalog.js` |
| A5 | Medium | No way to unsubscribe from the newsletter. | `POST /api/newsletter/unsubscribe` (rate-limited; same answer whether or not the address signed up, so the list can't be probed), `/unsubscribe` page (noindex; `?email=` fills it in for future newsletter links), a link under the footer sign-up, and an "Unsubscribed" column and CSV field in Admin → Enquiries → Newsletter. | `backend/server.js`, `frontend/src/pages/Unsubscribe.jsx`, `frontend/src/App.jsx`, `frontend/src/components/layout/Footer.jsx`, `frontend/src/admin/pages/Enquiries.jsx` |
| A6 | Medium | No payment-gateway groundwork. | `backend/lib/payments.js` and `POST /api/payments/webhook`, **off** (404) unless `PAYMENT_PROVIDER` and `PAYMENT_WEBHOOK_SECRET` are set. HMAC-SHA256 signature over the raw body with a 5-minute timestamp window (no replays), each event id recorded in the same transaction as the order change (a resent webhook changes nothing), amount and currency must equal the order total, allowed payment transitions only. No card data ever reaches the site. | `backend/lib/payments.js`, `backend/server.js` |
| A7 | Medium | Admin: no bulk category change or bulk stock change. | Bulk "Move to…" (top-level categories; clears the old subcategory) and "Mark in stock / out of stock". Products with a stock count are skipped and the admin is told why: counted stock decides availability. Both are written to the audit log. | `frontend/src/admin/firebaseAdmin.js`, `frontend/src/admin/pages/Products.jsx` |
| A8 | Medium | First visit: the app's code started downloading only after the catalogue had been read from Firestore (up to 2.5 s later). | `modulepreload` hints for the app, Firebase and Firestore lite, so they download in parallel. They still run in the same order. | `frontend/vite.config.js` |
| A9 | Low | Sitemap built from the bundled catalogue, with today's date on every URL on every build. | Built from the live Firestore catalogue (active products, public read), with each product's real `updatedAt`; falls back to the bundled file without a connection (`SITEMAP_OFFLINE=1` forces that). | `frontend/scripts/generate-seo-files.mjs`, `frontend/public/sitemap.xml` |
| A10 | Low | robots.txt didn't exclude `/account`, `/order-confirmation`, `/compare`, `/unsubscribe`. | Added (the pages were already noindex). | same, `frontend/public/robots.txt` |
| A11 | Low | Product structured data had no shipping details (Merchant Center warning). | `OfferShippingDetails`: UAE, delivery fee from the store's delivery settings. No delivery times or return days were added: they aren't defined anywhere, and weren't invented. | `frontend/src/lib/seo.js` |

### 7.2 Found, not changed (needs the owner)

- **Product data: 12 URLs disagree with their titles**, the original store has the same mismatch, and nothing says which is right:
  - `7-oz-white-single-wall-paper-cups-50-pieces`: title "25 Pieces". The site shows 25 (from the title), and the price matches the other 25-pack.
  - `aluminium-round-pot-with-lid-25-cm-5-pieces`: title "25 pieces".
  - `bio-degradable-12-oz-bowl-10-pieces`: title "25 Pieces".
  - `kraft-paper-salad-bowl-37-oz-10-pcs`: title "1000 ml – 5 PCS".
  - `kraft-paper-salad-bowl-26-oz-10-pcs`: title "1300 ML 5 PCS" (26 oz ≈ 770 ml).
  - `kraft-paper-salad-bowl-32-oz-10pcs`: title "750 ML 5 PCS" (32 oz ≈ 950 ml).
  - `pet-clear-juice-cup-12-oz-100-pieces-1`: title "10 OZ 50 Pieces".
  - `pet-clear-juice-cup-14-oz-100-pieces`: title "50 Pieces".
  - The three printed paper ice cream cups (4, 6 and 8 oz): URL "10", title "50".
  
  The owner should confirm the real pack and size for each one. Changing a URL is a production write. It also needs a redirect, from `/product/<old>` to `/product/<new>`, for example through a `redirects` list in `firebase.json`.
- **"IDEAL PACK16 oz Kraft Paper Noodle Bowl…"**: this title is missing a space.
- **First-visit speed.** The first page waits for the whole live catalogue (up to 2.5 s) before it renders. Returning visitors use a saved copy. Two options would fix it:
  - Show the bundled or saved catalogue at once and refresh it in the background. Prices are still checked by the server, which asks the customer to reload if they changed.
  - Prerender the HTML at build time.
  
  Both are product decisions.

### 7.3 Test results (all on the emulators or locally)

| Suite | Result |
|---|---|
| Backend unit and API | **130 / 130** (new: unsubscribe, payment webhook ×4, App Check path) |
| Frontend unit | **26 / 26** |
| Backend emulator | **18 / 18** (1 skipped, as before) |
| Frontend emulator (rules, admin) | **21 / 21** (new: bulk category and stock) |
| Browser: authentication (headless Edge) | **41 / 41** |
| Browser: cart isolation, two customers | **30 / 30**, incl. 5 rapid account switches on a slow network, 216 frames, 0 showing the wrong cart |
| Browser: checkout and orders | **41 / 41**, incl. price change and sold out after the page loaded, bank transfer off, minimum order, 3 quick submits = 1 order |
| Browser: account dashboard | **21 / 21** (earlier today) |
| SEO crawl, 23 pages | One H1 each, no duplicate titles or descriptions among indexable pages, correct canonicals, private pages noindex, JSON-LD on every public page, no page errors |
| Overflow at 320, 375, 390, 768, 1024, 1440, 1920 px | No horizontal overflow on Home, Shop, Product, Cart, Login, Contact, Wholesale |
| Lint / build / `npm audit` | Clean / OK / 0 vulnerabilities |

Test-harness fixes (not site bugs):
- **Vite 8.4 dev-server lock.** Vite 8.4 allows only one dev server per project, so the test servers now start with `--bypass-lock`.
- **Cart-ready text.** "Ready for checkout" went away with the page headers; the tests now wait for "Proceed to checkout".
- **Price-change and sold-out scenarios.** These now run for one customer in one tab, because Firebase allows one signed-in user per site per browser.

### 7.4 Lighthouse 12.6.1, 18 December (mobile unless noted)

| Page | Live: Perf / A11y / BP / SEO | New build: Perf / A11y / BP / SEO | LCP live → new |
|---|---|---|---|
| Home | 39 / 97 / 100 / 100 | 41 / 97 / 100 / 100 | 4.9 → 4.5 s |
| Shop | 42 / 95 / 100 / 100 | 41 / 95 / 100 / 100 | 5.7 → 8.1 s (single run, outlier) |
| Product | 44 / 97 / 100 / 100 | 47 / 97 / 100 / 100 | 5.4 → 4.7 s |
| Home, desktop | 60 / 97 / 100 / 100 | 70 / 97 / 100 / 100 | 2.0 → 1.9 s |

**These scores are not comparable with section 1.**
- Lighthouse's CPU benchmark was about 1,050 today, against 2,000–2,300 in November: the machine was running at half speed with under 1 GB of free memory.
- The live and new-build runs were made under the same conditions, so they can be compared with each other (except live Product, whose benchmark was 2,258).
- Each figure is a single run. They should be repeated as medians of 3 on an idle machine before drawing conclusions.
- The 90+ target is not met on mobile, for the reason in 7.2: client rendering plus the catalogue wait.

### 7.5 Not tested, and why

- **Playwright.** It isn't installed, and installing it means downloading several hundred MB of browsers, which needs your approval. The same flows were scripted with headless Edge over the DevTools protocol.
- **Firefox and Safari.** They aren't installed, and Safari isn't available on Windows. Edge and Chrome were used.
- **Google sign-in, real emails, live checkout and the live order server.** These need the order server deployed, which needs Blaze (see `LAUNCH_CHECKLIST.md`).
- **Payment gateway end to end.** It can't be tested without a chosen provider and its test credentials. The webhook is tested with a test secret.

## 8. Catalogue, images, speed and accessibility pass, 18 December 2026 (afternoon)

Nothing in this pass writes to the production database, moves an image or deploys. Everything that needs a production write is a dry-run plan waiting for approval.

### 8.1 Product catalogue (377 live products, read-only export)

- **Aluminium pot in Plastic Products.** The product is `alumimium-pot-container-with-large-with-hood-5-pcs-set-25-cm`; its title is misspelt "Alumimium", which is why it was missed before. Planned: move it to Aluminium Containers and correct the title.
- **Names.** 16 titles get spelling, spacing or capital-letter fixes only. Examples: "IDEAL PACK16 oz" → "IDEAL PACK 16 oz", "Lid8389-50 PCS" → "Lid 8389 – 50 PCS", "dester" → "Duster", "glass Jar" → "Glass Jar".
- **No URL changes.** No product URL changes, so no redirects are needed.
- **The plan.** These 17 changes are in [reports/product-data/catalogue-fixes-plan.json](reports/product-data/catalogue-fixes-plan.json), in the format `migrate-products.mjs` applies (`--plan … --groups category,names`, after a backup). Its dry run passes.
- **Descriptions.** Every live product has an empty description, so the site shows "<title>, from Ideal Pack. Delivered across the UAE."
  - The original store's descriptions are plain text, 80–3,100 characters, with no prices. Restoring them is the `description` group of [reports/product-data/migration-plan.json](reports/product-data/migration-plan.json): 367 products. The other 10 have no original text, and none is invented.
  - The audit report was refreshed today. The live data had not changed since the previous run.
- **For the owner to decide** (not in any plan):
  - **Duplicates (4 pairs, all also duplicated in the original store):**
    - `kraft-paper-noodle-bowl-with-lid(-1)`: identical, with the same image and price.
    - `disposable-aluminium-foil-food-container-with-lid8389-50-pcs(-1)` and `premium-silicone-long-cleaning-brush…(-1)`: same name and price, different photos.
    - `single-wall-paper-cup-with-lid-8oz-pack-of-10pcs-multicolor(-1)`: same name, different prices (AED 7 and 12), probably different products.
    
    Archiving one of a pair should add a 301 redirect, from `/product/<archived>` to the kept one, in `firebase.json` `redirects`.
  - **The 7 oz cup and the other 11 URL/title count mismatches (section 7.2).** The original store gives no more evidence: the description has no count, and the price of AED 16 matches the other 25-pack. The site shows 25.
    - Recommendation: keep the URL, which is only an address, and confirm the count with the owner.
    - Changing it means a handle change plus a 301 redirect.
  - **Pack contradictions with the original description:** 1.6 oz sauce cups (title 252, description 1,200), 6.5 oz bowls (1,000 vs 500), 2 oz sauce cups (2,000 vs 1,000).
  - **"Glass Jar with Aluminium Lid (250 ML)"** has the URL `plastic-jar-…`, so glass or plastic needs confirming. **"Premium 200ml … Bottle"** offers 330 ml to 1.5 l options.
  - **Plastic Products is a catch-all.** About 25 steel, porcelain, glass, wood and textile items sit in it: whisks, kettles, ramekins, thermos flasks, a raincoat, a wardrobe and others. Iftar and gift boxes (material unknown) are there too. A "Kitchen & Serving" category would fit most of them. Baby wipes would fit Tissue Products, and the bagasse containers would fit Eco-Friendly.
  - **SKUs.** They were made by cutting the title to 11 characters, so 261 products share an SKU with another product. "IP-ALUMINIU" alone is on 20 products. They need a real numbering scheme from the owner; none was invented.

### 8.2 Product images

- **Every image loads.** All 735 image references (727 unique URLs, 377 products, none without an image) were checked with HEAD requests. Every one returns 200, and no image was downloaded.
- **All on the old store.** All of them are on `idealpackstore.com/cdn/shop/…`, the original Shopify store: 136 MB at full size, median 156 KB.
- **Formats and sizes are already handled.** The site already asks Shopify's CDN for resized copies: 240–640 px with `srcset` on cards, 72–100 px in menus. The CDN serves WebP or AVIF to browsers that accept them, and cards lazy-load below the first screen.
- **The real risk.** If the Shopify store or its domain goes, every product image breaks.
- **Migration manifest.** It maps each product and image to its current URL and a proposed self-hosted path, `/img/products/<handle>/<n>-<width>.webp` at 240/360/480/640/1200 px: [reports/product-data/image-migration-manifest.json](reports/product-data/image-migration-manifest.json).
- **Blocker: Firebase Storage needs Blaze.** The free-plan alternative is Firebase Hosting:
  - 10 GB of storage is enough.
  - The free transfer is **360 MB a day**: with about 30 KB per card image, roughly 500–700 product-listing page views a day. That is too tight for launch traffic.
  - The real options:
    - Storage on Blaze, which is within the free allowance at current traffic.
    - An external image host with free bandwidth.
    - Keep Shopify until one of these is chosen.
  - Downloading the 727 originals and converting them needs your go-ahead.

### 8.3 Speed (changes in the working copy, not deployed)

- **Home hero image.** It is preloaded in the HTML, for phone, laptop and desktop sizes, on the home page only (`app.html` serves the other routes without it). Before, it waited for JavaScript.
- **Brand font.** It no longer blocks the first paint: it is preloaded, and applied once the page starts.
- **Firebase's sign-in frame (about 96 KB)** is no longer loaded on every page. It loads only when Google sign-in is used.
- **The sign-in library (136 KB).** It now loads at startup only for someone signed in last time, or on account, cart and checkout pages. Guests get it when the browser is idle, or at their first tap or key press.
- **Bundled catalogue (32 KB gzipped).** It is now a separate download, used only when the live catalogue can't be read. Tested: with Firestore blocked, product pages still render from it.
- **Home page sections.** Sections below the first screen render when they come near the screen. This takes the home page from 4,150 to about 940 DOM elements.
- **Caching.** Images are cached for 30 days. `index.html` and `app.html` are always revalidated.
- **Lighthouse, home page, mobile, idle machine (benchmark about 2,000–2,300):**
  - Live: 51–56 performance, LCP 4.4–5.0 s, TBT 735 ms.
  - New build: 74 performance, LCP 4.0–4.2 s, TBT about 210 ms.
  - Desktop: 82 → 87, LCP 2.0 → 1.9 s.
  - Later runs on a loaded machine (benchmark 500–900) are not comparable, but still put the new build ahead.
- **Not reached: mobile LCP under 2.5 s.** The first visit still waits for the live catalogue (up to 2.5 s) before rendering. The remaining fix is the product decision in 7.2: render from the bundled or saved catalogue at once, or prerender.

### 8.4 Accessibility

- **Contrast.** Light grey text (`text-ink/40`–`/60`) is raised to `/65`, which is 4.8–5.1:1 on every background used. Lighthouse accessibility for the new build is **100**; live is 97.
- **Product cards.**
  - The image link no longer duplicates the name link: it is skipped by Tab and hidden from screen readers.
  - Wishlist, compare and add-to-cart buttons now include the product name, for example "Add to wishlist: <product>".
- **"View all" links** say which shelf they open, for example "View all New Arrivals".
- **Catalogue search box.** Its focus ring now matches the header search.
- **Keyboard check (headless Edge, home page).**
  - Every one of the first 60 Tab stops shows a visible focus outline. There is a skip link first, and no link or button lacks a name.
  - The cart opens with Enter and moves focus inside. Escape closes it and returns focus to the cart button.

### 8.5 Tests after these changes

| Suite | Result |
|---|---|
| Backend unit and API | 130 / 130 |
| Frontend unit / lint / build | 26 / 26 / clean / OK |
| Browser: cart | 30 / 30. One run stalled when the machine had about 350 MB free memory; the re-run passed. |
| Browser: checkout | 41 / 41 |
| Browser: authentication | 41 / 41 |
| Browser: account | 21 / 21 |

Not verifiable locally:
- **Google sign-in with the new loading.** The code passes Firebase's popup resolver at the moment of sign-in. Check it once on the live site after deploy.
- **The `app.html` routing.** Hosting rewrites; check it after deploy that deep links such as `/product/<handle>` open.

## 9. Product images moved off Shopify, 18 December 2026

- **Where the images live now.** All 727 catalogue images are on Firebase Hosting with the site, under `/img/<file name>-<width>.webp`. Each image has six widths (160, 320, 480, 640, 960 and 1,600 px): 4,362 files, 89 MB.
  - They were made by `backend/scripts/download-images.mjs`. Every file is checked to be a real WebP image with the original's aspect ratio.
  - They are versioned in git (`frontend/public/img`), so every build and deploy includes them.
  - The originals (38 MB) are kept locally in `image-migration/masters/`, which is not in git.
- **The website maps every photo link to its hosted copy by file name.** This covers product cards, galleries, category images, the admin dashboard, search and product structured data (full URLs). It works for:
  - the links stored in the live database, which still use the old store's form;
  - the new form, `https://idealpack-store.web.app/img/<name>-1600.webp`.
  
  No Shopify server is contacted.
- **Shopify removed from the site:**
  - The Shopify preconnect hint is gone.
  - `cdn.shopify.com` and `idealpackstore.com` are removed from the security policy's `img-src`.
  - The admin no longer accepts Shopify image links.
  - The bundled fallback catalogue (`data/products.json` and `data/categories.json`, both copies) uses the new links: 1,124 links, the only lines changed.
- **If an image fails to load**, it shows the product placeholder.
- **Database links (not changed).** The live product records still hold the old links. The site doesn't use those links to fetch anything, but rewriting them makes the data independent too.
  - [reports/product-data/image-links-plan.json](reports/product-data/image-links-plan.json) has the change for all 377 products. Prices, stock, IDs and every other field stay the same. The dry run passes.
  - It also lists the 12 category images. `migrate-products.mjs` updates products only, so those 12 are changed in the admin dashboard or by a short follow-up script.
  - Applying the plan needs a backup first, and both need admin credentials (a service account key) that this machine doesn't have. With a key: `backup.js export <folder>`, then `ALLOW_PRODUCTION_MIGRATION=yes node scripts/migrate-products.mjs --plan ../reports/product-data/image-links-plan.json --groups images --apply --project idealpack-store --backup <folder>`.
- **Checks:**
  - With the live catalogue, and with Firestore blocked so the bundled catalogue is used, the browser loaded the home, shop, product, category and categories pages.
  - Every product image came from `/img/`. There were 0 requests to Shopify or the old store, 0 failed image requests and 0 page errors.
  - All 377 live products and 735 image references have hosted copies.
- **Free-plan limit.** Firebase Hosting on Spark includes 360 MB of transfer a day. Product images are now part of that, at about 10–60 KB per image shown. Watch Hosting usage in the Firebase console after launch. If traffic outgrows it, the same files can move to Storage or another host by changing one path in `lib/catalog.js`.
