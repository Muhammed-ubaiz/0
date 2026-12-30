# Ideal Pack UAE: Full Website Audit

**Date:** 29 December 2026
**Live site:** https://idealpack-store.web.app (Firebase Hosting, project `idealpack-store`, Spark plan)
**Code:** branch `redesign-retail-wholesale`. The live site is commit `818abdd`. The local copy also holds uncommitted work that isn't live: separate customer and wholesale accounts, the `/wholesale/signup` page, and the Prisma setup.

**Method: read-only.**
- No source code, Firebase settings or production data was changed. Nothing was deployed, committed or pushed. No order, payment, email or WhatsApp message was sent.
- The only Firestore access was reading the public catalogue once (377 product documents), the same data any visitor's browser loads.
- Browser checks used headless Microsoft Edge against the live site, with Firestore requests blocked to protect the free daily quota. The pages therefore ran on the catalogue bundled with the site, which matches the live one exactly: 377 products and 12 categories.
- Nothing was signed in on the live site. Admin, account and wholesale-approval flows were judged from the code and from the Firebase emulator test suites.

The previous audit report (9–15 December) is in Git history (`git show HEAD:AUDIT_REPORT.md`).

---

## 1. Scores

### Method

Each area starts at 100. Points are taken off for each verified issue: Critical −25, High −10 to −15, Medium −5, Low −1 to −2. Points are added back where an area is clearly strong. The overall score weights the areas by how much they affect selling safely online:

| Area | Weight | Score | Main reasons |
|---|---|---|---|
| E-commerce functionality | 25% | **45** | Browsing, cart and wishlist work. Checkout, order history, coupons and order tracking need the order server, which isn't deployed (the live `/api/*` returns 404). No online card payment. Stock isn't tracked. |
| Security | 25% | **60** | Strong Firestore and Storage rules, security headers, HSTS and CSP. But wholesale prices are public, App Check is off, and the server-side checks (rate limits, price checks) aren't live. |
| SEO | 15% | **58** | Good per-page titles, canonical links, JSON-LD and sitemap. But the pages are rendered only in the browser, unknown URLs return 200, the real domain still runs the old Shopify store, and all 377 product descriptions are empty. |
| Design | 15% | **85** | Consistent, modern and navy-led. Cards, buttons and spacing are consistent. Minor: red is barely used, some tap targets are small, and the description tabs are empty. |
| Mobile responsiveness | 10% | **85** | No sideways scrolling at 390 px or 820 px. There's a bottom navigation bar and the hero works on phones. Minor: small tap targets. |
| Performance | 10% | **72** | Lab measurement, not Lighthouse: FCP 2.4–2.7 s, LCP 2.6–4.7 s on simulated slow 4G with a 4× slower CPU. Layout shift is about 0. |
| **Overall** | | **63 / 100** | |

**Lighthouse:** Lighthouse isn't installed on this computer. Running it would mean downloading it, which needs your permission, so **no Lighthouse or PageSpeed scores are given**. The performance figures above come from Edge's own timing APIs, under the throttling stated.

---

## 2. What works (verified)

| Feature | Evidence |
|---|---|
| Hosting, SSL, HSTS | Every page is served over HTTPS with `Strict-Transport-Security` (preload), `X-Frame-Options: DENY`, `nosniff`, a Referrer-Policy and a CSP |
| Home page | Hero slider, category icons, product rails and promo tiles at 1366 / 820 / 390 px; no broken images; one H1 |
| Shop, categories, collections | `/shop` (343 retail products), `/categories`, `/category/*`, `/offers`, `/new-arrivals` render and are paginated |
| Search | `/shop?q=cup` returns results and is set to `noindex` (correct for search pages) |
| Product pages | Gallery, price including 5% VAT, pack size, SKU, wishlist, compare, share, related and recently viewed products; JSON-LD Product and BreadcrumbList |
| Wholesale landing page | `/wholesale` lists 34 wholesale products with a lock icon and a "Request wholesale account" path |
| Wholesale purchase lock | Signed-out visitors can't add wholesale packs to the cart (lock card on the product page, lock buttons on cards) |
| Cart, wishlist, compare | Pages, empty states and the cart drawer work. The cart is stored per user (cart owner set from the signed-in user in `CartContext.jsx`), and the emulator tests confirm users can't read each other's carts |
| Login, registration, account | Pages load. `/account` and `/checkout` send signed-out visitors to `/login`; `/wholesale/dashboard` sends them to `/wholesale/login` |
| Admin login | `/admin` goes to `/admin/login`, set to `noindex, nofollow`. The dashboard has 16 sections (products, orders, coupons, customers, wholesale applications, inventory, banners, reports, settings…) |
| Contact, about, FAQ, policies | All render. The FAQ has FAQPage structured data; About has Organization |
| Forms when the server is down | Contact and checkout offer "Send on WhatsApp" with the details filled in. The newsletter form tells the visitor to email instead. The coupon form says it couldn't check the code |
| Old Shopify URLs | `/products/*`, `/collections/*`, `/pages/about-us` and `/pages/contact` get permanent (301) redirects |
| Images | All 1,112 product image links map to files hosted with the site (`/img/*.webp`, 6 sizes, lazy-loaded); 0 missing, 0 broken on the pages checked |
| Firestore rules | Orders, inquiries, coupons and customer profiles are blocked to the public. Customers read only their own profile and cart. Nobody can create orders directly in the database |
| Storage rules | Read-only to the public. Only staff with the right role can upload, and only JPG, PNG or WebP under 5 MB |
| Automated checks | Frontend lint is clean. Frontend unit tests: 28/28. Backend tests: 133/133 (one test failed once and passed on two re-runs, so it's flaky). Frontend dependencies: 0 known vulnerabilities |
| Pricing logic (code and emulators) | The order server recomputes every price, the VAT and the delivery fee from the database and refuses a changed total (`backend/server.js` around line 185). Stock goes down on order and back on cancellation |

---

## 3. What is broken or not live

| # | Severity | Feature | Evidence | Fix |
|---|---|---|---|---|
| B1 | **Critical** | Checkout / order creation | `GET https://idealpack-store.web.app/api/health` returns **404**. The `/api/**` rewrite in `firebase.json` points to Cloud Function `api`, which isn't deployed (it needs Blaze). Checkout can only offer "Send order on WhatsApp" | Deploy the order server: Cloud Functions on Blaze, or another host (see the PostgreSQL plan). Then do a full test order with cash on delivery |
| B2 | **Critical** | Online payment | `backend/lib/payments.js`: "Nothing here is switched on". Only cash on delivery and bank transfer exist, and both need the server | Choose a UAE gateway (Network International, Telr, PayTabs or Stripe), connect it to the webhook, and test in test mode |
| B3 | High | Order history and Track Order | `useOrders` / `AuthContext` call `/api/account/orders` (404 live) | Fixed by B1 |
| B4 | High | Coupons at checkout | `CouponField.jsx` calls `/api/coupons/validate` (404 live) | Fixed by B1 |
| B5 | High | Contact form, bulk enquiry, newsletter, unsubscribe | All post to `/api/inquiries` or `/api/newsletter/unsubscribe` (404 live). Visitors get the WhatsApp or email fallback; nothing is saved | Fixed by B1, plus an email provider |
| B6 | High | Order emails and invoices | They're sent by the server (`/api/admin/*` follow-ups); not live | Fixed by B1, plus an email provider key in Secret Manager |
| B7 | Medium | Admin image uploads | `ImageManager.jsx`: uploads are off (`VITE_STORAGE_ENABLED`). New Firebase Storage buckets need Blaze. Admins must paste image links | Turn on Storage when the plan allows, or host images with the new backend |
| B8 | Medium | `/wholesale/signup` | Returns "Page not found" live. The page exists only in local, uncommitted code; live still uses `/wholesale/register` | Deploy the account-separation work, with Firestore rules and hosting deployed together |

---

## 4. Critical production launch blockers

1. **The order server isn't deployed (B1).** No order can be placed, saved, emailed or invoiced online.
2. **There's no online payment (B2).** Cash on delivery and bank transfer only, and both depend on B1.
3. **Wholesale prices are public (S1 below).** This goes against the rule that wholesale prices must not be shown to unapproved customers.
4. **The domain isn't connected.** `idealpackstore.com` still serves the **Shopify** store (`powered-by: Shopify`, IP 23.227.38.65). The new site exists only on `web.app`, and both sites carry the same products, so Google sees duplicate content.
5. **There's no tested production backup.** The read-only backup script is ready. The service-account key hasn't been created yet, and `D:\idealpack-backups` is empty.

The site is **not production-ready** for online ordering until 1–5 are resolved. It works today as a catalogue with ordering by WhatsApp.

---

## 5. All issues by severity

### Security

| # | Severity | Affected | Evidence | Fix |
|---|---|---|---|---|
| S1 | **High** | Wholesale prices | (a) Signed-out visitors see the wholesale price (for example **AED 123.48 / pack**) on `/product/2-compartment-black-microwavable-containers-wholesale` and on wholesale cards. (b) The same price is in the page's JSON-LD (`"price":"123.48"`) and meta description, so search engines index it. (c) `firestore.rules` line 96 lets anyone read every active product, and a public REST query returned prices for all 34 wholesale products | Hide prices for visitors who aren't approved wholesale accounts (`WholesaleProductView.jsx`, wholesale cards, `ProductDetails.jsx` Seo). Leave `offers` out of `productLd` for wholesale (`src/lib/seo.js`). Move wholesale prices to a separate collection readable only by approved accounts, or serve them from the backend |
| S2 | Medium | App Check | No reCAPTCHA / App Check site key is configured (`firebase.js` only loads App Check when a key is set). The CSP doesn't allow `www.google.com/recaptcha` either | Turn it on together with the backend; add the reCAPTCHA domains to the CSP |
| S3 | Medium | Server protections | Rate limits, price checks and the X-Forwarded-For fix (`backend/lib/security.js`) exist only in code and in the emulator tests | Confirm them live after B1 (`IP_DIAGNOSTICS=1` once) |
| S4 | Medium | Rules deployment | The local `firestore.rules` (account types) differs from the deployed rules. Deploying hosting without the rules, or the other way round, breaks sign-up | Always run `firebase deploy --only firestore:rules,hosting` together |
| S5 | Medium | Admin accounts | The code can't show whether staff accounts use two-step sign-in (MFA). Firebase Auth's MFA needs Identity Platform | Use strong unique passwords for staff and keep the `admins` list short; check it in the console |
| S6 | Low | Backend dev dependency | `npm audit`: 4 high advisories in `effect` and `mysql2`, pulled in by the **Prisma CLI** (dev only, not used by the running server; mysql2 is unused with PostgreSQL). The fix is Prisma 8 | Upgrade once `@prisma/client` 8 is released |
| S7 | Low | Flaky test | 1 of 133 backend tests failed once, then passed twice | Find the timing-dependent test and stabilise it |

Secrets: there are no credential files in Git. `.env`, `*-service-account*.json`, `*.key` and `serviceAccountKey.json` are ignored. The Firebase web config in the bundle is public by design.

### E-commerce and data

| # | Severity | Affected | Evidence | Fix |
|---|---|---|---|---|
| E1 | High | Product descriptions | **All 377** live products have an empty `description`. The Description tab shows a generic line ("…from Ideal Pack. Delivered across the UAE.") | Write real descriptions (material, size, use, pack count) from supplier data. Don't make up specifications |
| E2 | High | SKUs | **54 SKU values are shared by 261 products.** SKUs look cut off at 11 characters (for example `IP-2-COMPAR` appears on 4 products) | Give every product a unique SKU in the admin before tracking stock or invoicing |
| E3 | Medium | Stock | Stock is `null` (not tracked) on every product. The home page says "343 products in stock" | Enter real stock, or reword the claim to "343 products" |
| E4 | Medium | Wholesale product data | Wholesale MOQ shows "1 pack". Carton quantity, units per carton and price tiers are empty on all 34 | Fill in real carton and MOQ data in the admin |
| E5 | Low | Duplicate titles | 4 titles appear twice among retail products (for example "Kraft Paper Noodle Bowl With Lid") | Merge them, or make the titles more specific |
| E6 | Low | Settings | The `settings/site` document doesn't exist, so delivery fee, VAT and minimum order come from the code's defaults | Save the settings once from Admin → Settings |

### SEO

| # | Severity | Affected | Evidence | Fix |
|---|---|---|---|---|
| SEO1 | High | Domain and duplicate content | The sitemap, canonical links and `og:url` all use `idealpack-store.web.app`, while the real domain still serves Shopify | Connect `idealpackstore.com` to Firebase Hosting at launch, switch `SITE_URL` and the sitemap, and keep Shopify-style URLs redirected (already set up) |
| SEO2 | Medium | Rendering | The HTML for every route has the same home-page title and description. Per-page tags, canonical links and JSON-LD are added by JavaScript (`components/ui/Seo.jsx`). Google renders JavaScript; WhatsApp, Facebook and LinkedIn previews don't | Pre-render the main routes at build time (static HTML per product and category) |
| SEO3 | Medium | Soft 404 | Unknown URLs (`/does-not-exist`, `/product/x`) return HTTP **200** with a "Page not found" page marked noindex | Pre-rendering, or a hosting 404 for unknown product handles |
| SEO4 | Medium | Thin content | Empty descriptions (E1) make product meta descriptions near-duplicates | Fixed by E1 |
| SEO5 | Low | Social images | The default `og:image` is the logo; product pages set the product photo only after JavaScript runs | Fixed by SEO2 |
| SEO6 | Low | Wholesale pages in sitemap | 34 wholesale product URLs are listed and their JSON-LD carries wholesale prices | Fixed by S1; consider leaving wholesale out of the sitemap |

What's already good: unique titles per route, canonical links, noindex on cart, account, search and 404 pages, a `robots.txt` that blocks private pages, a sitemap with 403 URLs, Organization, FAQPage, Product, BreadcrumbList and ItemList structured data, `lang="en"`, `og:locale en_AE`, alt text on every image, and no fake reviews or ratings.

### Design, mobile and accessibility

| # | Severity | Affected | Evidence | Fix |
|---|---|---|---|---|
| D1 | Low | Brand colours | Navy and blue lead everywhere. Red appears only in the logo | Optional: use red for sale badges or key calls to action |
| D2 | Low | Tap targets | 24–29 links or buttons per page are smaller than 24 px (footer links, icon buttons) | Give icon buttons at least 40 px and pad footer links on mobile |
| D3 | Low | Product page | The Description, Specifications and Packaging tabs show little content (because of E1/E4) | Fixed by data |
| D4 | Low | Hero copy | Desktop ("Packaging That Elevates Your Business") and mobile ("Your Business. Our Packaging.") use different headlines | Optional: use one message on both |

Checked and fine: no horizontal overflow at 390 / 820 / 1366 px on 27 pages; exactly one H1 per page; 0 images without alt text; card images below the fold are lazy-loaded; the hero has preloaded responsive images; there's a bottom navigation bar on phones; every unnamed link found is a duplicate card image link hidden from assistive technology.

### Performance (lab, not Lighthouse)

Mobile at 390×844, 2× pixel density, simulated slow 4G (150 ms latency, 1.6 Mbps), 4× slower CPU, empty cache:

| Page | TTFB | FCP | LCP | CLS | Requests | Transferred | JS |
|---|---|---|---|---|---|---|---|
| Home | 184 ms | 2.65 s | 2.68 s | 0.000 | 29 | 465 KB | 274 KB |
| Shop | 155 ms | 2.62 s | **4.70 s** | 0.001 | 46 | 592 KB | 274 KB |
| Product | 157 ms | 2.37 s | 2.61 s | 0.006 | 26 | 378 KB | 274 KB |

| # | Severity | Issue | Fix |
|---|---|---|---|
| P1 | Medium | Shop LCP 4.7 s (Google's "good" threshold is 2.5 s) | Load the first row of product images eagerly with `fetchpriority="high"`; serve smaller sizes on phones |
| P2 | Low | First paint waits for about 274 KB of JavaScript | Pre-rendering (SEO2) also fixes this; split SweetAlert2 (78 KB) so it loads only when needed |
| P3 | Low | Each new visitor reads the whole catalogue from Firestore (about 700 reads) | Fine at current traffic. At around 70 new visitors a day it reaches Spark's 50,000 daily reads, and the site then falls back to the bundled catalogue |

### Production readiness

| Item | Status |
|---|---|
| Firebase Hosting and SSL | ✅ Live on `web.app` |
| Custom domain | ❌ `idealpackstore.com` still on Shopify |
| Backend API / order server | ❌ Not deployed (404) |
| Email and invoices | ❌ Need the server. The domain's SPF allows Google only; DMARC is `p=none` with Brevo reporting; DKIM wasn't checked |
| Payment gateway | ❌ Not connected (code is prepared) |
| Shipping | ⚠️ Defaults in code (free over AED 200, otherwise a fee); no settings document saved |
| VAT and AED | ✅ Prices show "Includes 5% VAT" and AED everywhere; the server uses the same VAT rule. A TRN on invoices still needs real company details |
| Error monitoring | ❌ None (no Sentry or similar) |
| Backups | ⚠️ Script ready; key and first export pending |

---

## 6. Files to change

| Issue | Files |
|---|---|
| S1 wholesale price exposure | `frontend/src/components/product/WholesaleProductView.jsx`, `frontend/src/pages/ProductDetails.jsx` (Seo description), `frontend/src/lib/seo.js` (`productLd` / `offerLd`), wholesale card price in `frontend/src/components/product/ProductCard.jsx`, `firestore.rules` (products read rule), plus a new private collection or API for wholesale prices |
| B1–B6 server | `backend/index.js`, `backend/server.js`, `firebase.json` (`/api/**` rewrite), `frontend/.env` (`VITE_API_URL`) |
| B2 payments | `backend/lib/payments.js`, `frontend/src/pages/Checkout.jsx` |
| B7 uploads | `frontend/src/admin/ImageManager.jsx`, `storage.rules` |
| SEO1 domain | `frontend/src/data/site.js` (`SITE_URL`), `frontend/public/sitemap.xml`, `frontend/public/robots.txt`, Hosting custom domain |
| SEO2/SEO3 pre-rendering | `frontend/vite.config.js`, `firebase.json` |
| S2 App Check | `frontend/src/firebase.js`, CSP in `firebase.json` |
| E1–E6 data | Admin → Products / Settings (data only, no code) |
| E3 stock claim | `frontend/src/components/home/HeroSlider.jsx`, `HeroOfferCards.jsx` |
| P1 shop LCP | `frontend/src/components/product/ProductThumb.jsx`, `ProductCard.jsx` |

---

## 7. Recommended improvements

- Add error monitoring (Sentry's free tier, or Google Cloud Error Reporting once the backend is live).
- Turn on Firebase App Check with reCAPTCHA v3 at the same time as the backend.
- Save store settings (delivery, VAT, minimum order, business hours) in the admin, so the defaults aren't silent.
- Add a "price on request" state for wholesale products until the business is approved.
- Pre-render the shop, category and product pages for SEO and faster first paint.
- Add real product specifications and descriptions, which helps conversion and SEO.

---

## 8. Roadmap

| Phase | Work | Needs |
|---|---|---|
| **1. Safety (now, no cost)** | Run the read-only backup. Fix S1 (hide wholesale prices from public pages and JSON-LD). Fix the "in stock" wording (E3). Save Admin → Settings | Your approval per change; the service-account key |
| **2. Data (no cost)** | Unique SKUs (E2), real descriptions (E1), wholesale MOQ and carton data (E4), merge duplicate titles (E5) | Real product information from you |
| **3. Backend** | Choose the backend host: Firebase Blaze, or the PostgreSQL plan on another host. Deploy the order server, turn on App Check, confirm rate limits, connect the email provider (DKIM, SPF including the provider, DMARC) | A decision on paid hosting |
| **4. Payments** | Connect a UAE gateway in test mode, then live; full test orders (COD, bank transfer, card) | Gateway account and keys (entered by you) |
| **5. Launch** | Deploy rules and hosting together, connect `idealpackstore.com` to Firebase Hosting, update `SITE_URL` and the sitemap, submit to Google Search Console, retire Shopify | Your approval; DNS access |
| **6. Polish** | Pre-rendering (SEO2/SEO3), shop LCP (P1), tap targets (D2), monitoring | — |

---

*Evidence (screenshots at 3 widths and raw results) is in the session's scratch folder, not in the project. No customer data, passwords or keys appear in this report.*
