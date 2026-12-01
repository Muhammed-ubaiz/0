# Ideal Pack Store: E-commerce Production-Readiness Audit

| | |
|---|---|
| **Site audited** | https://idealpack-store.web.app (Firebase Hosting, build `index-A5oflVyk.js`) |
| **Code audited** | `main` at commit `6c80ec6`: `frontend/` (React 19, Vite 8, Tailwind 4), `backend/` (Express), `firestore.rules`, `firebase.json` |
| **Date** | 25 November 2026 |
| **Method** | Live browser automation (headless Chrome over the DevTools Protocol), Lighthouse 12.6.1, HTTP probes, read-only Firestore REST probes, source review, build, lint and `npm audit` |
| **Changes made to the application** | None. This report and the `audit-evidence/` folder are the only files added. |

**Verdict: NOT READY for production launch.** Nobody can place an order or send an enquiry on the live site today (F-48, F-55). The order API also trusts prices sent from the browser (SEC-09). Fix the 6 Critical findings (3 root causes) and 17 High findings in the [action plan](#9-prioritised-action-plan) before launch.

---

## Contents

1. [Executive summary](#1-executive-summary)
2. [Scores and methodology](#2-scores-and-methodology)
3. [How testing was done safely](#3-how-testing-was-done-safely)
4. [Test results](#4-test-results)
   - 4.1 Functionality · 4.2 UI/UX · 4.3 Mobile responsiveness · 4.4 Accessibility · 4.5 SEO · 4.6 Performance · 4.7 Security and backend · 4.8 UAE business logic · 4.9 Technical code audit
5. [Issue details: steps to reproduce and fixes](#5-issue-details)
6. [Lighthouse results](#6-lighthouse-results)
7. [What works well](#7-what-works-well)
8. [Not tested, and why](#8-not-tested-and-why)
9. [Prioritised action plan](#9-prioritised-action-plan)
10. [Evidence index](#10-evidence-index)

---

## 1. Executive summary

| Metric | Count |
|---|---|
| **Total tests** | **161** |
| PASS | 79 |
| FAIL | 34 |
| PARTIAL | 26 |
| MISSING | 17 |
| NOT TESTED | 5 (never counted as passed) |

| Severity of open findings (FAIL, PARTIAL, MISSING) | Count |
|---|---|
| Critical | 6 findings from 3 root causes: the API is unreachable (F-48, F-55, B-08, T-10), the server trusts prices (SEC-09), and there are no legal pages (SEC-17) |
| High | 17 |
| Medium | 30 |
| Low | 24 |
| **Total open** | **77** |

### The issues that block launch

1. **Orders and enquiries cannot be placed on the live site.**
   - The production build calls `http://localhost:5000` for its API ([frontend/src/lib/api.js:1](frontend/src/lib/api.js#L1)). No `VITE_API_URL` was set, and the Express backend is not deployed anywhere.
   - Every real customer who clicks **Place order** sees "We couldn't place your order". The same happens to every contact and wholesale enquiry.
   - Verified live: F-48, F-55, T-11.
2. **The server accepts any price.**
   - The browser sends `price` and `totalAmount`, and [backend/server.js:131-150](backend/server.js#L131-L150) stores them unchanged.
   - Captured live request: a cart edited to AED 0.01 × 5 produced an order body with `"price":0.01,"totalAmount":15.05`.
   - The cart page also showed a **negative total (AED −24.97)** from a negative quantity (SEC-09, F-40).
3. **There are no Privacy Policy, Terms and Conditions or Return/Refund Policy pages** (SEC-17).
4. **SEO and launch configuration are missing.** Every page has the same `<title>` and description, and there is no `robots.txt`, `sitemap.xml`, canonical tag, Open Graph data or structured data. Unknown URLs return HTTP 200. The custom domain `idealpackstore.com` still serves the old Shopify store (S-01 to S-12).
5. **Order handling has unsafe defaults.**
   - Order IDs can collide and silently overwrite an earlier order (F-53).
   - `GET /api/orders/:id` returns any order's personal data without authentication (SEC-07).
   - `POST /api/seed` lets anyone write to Firestore (SEC-08).
   - The repository's `firestore.rules` would make every order publicly readable if deployed (SEC-04).

### What is in good shape

- **Browsing works:** browsing, search, filters, sorting, pagination, wishlist and cart all work and persist across reloads.
- **Responsive layout:** there is no horizontal scrolling at any of the 9 tested widths (320 to 1920 px).
- **Clean pages:** no console errors and no broken images on any of 24 routes.
- **Speed on desktop:** desktop Lighthouse Performance scores 93.
- **Production data is safe today:** the live Firestore database denies all unauthenticated reads.

---

## 2. Scores and methodology

| Area | Score / 100 | Basis |
|---|---|---|
| Functionality | **40** | F-01 to F-58: 57 executed. Raw 78, capped at 40 by 2 open Critical findings (F-48, F-55) |
| UI/UX | **71** | U-01 to U-13: 13 executed. Raw 81, minus 10 for 2 open Medium issues (U-05, U-13) |
| Mobile responsiveness | **73** | M-01 to M-09: 9 executed. Raw 78, minus 5 for 1 open Medium issue (M-03) |
| Accessibility | **75** | A-01 to A-11: 11 executed. Raw 55, blended 50/50 with the Lighthouse mean of 95 |
| SEO | **27** | S-01 to S-15: 15 executed. Raw 27 (already below the High cap of 70) |
| Performance | **70** | P-01 to P-12: 11 executed. Raw 59, blended 50/50 with the mobile-weighted Lighthouse mean of 81 to give 70; at the High cap (P-12) |
| Security | **33** | SEC-01 to SEC-20: 18 executed. Raw 33 (already below the Critical cap of 40) |
| **Production readiness** | **30** | All 156 executed tests, including UAE business logic (B, raw 27) and the code audit (T, raw 41). Raw 59, capped at 40 by Critical findings, then minus 10 because the purchase journey is blocked for every real customer |

### How the scores are calculated

1. **Per test:** PASS = 1 point, PARTIAL = 0.5, FAIL = 0, MISSING = 0.
   - **NOT TESTED results are excluded from the calculation and never count as passed.**
2. **Raw score** = points ÷ tests executed in that area × 100.
3. **Severity caps:**
   - Any open **Critical** issue in an area caps that area at **40**.
   - Any open **High** issue caps it at **70**.
   - A store that cannot take orders cannot score as "mostly working", however many smaller checks pass.
4. **Performance and Accessibility** are blended 50/50 with Lighthouse, because Lighthouse measures what manual checks cannot.
   - The Lighthouse mean is mobile-weighted 2:1: mobile Shop 67, Home 70 and Product 88 average 75; desktop Shop scores 93.
   - Accessibility Lighthouse scores were 96, 92, 96 and 96.
5. **Production readiness** applies the same method to all 156 executed tests. It then takes a fixed 10-point deduction while the purchase journey (F-48) fails for every real customer.
6. **UI/UX and Mobile** use the raw ratio minus 5 points per open Medium issue in that area, up to a maximum of 10.
7. Scores were calculated from the status column of every table in section 4. Re-count them after fixes using the same rules.

---

## 3. How testing was done safely

- **No real orders, enquiries, payments or accounts were created.**
  - Every request to the API (`*localhost:5000*` and `*/api/*`) was intercepted in the browser with the DevTools `Fetch` domain. It was either refused, to reproduce what real visitors get, or answered with a mock.
  - Mocked order IDs are clearly fake (`IP-TEST-000`).
  - A local copy of the backend was running during the first run. Its log shows no order or enquiry written, and it was then stopped.
- **The Firestore probe was read-only.**
  - It used the public REST endpoint with a field mask of `createdAt`, so no customer fields could be returned.
  - Every collection answered **403 PERMISSION_DENIED**, so nothing was read.
- **No production data was changed.**
  - Nothing was written to Firestore or Hosting during the audit. The live site was deployed earlier, at the user's request, before the audit began.
  - The test browser's `localStorage` was used for cart and wishlist tests, then cleared.
- **Reproducing the tests:** `node audit-evidence/scripts/audit.mjs <outDir> <chrome.exe> https://idealpack-store.web.app frontend/src/data/products.json`. The second-pass checks are in `audit2-tail.mjs`, which is appended to the first 91 lines of `audit.mjs`.

---

## 4. Test results

All page URLs are relative to **https://idealpack-store.web.app**. "Auto" in the Evidence column means the result is in `audit-evidence/audit-results.json` or `audit2-results.json` under the named key. Steps to reproduce and fixes for every non-PASS result are in [section 5](#5-issue-details).

**How the PASS results were reproduced:**
1. Open the page in Chrome at 1440 × 900 with an empty `localStorage`.
2. Perform the action described in "Expected".
3. Read the result from the DOM, the URL and `localStorage` (`idealpack_cart`, `idealpack_wishlist`).

### 4.1 Functionality

| ID | Feature | URL | Expected | Actual | Status | Severity | Evidence | Source |
|---|---|---|---|---|---|---|---|---|
| F-01 | Header navigation links | `/` | All header links open a real page | 13 unique internal links (header and footer) all resolve; none show "Page not found" | PASS | — | Auto `links.internal` | `components/layout/Header.jsx` |
| F-02 | Footer and category links | `/` | Footer category links open their category | All 6 footer category links resolve to category pages | PASS | — | Auto `links.internal` | `components/layout/Footer.jsx` |
| F-03 | External links (social, phone, email, WhatsApp, map) | `/` | Well-formed; web links open in a new tab | 7 links, correct schemes, `target=_blank rel=noreferrer`. Whether the destination accounts exist was not checked | NOT TESTED | — | Auto `links.external` | `data/site.js:13-20` |
| F-04 | Unknown route | `/no-such-page` | A friendly 404 page | "Page not found" with links home and to the shop | PASS | — | Auto `routes` | `pages/NotFound.jsx` |
| F-05 | Unknown product and category | `/product/no-such-product`, `/category/no-such-category` | Friendly not-found message | "Product not found…" and "Category not found…" | PASS | — | Auto `cardAdd.missing` | `pages/ProductDetails.jsx`, `pages/Category.jsx` |
| F-06 | Old Shopify URLs redirect | `/products`, `/products/:h`, `/collections/all`, `/collections/:h`, `/about-us`, `/contact-us` | Redirect to the new routes | All 6 patterns redirect correctly | PASS | — | Auto `routes` | `App.jsx:23-32,55-59` |
| F-07 | Refreshing a deep link on Hosting | `/category/kraft-products`, `/product/:h` | Page renders on refresh | The SPA rewrite serves `index.html`, and the page renders | PASS | — | Auto `routes` | `firebase.json:9-14` |
| F-08 | Search, valid query | `/shop?q=paper cup` | Relevant results | 22 results | PASS | — | Auto `search.valid` | `lib/catalog.js:77-85` |
| F-09 | Search, partial word | `/shop?q=alum` | Partial matches | 42 results | PASS | — | Auto `search.partial` | `lib/catalog.js:77-85` |
| F-10 | Search with units | `/shop?q=500ml` | Matches "500 ml" and "500ml" | 7 results | PASS | — | Auto `search.units` | `lib/catalog.js:58-68` |
| F-11 | Search is case-insensitive | `/shop?q=KRAFT bowl` | Same as lower case | 9 results | PASS | — | Auto `search.caseMixed` | `lib/catalog.js:58` |
| F-12 | Search with no matches | `/shop?q=zzqqxx` | A "no results" message with a way out | "0 products", a no-results panel and **Clear filters** | PASS | — | Auto `search.invalid` | `components/catalog/CatalogView.jsx:290-297` |
| F-13 | Empty or whitespace search | `/` header, `/shop` hero | Nothing happens; stays put | Header: stays on `/`. Hero with spaces: URL unchanged | PASS | — | Auto `headerSearch.empty`, `search.heroWhitespace` | `components/shop/ShopHero.jsx:56-59` |
| F-14 | Search with HTML in the query | `/shop?q=<img src=x onerror=alert(1)>` | Shown as text, not run | Shown as text; no `<img>` injected | PASS | — | Auto `search.xss` | React escaping |
| F-15 | Header search submit | `/` | Goes to `/shop?q=…` and scrolls to the results | `/shop?q=foil`, 15 results, scrolled to the list | PASS | — | Auto `headerSearch.after` | `components/layout/SearchBox.jsx` |
| F-16 | Header search suggestions | `/` | Product suggestions while typing | 6 suggestions with prices plus "See all results" | PASS | — | `screenshots/header-suggest.png` | `components/layout/SearchBox.jsx` |
| F-17 | Category filter | `/shop` | Filters in place | `?category=kraft-products`, 21 products, no page jump | PASS | — | Auto `filters.category` | `CatalogView.jsx` |
| F-18 | Category and price together | `/shop` | Results meet both filters | Kraft, AED 5 to 20: 14 products, matching the 14 counted from the data | PASS | — | Auto `filters.combined` | `CatalogView.jsx:241-249` |
| F-19 | Clear the price filter | `/shop` | Price removed, category kept | Back to 21 Kraft products | PASS | — | Auto `filters.afterClearPrice` | `CatalogView.jsx:130` |
| F-20 | Clear all filters | `/shop` | All filters reset | `?` empty, 377 products | PASS | — | Auto `filters.clearAll` | `CatalogView.jsx:98` |
| F-21 | Minimum price above maximum | `/shop?min=50&max=10` | Message, or the values swapped | 0 products with no explanation | PARTIAL | Low | Auto `filters.minGreaterThanMax` | `CatalogView.jsx:122-128,241-249` |
| F-22 | Negative minimum price | `/shop?min=-5` | Rejected or treated as 0 | Accepted into the URL | PARTIAL | Low | Auto `filters.negativeMin` | `CatalogView.jsx:125` |
| F-23 | Invalid category in the URL | `/shop?category=nope` | "Category not found", or all products | "0 products" with no reason | PARTIAL | Low | Auto `filters.garbageParams` | `CatalogView.jsx:241-249` |
| F-24 | Sort by price, low to high | `/shop?sort=price-asc` | Prices ascending | First 24 ascending (4.50, 6, 6…) | PASS | — | Auto `filters.sort_price-asc` | `CatalogView.jsx:281` |
| F-25 | Sort by price, high to low | `/shop?sort=price-desc` | Prices descending | First 24 descending (668.12, 660.99…) | PASS | — | Auto `filters.sort_price-desc` | same |
| F-26 | Sort by name, A to Z | `/shop?sort=title-asc` | Alphabetical | First 24 alphabetical | PASS | — | Auto `filters.sort_title-asc` | same |
| F-27 | Pagination | `/shop` | Next page works; out-of-range pages clamp | `?page=2` works; `?page=999` shows the last page | PASS | — | Auto `filters.pageNext`, `pageOutOfRange` | `CatalogView.jsx:202-225,253-254` |
| F-28 | Add to and remove from the wishlist | `/shop`, `/wishlist` | Heart toggles; stored | Label changes to "Remove from wishlist", `aria-pressed=true`, saved; removal empties it | PASS | — | Auto `wishlist` | `context/CartContext.jsx:95-117` |
| F-29 | Wishlist survives a reload | `/shop` | Still saved after reload | Item still saved and the heart still filled | PASS | — | Auto `wishlist.afterReload` | `CartContext.jsx:18-25` |
| F-30 | Wishlist page actions | `/wishlist` | Remove, quick view and add to cart available | All three present | PASS | — | Auto `cardAdd.wishButtons`, `screenshots/wishlist-filled.png` | `pages/Wishlist.jsx` |
| F-31 | Add to cart from a product card | `/shop` | Adds the item and opens the drawer | Added at quantity 1; the "Shopping cart" drawer opens with a free-delivery meter | PASS | — | Auto `cardAdd.click`, `screenshots/cart-drawer.png` | `components/product/ProductCard.jsx` |
| F-32 | Add to cart from Quick view | `/shop` | Adds the item | Added | PASS | — | Auto `cart.afterQuick` | `components/product/QuickView.jsx` |
| F-33 | Add to cart from a product page with a quantity | `/product/:h` | Quantity stepper respected | Stepper went 1 → 3, then Add to Cart stored the item | PASS | — | Auto `cardAdd.pdpQty`, `cart.afterPdp` | `pages/ProductDetails.jsx` |
| F-34 | Add to cart from the home and category pages | `/`, `/category/kraft-products` | Adds the item | Added from both | PASS | — | Auto `cardAdd.cat`, `cardAdd.home` | `ProductCard.jsx` |
| F-35 | Adding the same item again | `/shop` | Quantity increases instead of a duplicate line | Quantity went 1 → 2 → 3 on one line | PASS | — | Auto `cardAdd.s2`, `s3` | `CartContext.jsx:46-55` |
| F-36 | Cart quantity + and − | `/cart` | Quantity changes | 1 → 2 → 1 | PASS | — | Auto `cart.afterInc`, `afterDec` | `CartContext.jsx:76-88` |
| F-37 | Remove from cart | `/cart` | Line removed | Removed | PASS | — | Auto `cart.afterRemove` | `CartContext.jsx:72-74` |
| F-38 | Cart survives a refresh | `/cart` | Same items after reload | Identical | PASS | — | Auto `cart.afterReload` | `CartContext.jsx:8-15` |
| F-39 | Corrupted cart storage | `/cart` | No crash | Empty cart shown | PASS | — | Auto `cart.corruptStorage` | `CartContext.jsx:9-14` |
| F-40 | Cart storage with bad values | `/cart` | Prices and quantities taken from the catalogue and bounded | A cart with price 0.01 and quantity −4 shows **Subtotal AED −39.97, Total AED −24.97** | FAIL | High | Auto `cart.tampered` | `CartContext.jsx:8-15,119-120` |
| F-41 | Quantity limit or stock check | `/cart`, `/product/:h` | Quantity limited to stock or a sensible maximum | No upper limit; no stock check | MISSING | Medium | Source review | `CartContext.jsx:46-88`, `components/ui/QuantityStepper.jsx` |
| F-42 | Checkout with an empty cart | `/checkout` | Redirect to the cart | Redirects to `/cart` | PASS | — | Auto `checkout.emptyRedirect` | `pages/Checkout.jsx:69` |
| F-43 | Required checkout fields | `/checkout` | Empty submit blocked | First name, email, phone and address are required; the form is invalid when empty | PASS | — | Auto `checkout.empty` | `Checkout.jsx:110-123` |
| F-44 | Malformed email | `/checkout` | Rejected | `not-an-email` rejected. `a@b` is accepted: see F-47 | PASS | — | Auto `checkout.invalidEmail` | `Checkout.jsx:112` |
| F-45 | Mobile number validation | `/checkout` | Only valid UAE mobile numbers | `abc` and `1` both accepted | FAIL | Medium | Auto `checkout.invalidPhoneAccepted`, `weakValues` | `Checkout.jsx:113` |
| F-46 | Name and address made only of spaces | `/checkout` | Rejected | Spaces-only first name and street address accepted; the form is valid | FAIL | Medium | Auto `checkout.weakValues` | `Checkout.jsx:110,123` |
| F-47 | Email without a domain ending | `/checkout` | `a@b` rejected | Accepted (the browser's default email rule) | PARTIAL | Low | Auto `checkout.weakValues` | `Checkout.jsx:112` |
| F-48 | **Place an order on the live site** | `/checkout` | Order created; confirmation shown | The request goes to `http://localhost:5000/api/orders`, which a real visitor cannot reach. The error "We couldn't place your order…" appears **every time** | FAIL | **Critical** | Auto `checkout.unreachable`, `screenshots/checkout-error.png` | `lib/api.js:1`; no `frontend/.env`; backend not deployed |
| F-49 | Message when an order fails | `/checkout` | Clear error; cart kept | Error shown with `role=alert`; cart kept | PASS | — | Auto `checkout.unreachable.cartKept` | `Checkout.jsx:96-98,158` |
| F-50 | Server error response | `/checkout` | Error handled | A mocked 500 shows the same clear error | PASS | — | Auto `checkout.serverError` | `Checkout.jsx:96-98` |
| F-51 | Duplicate order submission | `/checkout` | Exactly one order per click burst | A real double-click 80 ms apart, and pressing Enter twice, each sent **1** request, and the button showed "Placing order…" while disabled. Three clicks fired in the same instant sent **3** requests, and the server has no duplicate protection | PARTIAL | Medium | Auto `orderBody.realDouble`, `doubleEnter`, `checkout.duplicate` | `Checkout.jsx:77-101,159`; `server.js:129-173` |
| F-52 | Order confirmation page | `/checkout` | Shows the order number and total; clears the cart | Shown with a mocked response; cart cleared; WhatsApp confirmation button present | PASS | — | Auto `checkout.success`, `screenshots/checkout-success.png` | `Checkout.jsx:32-55` |
| F-53 | Order number generation | API | Unique and not guessable | `IP-` + last 6 digits of the time in milliseconds + 3 random digits. That gives about 900 possible IDs per millisecond, the sequence repeats every 16.7 minutes, and `.doc(orderId).set()` **overwrites** an existing order with the same ID | FAIL | High | Source review | `backend/server.js:137,154` |
| F-54 | Online payment: success, failure, cancel | `/checkout` | Payments verified by the server, if offered | Only cash on delivery and bank transfer; no payment gateway | MISSING | Medium | Auto `checkout.payments` | `Checkout.jsx:15-18` |
| F-55 | **Contact and wholesale enquiry on the live site** | `/contact?type=wholesale` | Enquiry submitted | The request goes to `http://localhost:5000/api/inquiries` and fails: "We couldn't send your message…" | FAIL | **Critical** | Auto `contact.unreachable` | `lib/api.js:1`; `pages/Contact.jsx:68-87` |
| F-56 | Enquiry form phone validation | `/contact` | Valid phone only | `x` accepted | FAIL | Low | Auto `contact.body` | `pages/Contact.jsx:131` |
| F-57 | Customer accounts (sign in and register) | `/login`, `/register` | Working accounts, or no account links at all | Firebase Auth is not set up in the build. The pages say "Accounts are coming soon", and signing in returns "Sign-in is not available yet". The header still shows "Hello, sign in / Account" | MISSING | Medium | Auto `auth.login`, `auth.loginSubmit`, `screenshots/login.png` | `firebase.js:4-7`, `components/layout/Header.jsx:194` |
| F-58 | Admin page while signed out | `/admin` | Not reachable | Redirects to `/login`; no admin API calls made | PASS | — | Auto `auth.admin`, `screenshots/admin.png` | `pages/admin/AdminDashboard.jsx:153-190` |

### 4.2 UI/UX

| ID | Feature | URL | Expected | Actual | Status | Severity | Evidence | Source |
|---|---|---|---|---|---|---|---|---|
| U-01 | Consistent product card sizes | `/shop` | Equal card heights within a row | 24 cards, 4 per row, height difference 0 px | PASS | — | Auto `cards` | `ProductCard.jsx` |
| U-02 | Consistent image shape | `/shop` | One image ratio for all cards | All 1.2:1 | PASS | — | Auto `cards.aspectRatios` | `ProductCard.jsx` |
| U-03 | Broken images | 24 routes | None | 0 broken images | PASS | — | Auto `routes[].broken` | — |
| U-04 | Fallback for a failed image | product cards | A placeholder when an image fails | `ProductThumb` shows a "failed" state through `onError`. No live image failed, so this was checked in code only | PARTIAL | Low | Source review | `components/product/ProductThumb.jsx:18` |
| U-05 | Product titles show raw `&amp;` | `/`, `/shop`, `/product/350ml-plastic-squeeze-bottle…` | "&" | **52 of 377** product titles show `&amp;` (header search, cards and product pages) | FAIL | Medium | Auto `routes[].rawEntities`, `screenshots/header-suggest.png` | `frontend/src/data/products.json` (titles), shown by `ProductCard.jsx` and others |
| U-06 | Empty cart screen | `/cart` | A helpful empty state | "Your cart is empty… Start shopping" | PASS | — | `screenshots/cart-empty.png` | `pages/Cart.jsx` |
| U-07 | Empty wishlist screen | `/wishlist` | A helpful empty state | "Nothing saved yet… Browse products" | PASS | — | `screenshots/wishlist-empty.png` | `pages/Wishlist.jsx` |
| U-08 | No-results screen | `/shop?q=zzqqxx` | A helpful empty state | Present, with Clear filters | PASS | — | Auto `search.invalid` | `CatalogView.jsx:290-297` |
| U-09 | Loading indicators | `/checkout`, `/contact` | Busy state on buttons | "Placing order…" (disabled) and a "Sending…" spinner. The catalogue is built into the page, so no skeleton is needed | PASS | — | Auto `checkout.duringSubmit` | `Checkout.jsx:159-161`, `Contact.jsx:148-155` |
| U-10 | Brand colours and typography | all pages | Navy, blue and red used consistently; white site | Consistent across 21 screenshots; red used only for calls to action and accents | PASS | — | `screenshots/*` | `src/index.css` |
| U-11 | Duplicate product titles | catalogue | Unique names | 4 duplicate titles (different handles) | PARTIAL | Low | Data analysis | `data/products.json` |
| U-12 | Placeholder testimonials hidden in production | `/` | Not shown | Not in the rendered home page (still present in the JS bundle) | PASS | — | Rendered DOM check | `data/site.js:43-62`, `components/home/Testimonials.jsx:7` |
| U-13 | Hero heading appears late | `/`, `/shop` | Heading visible at first paint | The H1 starts at `opacity: 0` and fades in. It is the LCP element, so this delays LCP (see P-02) | PARTIAL | Medium | Lighthouse `largest-contentful-paint-element` | `components/shop/ShopHero.jsx:19-23,40`; `components/home/Hero.jsx:86` |

### 4.3 Mobile responsiveness

| ID | Feature | URL | Expected | Actual | Status | Severity | Evidence | Source |
|---|---|---|---|---|---|---|---|---|
| M-01 | No horizontal scroll at 320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920 px | `/`, `/shop`, `/product/:h`, `/cart`, `/checkout`, `/contact` | 0 px overflow | 0 px on all 54 combinations | PASS | — | Auto `responsive` | — |
| M-02 | Mobile menu | `/shop` at 390 px | Opens with all links | Opens with 6 links plus Account and Wishlist | PASS | — | `screenshots/mobile-menu.png` | `Header.jsx:84-110` |
| M-03 | Closing the mobile menu with the keyboard | `/shop` at 390 px | Escape closes it; focus moves into the menu | Escape does nothing; focus stays behind the menu | FAIL | Medium | Auto `responsive[].mobile.menuEsc`, source has no key handler | `Header.jsx:84-110` |
| M-04 | Mobile search | `/shop` at 390 px | Visible and usable | Full-width search bar under the header | PASS | — | `screenshots/r-390-shop.png` | `SearchBox.jsx` |
| M-05 | Mobile filters | `/shop` at 390 px | Filter sheet opens | Bottom sheet opens | PASS | — | `screenshots/mobile-filters.png` | `CatalogView.jsx:300-330` |
| M-06 | Mobile checkout | `/checkout` at 320 px | Fields stack and are readable | Single column; nothing cut off | PASS | — | `screenshots/r-320-checkout.png` | `Checkout.jsx` |
| M-07 | Product grid on phones and tablets | `/shop` at 390 and 768 px | Two products per row | Two per row | PASS | — | `screenshots/r-390-shop.png`, `r-768-shop.png` | `ProductGrid.jsx` |
| M-08 | Touch target sizes | `/shop` | At least 24 × 24 px | Price range sliders are 20 px tall | PARTIAL | Low | Lighthouse `target-size` | `CatalogView.jsx:56-57` |
| M-09 | Very small text | `/`, `/shop` | No text under 11 px | 16 elements on Home and 12 on Shop below 11 px (monospace labels) | PARTIAL | Low | Auto `responsive[].smallText` | various `text-[10.5px]` labels |

### 4.4 Accessibility

| ID | Feature | URL | Expected | Actual | Status | Severity | Evidence | Source |
|---|---|---|---|---|---|---|---|---|
| A-01 | Page language set | all | `lang="en"` | Present | PASS | — | Auto `keyboard.mainLandmark` | `index.html:2` |
| A-02 | Form fields labelled | `/` | Every field has a label | 0 unlabelled fields | PASS | — | Auto `keyboard.inputsNoLabel` | `components/ui/Field.jsx` |
| A-03 | Buttons and links named | `/` | Every control has a name | 0 unnamed controls | PASS | — | Auto `keyboard.unlabeledButtons` | — |
| A-04 | Visible keyboard focus | `/` | Focus ring on every control tabbed to | 13 of 14 have an outline; the search box shows focus with a blue border | PASS | — | Auto `keyboard.tabOrder`, `headerSearch.focusStyle` | `src/index.css` |
| A-05 | Skip-to-content link | all | Present | None | MISSING | Low | Auto `keyboard.skipLink` | `components/layout/StoreLayout.jsx` |
| A-06 | Focus handling in dialogs | cart drawer, Quick view, mobile menu | Focus moves into the dialog, stays there, and returns afterwards | The cart drawer opens without moving focus into it; no dialog traps focus | FAIL | Medium | Auto `cardAdd.focusInDrawer=false` | `CartDrawer.jsx:122-140`, `QuickView.jsx:24-48`, `Header.jsx:84-110` |
| A-07 | Colour contrast | `/shop` | 4.5:1 for normal text | White on red buttons is **4.42:1**; grey `text-ink/60` 12.5 px text is **4.24:1** | FAIL | Medium | Lighthouse `color-contrast` | `components/ui/Button.jsx:4`; `components/home/Hero.jsx:55`; `CartDrawer.jsx:60` |
| A-08 | Accessible names match visible text | header | Accessible name includes the visible text | "Hello, sign in / Account", "Saved / Wishlist" and "My cart" use names that do not include the visible words | FAIL | Low | Lighthouse `label-content-name-mismatch` | `Header.jsx:194,201,212` |
| A-09 | Heading order | `/category/:h`, `/login`, `/register` | No skipped heading levels | One skipped level on each | PARTIAL | Low | Auto `routes[].headingSkips` | `pages/Category.jsx`, `pages/Login.jsx`, `pages/Register.jsx` |
| A-10 | Search suggestions announced to screen readers | `/` | Combobox and listbox roles | Suggestions are plain links with no `listbox`/`option` roles | PARTIAL | Low | Auto `headerSearch.suggest` | `SearchBox.jsx` |
| A-11 | Lighthouse accessibility | 4 pages | ≥ 95 | 96 / 92 / 96 / 96 | PASS | — | `lighthouse/*.summary.json` | — |

### 4.5 SEO

| ID | Feature | URL | Expected | Actual | Status | Severity | Evidence | Source |
|---|---|---|---|---|---|---|---|---|
| S-01 | Unique page titles | 24 routes | One title per page | **23 of 24 share** "Ideal Pack \| Ideas For Better Packing \| UAE"; only `/login` differs | FAIL | High | Auto `routes[].title` | `index.html:8`; only `pages/Login.jsx:53-56` sets a title |
| S-02 | Unique meta descriptions | 24 routes | One description per page | Identical on every page | FAIL | High | Auto `routes[].description` | `index.html:9` |
| S-03 | One H1 per page | content pages | Exactly one | One on every content page. The not-found pages have none | PASS | — | Auto `routes[].h1` | — |
| S-04 | Structured data (Product, Breadcrumb, Organization) | `/`, `/product/:h`, `/category/:h` | JSON-LD present | None on any page | MISSING | High | Auto `routes[].jsonLd` | none |
| S-05 | Readable URLs | all | Readable product and category URLs | `/product/<handle>` and `/category/<handle>`. Some handles are over 150 characters | PASS | — | Auto `routes` | `App.jsx:45-46` |
| S-06 | robots.txt | `/robots.txt` | A plain-text robots file | Returns the HTML app shell (200, `text/html`) | FAIL | Medium | HTTP probe; Lighthouse `robots-txt` | `frontend/public/` (missing) |
| S-07 | sitemap.xml | `/sitemap.xml` | An XML sitemap with 377 products, 12 categories and the static pages | Returns the HTML app shell | MISSING | High | HTTP probe | `frontend/public/` (missing) |
| S-08 | Canonical URL | all | `<link rel=canonical>` | None | MISSING | Medium | Auto `routes[].canonical` | `index.html` |
| S-09 | Open Graph and Twitter tags | all | og:title, og:image, og:description | None, so shared links have no preview | MISSING | Medium | Auto `routes[].ogTitle` | `index.html` |
| S-10 | Real 404 status | `/no-such-page`, `/product/no-such-product` | HTTP 404 | **HTTP 200** for every unknown URL (soft 404) | FAIL | Medium | HTTP probe | `firebase.json:9-14` |
| S-11 | Content visible to crawlers without JavaScript | `/shop`, `/product/:h` | Product name, price and description in the HTML | Every URL returns the same 1,281-byte shell with an empty `<div id="root">`. Google can render it; Bing, social previews and other crawlers see nothing | PARTIAL | High | HTTP probe (`curl`, identical bodies) | SPA architecture, `vite.config.js` |
| S-12 | Custom domain | `idealpackstore.com` | Points to the new site, with HTTPS | `idealpackstore.com` still serves the **Shopify** store, and `www` redirects there. The new site is only on `idealpack-store.web.app` | FAIL | High | HTTP probe (Shopify markers in the HTML) | Firebase Hosting custom-domain setup |
| S-13 | Product image alt text | `/shop`, `/product/:h` | Main product photos have descriptive alt text | Card images use `alt=""` (the title is next to them, so this is fine for accessibility). Image search gets no text | PARTIAL | Low | Auto `routes[].imgEmptyAlt` | `ProductCard.jsx` |
| S-14 | Old Shopify URLs keep their ranking | `/products/:h`, `/collections/:h` | Server-side 301 redirect | Redirected by JavaScript only; the server returns 200 | PARTIAL | Medium | HTTP probe; `App.jsx:23-32` | `firebase.json` (no `redirects`) |
| S-15 | Lighthouse SEO | 4 pages | ≥ 95 | 92 on all four (fails `robots-txt`) | PARTIAL | Low | `lighthouse/*.summary.json` | — |

### 4.6 Performance

| ID | Feature | URL | Expected | Actual | Status | Severity | Evidence | Source |
|---|---|---|---|---|---|---|---|---|
| P-01 | Lighthouse Performance, desktop | `/shop` | ≥ 90 | **93** (LCP 1.2 s, TBT 0 ms, CLS 0) | PASS | — | `lighthouse/shop-desktop.summary.json` | — |
| P-02 | Lighthouse Performance, mobile | `/`, `/shop`, `/product/:h` | ≥ 90, LCP ≤ 2.5 s | **70 / 67 / 88**; LCP **4.0 s / 4.0 s / 3.4 s** | FAIL | Medium | `lighthouse/*-mobile.summary.json` | see P-04, P-05, U-13 |
| P-03 | Layout shift (CLS) | 4 pages | < 0.1 | 0 to 0.096 | PASS | — | Lighthouse | — |
| P-04 | JavaScript size | all | Split by route; < 200 KB compressed at first load | One 932 KB file (177 KB compressed) containing every page and the full 377-product catalogue; 55 to 62 KB unused | PARTIAL | Medium | Build output; Lighthouse `unused-javascript` | `vite.config.js:6-11`, `App.jsx:7-19`, `data/products.js` |
| P-05 | Render-blocking resources | all | No blocking stylesheets for fonts | Google Fonts CSS and the app CSS block rendering (600 to 900 ms) | PARTIAL | Medium | Lighthouse `render-blocking-resources`; Auto `perf.renderBlocking` | `index.html:13-15` |
| P-06 | Long caching of fingerprinted files | `/assets/*` | `max-age=31536000, immutable` | `max-age=3600` (1 hour) | FAIL | Low | HTTP headers; Lighthouse `uses-long-cache-ttl` | `firebase.json` (no `headers`) |
| P-07 | Modern image formats | `/shop` | WebP or AVIF | Shopify's image server returns `image/webp` | PASS | — | `curl` content-type | `lib/catalog.js:25-33` |
| P-08 | Right-sized images | `/`, `/shop` | `srcset`/`sizes` | One fixed width per image; 187 to 230 KB could be saved on mobile | PARTIAL | Low | Lighthouse `uses-responsive-images` | `ProductCard.jsx`, `lib/catalog.js:25` |
| P-09 | Lazy loading below the fold | 24 routes | Off-screen images lazy | e.g. 59 of 61 on `/shop` are lazy; at most 1 eager image below the fold per page | PASS | — | Auto `routes[].lazy`, `eagerBelowFold` | — |
| P-10 | Time to first byte | `/shop` | < 600 ms | 231 ms; DOM ready at 586 ms (desktop, cold cache) | PASS | — | Auto `perf` | Firebase CDN |
| P-11 | INP from real users | all | ≤ 200 ms | No real-user data exists (the site has no traffic). Lab TBT is 470 ms on mobile Home and Shop | NOT TESTED | — | Lighthouse TBT as a stand-in | — |
| P-12 | Dependence on product images from the old store | all | Images served from infrastructure you control | All 377 products load their photos from the **Shopify** account behind idealpackstore.com. If that store closes, every product image breaks | FAIL | High | `lib/catalog.js:21-33`; data image hosts | `lib/catalog.js:21-22` |

### 4.7 Security and backend

| ID | Feature | URL | Expected | Actual | Status | Severity | Evidence | Source |
|---|---|---|---|---|---|---|---|---|
| SEC-01 | HTTPS, HSTS and HTTP redirect | all | HTTPS only | `http://` returns 301 to `https://`; HSTS is 1 year with `preload` | PASS | — | HTTP headers | Firebase Hosting |
| SEC-02 | Mixed content on page load | 24 routes | No warnings | 0 console warnings or errors on any route | PASS | — | Auto `routes[].console` | — |
| SEC-03 | Live Firestore blocks anonymous reads | REST API | Orders and enquiries not readable | `orders`, `inquiries`, `products` and `categories` all return **403 PERMISSION_DENIED** | PASS | — | Firestore REST probe (section 3) | Deployed rules (not the repo file) |
| SEC-04 | Rules file in the repository | `firestore.rules` | Least privilege | `orders`: `allow read: if true` (anyone could list every order with names, phones and addresses) and `allow create: if true` with no checks. **It differs from what is deployed.** A full `firebase deploy` would publish it | FAIL | High | Source review | `firestore.rules:16-20` |
| SEC-05 | Firebase Storage rules | — | Locked down | Storage is not used by the app (no `storage.rules`, no Storage calls) | NOT TESTED | — | Source review | — |
| SEC-06 | Server-side admin check | `/api/admin/*` | Verified admin only | Code checks a Firebase ID token, a verified email and an `ADMIN_EMAILS` allow-list. Not exercised live because Auth is not set up | PARTIAL | Medium | Source review | `server.js:233-274` |
| SEC-07 | Order lookup without sign-in | `GET /api/orders/:orderId` | Requires the owner or an admin | Returns the full order (name, email, phone, address, items) to anyone with the ID, and IDs are guessable (F-53) | FAIL | High | Source review | `server.js:176-195` |
| SEC-08 | Unprotected seed endpoint | `POST /api/seed` | Admin only, or removed | Anyone can trigger 377 product writes to Firestore (cost and data-overwrite risk) | FAIL | High | Source review | `server.js:277-315` |
| SEC-09 | **Server-side price check** | `POST /api/orders` | Prices and totals recalculated on the server from the catalogue | The server stores the client's `items[].price` and `totalAmount`. Captured live: `"price":0.01,"quantity":5,"totalAmount":15.05` | FAIL | **Critical** | Auto `orderBody.body` | `server.js:131-150` |
| SEC-10 | Server-side quantity and stock check | `POST /api/orders` | Positive whole-number quantities within stock | No checks; negative or huge quantities accepted | FAIL | High | Source review; Auto `cart.tampered` | `server.js:131-135` |
| SEC-11 | Payment verification | — | Server confirms payment with the provider | No online payment exists (F-54) | NOT TESTED | — | — | — |
| SEC-12 | Secrets kept out of the code | repo, bundle | No secrets committed or shipped | No `.env`, service-account key or API key in git or the live JS bundle | PASS | — | `git ls-files`, bundle `grep` | — |
| SEC-13 | `.gitignore` coverage | repo | `.env`, keys and `node_modules` ignored | There is **no root or backend `.gitignore`**. The frontend's only ignores `*.local`, not `.env`. `backend/node_modules` (≈5,400 files), `.firebase/` and `__pycache__/` are committed. A future `git add .` would commit `backend/.env` or `serviceAccountKey.json` | FAIL | High | `git ls-files` | repo root, `backend/`, `frontend/.gitignore` |
| SEC-14 | HTML injection protection | `/shop?q=…`, forms | Text escaped | Payload shown as text; no `dangerouslySetInnerHTML` in the code | PASS | — | Auto `search.xss`; `grep` | — |
| SEC-15 | Server input validation | `POST /api/orders`, `/api/inquiries` | Types, formats and lengths checked | Only checks that the fields exist. Email, phone and length are not checked; enquiries accept an empty body | FAIL | Medium | Source review | `server.js:131-135,198-210` |
| SEC-16 | CORS and rate limiting | API | CORS limited to the site's domain; rate limiting | `cors()` allows every origin; no rate limiting (spam orders and enquiries possible) | FAIL | Medium | Source review | `server.js:12` |
| SEC-17 | **Legal pages** | `/privacy`, `/terms`, `/returns` | Privacy Policy, Terms and Return/Refund Policy linked in the footer | None exist (no route, page or footer link) | MISSING | **Critical** | Auto `links`; `grep` | `App.jsx:41-60`, `Footer.jsx` |
| SEC-18 | Security headers | all | CSP, X-Frame-Options or `frame-ancestors`, X-Content-Type-Options, Referrer-Policy | Only HSTS | MISSING | Medium | HTTP headers | `firebase.json` |
| SEC-19 | Dependency vulnerabilities | `npm audit` | No high-severity issues | Frontend: **4 high** (`@grpc/grpc-js` ≤ 1.13.5, through `firebase`). Backend: **8 moderate** (`uuid` < 11.1.1, through `firebase-admin`) | PARTIAL | Medium | `npm audit --omit=dev` | `frontend/package.json`, `backend/package.json` |
| SEC-20 | Stock and out-of-stock handling | catalogue | Real stock levels; out-of-stock items cannot be bought | Every product has `in_stock: true` and there is no stock count; no out-of-stock UI | MISSING | High | Data analysis | `data/products.json` |

### 4.8 UAE business logic

| ID | Feature | URL | Expected | Actual | Status | Severity | Evidence | Source |
|---|---|---|---|---|---|---|---|---|
| B-01 | AED formatting | all | `AED 1,234.00` | e.g. "AED 4.50", "AED 771.12", "AED 377.06" | PASS | — | Auto `cart.summary` | `lib/catalog.js:15-16` |
| B-02 | VAT | `/cart`, `/checkout`, `/product/:h` | Prices include 5% VAT; VAT amount and TRN shown on the tax invoice | "Price includes 5% VAT" and "5% VAT: Included", but no VAT amount, no TRN and no tax invoice | PARTIAL | Medium | Auto `cart.pdpInfo.vatText`, `checkout.summary` | `OrderSummary.jsx:28-31` |
| B-03 | Delivery charge | `/checkout` | AED 15 below AED 200; free at AED 200 or more | AED 16 subtotal → AED 15 delivery, total AED 31. AED 771 → Free | PASS | — | Auto `checkout.summary`, `cart.summary` | `OrderSummary.jsx:4-10` |
| B-04 | Delivery charge calculated on the server | API | Server recalculates delivery | Delivery is only calculated in the browser (part of SEC-09) | FAIL | High | Source review | `server.js:146` |
| B-05 | Pack and carton quantities | `/product/:h` | Pieces per pack and per carton shown consistently | Per-piece price shows only when the title contains "pcs"; "500 Pack" is not recognised. No carton data | PARTIAL | Low | Auto `cardAdd.pdpText` | `lib/catalog.js:46-48`, `ProductDetails.jsx:107` |
| B-06 | Minimum order quantity | `/product/:h` | MOQ enforced where it applies | No MOQ anywhere | MISSING | Low | Auto `cart.pdpInfo.moq=false` | — |
| B-07 | Discounts and coupons | `/checkout` | Coupon field, or a decision not to offer one | No coupon field; no products have a compare-at price | MISSING | Low | Auto `checkout.coupon=false` | `Checkout.jsx` |
| B-08 | Wholesale enquiry | `/contact?type=wholesale` | Form pre-selected and submits | Pre-selects "Wholesale pricing" and works against a mock, but fails live (F-55) | FAIL | Critical (same cause as F-55) | Auto `contact` | `Contact.jsx:13-17,189-192` |
| B-09 | Order tracking | — | Customer can check order status | No page. `GET /api/orders/:id` exists but has no UI and no access check (SEC-07) | MISSING | Medium | Source review | — |
| B-10 | Invoice or receipt | — | Downloadable or emailed invoice | None | MISSING | Medium | Source review | — |
| B-11 | Order notifications | — | Customer and shop are emailed when an order is placed | No email is sent; the customer is asked to "Confirm on WhatsApp" | MISSING | Medium | Source review | `server.js:129-173`, `Checkout.jsx:50` |

### 4.9 Technical code audit

| ID | Feature | URL | Expected | Actual | Status | Severity | Evidence | Source |
|---|---|---|---|---|---|---|---|---|
| T-01 | Browser console errors | 24 routes | None | 0 errors, warnings or exceptions | PASS | — | Auto `routes[].console` | — |
| T-02 | Failed network requests while browsing | 24 routes | None | 0 failed requests and 0 HTTP ≥ 400 | PASS | — | Auto `routes[].failed`, `badStatus` | — |
| T-03 | Production build | `npm run build` | Builds cleanly | Builds in 1.9 s, with a "chunk larger than 500 kB" warning | PARTIAL | Low | Build output | `vite.config.js` |
| T-04 | Lint | `npx eslint .` | 0 errors | **8 errors**: unused vars ×3 and react-refresh export rule ×5 | FAIL | Low | Lint output | `CartContext.jsx:1,12,22,154-156`; `AuthContext.jsx:101`; `OrderSummary.jsx:6` |
| T-05 | Automated tests and type checks | repo | A test suite and type checking | No test script, no test files, no TypeScript or type checking | MISSING | Medium | `package.json` scripts | `frontend/package.json:6-11`, `backend/package.json` |
| T-06 | Error boundary | app | A crash shows a recovery screen | No error boundary, so any render error blanks the whole page | FAIL | Medium | `grep` | `App.jsx:34-76` |
| T-07 | Event listener cleanup | app | Every listener removed | 3 `addEventListener` calls, each with a matching removal | PASS | — | Source review | `CartDrawer.jsx:125`, `QuickView.jsx:28`, `SearchBox.jsx:21` |
| T-08 | Unnecessary re-renders from context | app | Context values memoised | Cart and wishlist context values are new objects on every render, so every consumer re-renders on any cart change. Not profiled | PARTIAL | Low | Source review | `CartContext.jsx:124-151` |
| T-09 | Memory leaks | app | Stable heap over time | Not profiled | NOT TESTED | — | — | — |
| T-10 | Backend deployment | — | API hosted on HTTPS (Cloud Run or Functions) with `VITE_API_URL` set | Not deployed; the build falls back to `http://localhost:5000` | FAIL | **Critical** | Bundle `grep` finds `http://localhost:5000`; no `frontend/.env` | `lib/api.js:1`; `firebase.json` |
| T-11 | Backend storage fallback | API | Orders never lost | With no credentials, the backend still reports `isFirebaseConnected: true` (project ID only). Failed writes silently go to memory, and **those orders are lost on restart** | FAIL | High | `/api/health` output; source | `backend/firebaseConfig.js:36-48`, `server.js:152-162` |
| T-12 | Duplicate code | frontend | One search component | Three separate search boxes (header `SearchBox`, `ShopHero`, `CatalogSearch`) | PARTIAL | Low | Source review | `SearchBox.jsx`, `ShopHero.jsx:53-74`, `CatalogView.jsx:168-200` |

---

## 5. Issue details

Every non-PASS result is listed below. **Steps** use the live URL unless they say otherwise.

### Critical

**F-48 / F-55 / B-08 / T-10: the live site cannot reach its API**
- **Steps:**
  1. Add any product to the cart.
  2. Go to `/checkout`, fill in valid details and click **Place order**.
  3. The error "We couldn't place your order…" appears. DevTools → Network shows a request to `http://localhost:5000/api/orders`.
  4. The Contact form fails the same way (`/api/inquiries`).
- **Cause:**
  - `API_BASE` falls back to `http://localhost:5000` ([frontend/src/lib/api.js:1](frontend/src/lib/api.js#L1)).
  - `frontend/.env` does not exist, so `VITE_API_URL` was empty at build time.
  - The Express backend is not deployed.
- **Fix:**
  1. Deploy `backend/` to Cloud Run, or move it to Cloud Functions behind a Hosting rewrite (`"/api/**"` → function). The rewrite keeps the API on the same domain, with no CORS and no mixed content.
  2. Set `VITE_API_URL` (or use the relative `/api` with the rewrite) and rebuild.
  3. Make the build fail if `import.meta.env.PROD` is set and the URL contains `localhost`.

**SEC-09 / B-04: the server trusts browser prices**
- **Steps:**
  1. In DevTools, set `localStorage.idealpack_cart` to an item with `"price":0.01`.
  2. Check out.
  3. The request body contains `"price":0.01` and `"totalAmount":15.05`, and the server saves it as is.
- **Fix:**
  1. In `POST /api/orders`, ignore client `price`, `title` and `totalAmount`.
  2. Look up each `handle` in `backend/data/products.json` (or Firestore) and reject unknown handles.
  3. Require whole-number quantities from 1 to a sensible maximum.
  4. Recalculate the subtotal, delivery (AED 15 below 200) and total on the server, and return them.
  5. Save only the server-computed values.

**SEC-17: no legal pages**
- **Steps:** look at the footer; try `/privacy`, `/terms` and `/returns`. All show "Page not found".
- **Fix:**
  1. Add Privacy Policy, Terms and Conditions, and Return and Refund Policy pages, and link them from the footer and checkout.
  2. Add a "By placing an order you agree to…" line on checkout.
  3. Have the content reviewed for UAE consumer-protection and data-protection requirements (Federal Decree-Law 15 of 2020 and PDPL 45 of 2021).

### High

**F-40 / SEC-10: unchecked cart values**
- **Steps:** set a cart item to `quantity:-4`, then open `/cart`. Subtotal shows AED −39.97.
- **Fix:**
  1. When reading the cart from storage, rebuild every line from the catalogue (`getProduct(handle)`).
  2. Drop unknown handles.
  3. Limit quantity to 1–999 and recompute the price from the catalogue.
  4. Validate the same on the server (above).

**F-53: order ID collisions overwrite orders**
- **Steps:** read [backend/server.js:137](backend/server.js#L137) and [:154](backend/server.js#L154). The ID space is about 900 per millisecond and repeats every 16.7 minutes, and `.set()` replaces any existing document.
- **Fix:**
  1. Use `db.collection('orders').doc()`, which generates a random ID, or `crypto.randomUUID()`.
  2. Use `.create()`, which fails if the ID exists.
  3. Keep a separate human-friendly number from a Firestore counter in a transaction.

**SEC-04: the repository's Firestore rules are dangerous**
- **Steps:** open [firestore.rules:16-20](firestore.rules#L16-L20).
- **Fix:**
  1. Set `orders` and `inquiries` to `allow read, write: if false;` (the backend's Admin SDK bypasses rules).
  2. Or allow `read` only for `request.auth.uid == resource.data.uid`.
  3. Pull the currently deployed rules (`firebase firestore:rules`, or the console) and commit them, so the repository matches production.

**SEC-07: order lookup with no access check**
- **Steps:** `GET /api/orders/IP-123456-789` on a running backend returns the order if it exists.
- **Fix:** remove the endpoint, or require the signed-in owner. For guests, require a lookup secret: a random token emailed to the customer, plus their email address.

**SEC-08: open seed endpoint**
- **Steps:** `POST /api/seed` with no headers writes 377 documents.
- **Fix:** delete the route (`backend/seed.js` already exists as a CLI), or protect it with `requireAdmin`.

**SEC-13: secrets could be committed by accident**
- **Steps:** `git ls-files | grep node_modules | wc -l` gives about 5,400 files. There is no `.gitignore` at the repository root or in `backend/`.
- **Fix:**
  1. Add a root `.gitignore` covering `node_modules/`, `.env`, `.env.*`, `!.env.example`, `serviceAccountKey.json`, `*.pem`, `__pycache__/`, `.firebase/` and `dist/`.
  2. Run `git rm -r --cached backend/node_modules .firebase __pycache__`.

**SEC-20: no stock tracking**
- **Fix:**
  1. Add `stock` (or `inventory_quantity`) to products.
  2. Show "Out of stock" and disable Add to Cart when it reaches 0.
  3. Decrement stock in the order-creation transaction on the server.

**T-11: orders can be lost silently**
- **Fix:**
  1. Initialise Firebase only with real credentials.
  2. If a Firestore write fails, return 503 to the customer instead of 201 with an order that only exists in memory.
  3. Remove the in-memory fallback in production.

**S-01 / S-02 / S-04 / S-07 / S-11: SEO basics**
- **Steps:** open any two pages and compare `document.title`; request `/sitemap.xml`.
- **Fix:**
  1. Add a small `useSeo({ title, description, canonical, image, jsonLd })` hook. React 19 can also render `<title>` and `<meta>` directly in components.
  2. Product pages: `"<title> | Ideal Pack UAE"`, a 150-character description, and `Product` JSON-LD with an `Offer` (price, `priceCurrency: AED`, `availability`).
  3. Product and category pages: `BreadcrumbList`. Home: `Organization` and `LocalBusiness` (address, phone).
  4. Generate `public/sitemap.xml` and `public/robots.txt` at build time from `products.json` and `categories.json`.
  5. For S-11, pre-render the product, category and static pages at build time (for example `vite-plugin-ssg`, or a small Puppeteer prerender script), so crawlers and link previews get real HTML.

**S-12: custom domain**
- **Fix:**
  1. Add `idealpackstore.com` and `www` as custom domains in Firebase Hosting and update DNS when you are ready to switch from Shopify.
  2. Keep old Shopify URLs working with server-side redirects (S-14).

**P-12: product images depend on the old Shopify store**
- **Fix:**
  1. Before closing the Shopify store, download all product images.
  2. Upload them to Firebase Storage or Hosting, or an image CDN, and rewrite `products.json`.
  3. Update `imageUrl()` in [lib/catalog.js:21-33](frontend/src/lib/catalog.js#L21-L33).

### Medium

| ID | Steps to reproduce | Recommended fix |
|---|---|---|
| F-41 | Click + on any cart line; there is no limit | Limit quantity to stock or 999; show stock left |
| F-45 | `/checkout`: phone `abc` is accepted | Add `pattern="^(\+971\|0)?5\d{8}$"` (UAE mobile) plus `inputMode="tel"`; validate again on the server |
| F-46 | First name and street address of only spaces are accepted | Trim values on change and on submit; require `value.trim().length >= 2` (use `setCustomValidity`) |
| F-51 | Three clicks in the same instant send 3 requests | Guard with a `useRef` flag set at the start of `submit`; send an `Idempotency-Key` header (UUID per checkout) and dedupe on the server |
| F-54 | Only cash on delivery and bank transfer | If card payment is wanted: Stripe, Telr, Network International or PayTabs; verify payment with a server webhook before confirming the order. Otherwise state "COD and bank transfer only" in the Terms |
| F-57 | `/login`: "Accounts are coming soon" | Either set `VITE_FIREBASE_API_KEY` and `VITE_FIREBASE_APP_ID` and enable Auth, or hide the Account links until accounts launch |
| U-05 | Search "foil" in the header; the first result shows `Heavy Duty &amp; Multipurpose` | Decode HTML entities once in `products.json` (re-export the data) or when loading it in `data/products.js`; 52 titles are affected |
| U-13 / P-02 | Lighthouse mobile LCP is 4.0 s; the LCP element is the hero H1 starting at `opacity:0` | Show the H1 without the fade (`initial={false}` for the heading); load fonts with `<link rel=preload>` plus `font-display: swap`, or self-host them; split the bundle (P-04) |
| P-04 | Build output: one 932 KB file | `React.lazy` for routes other than Home and Shop; move the 377-product JSON into a fetched `/products.json` with long caching, or split it by category |
| P-05 | Lighthouse render-blocking: Google Fonts | Self-host the 3 fonts with `woff2` preload, or use `media="print" onload` for the font CSS |
| M-03 / A-06 | Open the menu or cart drawer and press Esc or Tab | Add an Escape handler to `MobileMenu`; on open, focus the dialog's first control; trap Tab inside; return focus to the trigger on close |
| A-07 | Lighthouse contrast check | Red buttons: use `font-semibold` at ≥ 18.66 px (large text needs only 3:1), or darken the red for text-only uses to `#D3121A`. Change `text-ink/60` to `text-ink/70` for small text |
| S-06 / S-08 / S-09 | `/robots.txt` returns HTML | Add `public/robots.txt` with the sitemap URL; set canonical and `og:*` per page in the SEO hook |
| S-10 / S-14 | `curl -I /no-such-page` returns 200 | Add `redirects` (301) in `firebase.json` for `/products/:h`, `/collections/:h`, `/pages/*`; pre-render a `404.html` and avoid catch-all rewrites for prerendered routes |
| SEC-06 | — | Once Auth is enabled, test a non-admin account against `/api/admin/orders` (it should return 403) |
| SEC-15 / SEC-16 | `POST /api/inquiries` with `{}` returns 201 | Validate with `zod` or `express-validator`; `express.json({ limit: '50kb' })`; `cors({ origin: ['https://idealpackstore.com','https://idealpack-store.web.app'] })`; `express-rate-limit` on order and enquiry routes; add a honeypot or reCAPTCHA on Contact |
| SEC-18 | `curl -I` shows only HSTS | `firebase.json` → `headers`: `Content-Security-Policy` (self, cdn.shopify.com, fonts.googleapis.com, fonts.gstatic.com, the API origin), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` |
| SEC-19 | `npm audit --omit=dev` | `npm update firebase firebase-admin`, then run the audit again; check after each Firebase SDK release |
| B-02 | Checkout shows "5% VAT: Included" | Show the VAT amount (`total × 5/105`) and the shop's TRN; produce a tax invoice per order (B-10) |
| B-09 / B-10 / B-11 | — | Email the customer and the shop on order creation (Firebase "Trigger Email" extension or SendGrid); include an order lookup link with a secret token; generate a PDF invoice with TRN and VAT breakdown |
| T-05 | No `test` script | Add Vitest plus React Testing Library (cart maths, search, filters), Playwright for the checkout journey against a staging API, and Supertest for the API |
| T-06 | Throw inside any component and the page goes blank | Wrap `<Routes>` in an error boundary (or use React Router's `errorElement`) that shows "Something went wrong" with a reload button and a WhatsApp link |

### Low

| ID | Steps to reproduce | Recommended fix |
|---|---|---|
| F-21 | `/shop?min=50&max=10` | Swap the values, or show "Minimum is above maximum" |
| F-22 | Type `-5` in Min price | Limit to `Math.max(0, value)` |
| F-23 | `/shop?category=nope` | Ignore unknown categories, or show "Category not found" |
| F-47 | Email `a@b` accepted | Add `pattern=".+@.+\..+"`; validate on the server |
| F-56 | Contact phone `x` accepted | Same pattern as F-45 |
| U-04 | Code-only check | Add a visual test for the fallback state |
| U-11 | 4 duplicate titles | Rename them to show the size or pack difference |
| M-08 | Range sliders 20 px tall | Give the slider thumbs and track `h-6` hit areas |
| M-09 | 10.5 px monospace labels | Minimum 11 to 12 px on phones |
| A-05 | Press Tab on any page | Add a "Skip to content" link targeting `<main id="main">` |
| A-08 | Header "Account", "Wishlist" and "Cart" labels | Drop `aria-label` where the visible text is enough, or include the visible words in it |
| A-09 | Category, Login and Register skip a level | Use H2 under the H1 before any H3 |
| A-10 | Header suggestions | Use `role="combobox"`, `aria-expanded`, `aria-controls`, `role="listbox"`/`option`, and arrow-key navigation |
| S-13 | Card images have `alt=""` | Use the product title as alt on the product page's main image |
| S-15 | Lighthouse SEO 92 | Fixed by S-06 |
| P-06 | `/assets/*` cached for 1 hour | `firebase.json` headers: `/assets/**` → `Cache-Control: public, max-age=31536000, immutable` |
| P-08 | No `srcset` | Use `imageUrl(url, w)` at 200, 400 and 600 widths in `srcset` with `sizes="(min-width:1024px) 25vw, 50vw"` |
| B-05 | "500 Pack" gives no per-piece price | Extend `productSpecs` to match `(\d+)\s?pack`; store `pack_size` and `carton_qty` as data fields |
| B-06 / B-07 | — | Business decision; add a `min_qty` field and coupon support only if needed |
| T-03 / T-04 | Build warning; 8 lint errors | Fix the lint errors (remove unused vars; move hooks and contexts to their own files); split chunks (P-04) |
| T-08 | — | `useMemo` the context values; split cart and wishlist providers |
| T-12 | — | Share one `<SearchForm>` component across the three search boxes |

---

## 6. Lighthouse results

Lighthouse 12.6.1, live site, 25 Nov 2026. The mobile runs use the default throttling (Moto G Power, slow 4G).

| Page | Form factor | Performance | Accessibility | Best practices | SEO | FCP | LCP | TBT | CLS | Speed index |
|---|---|---|---|---|---|---|---|---|---|---|
| `/` | Mobile | 70 | 96 | 100 | 92 | 2.8 s | 4.0 s | 470 ms | 0 | 3.5 s |
| `/shop` | Mobile | 67 | 96 | 100 | 92 | 2.8 s | 4.0 s | 470 ms | 0.096 | 3.6 s |
| `/product/20-oz-kraft-paper-soup-cups…` | Mobile | 88 | 96 | 100 | 92 | 2.4 s | 3.4 s | 90 ms | 0 | 2.4 s |
| `/shop` | Desktop | 93 | 92 | 100 | 92 | 1.2 s | 1.2 s | 0 ms | 0 | 1.4 s |

The main savings Lighthouse reports:
- Render-blocking resources: 600 to 900 ms
- Image sizing: 187 to 230 KB
- Unused JavaScript: 55 to 62 KB
- Short cache lifetime: 3 files

---

## 7. What works well

- **Catalogue experience:**
  - Search understands units ("500 ml" = "500ml" = "500 cc").
  - Filters update the URL and keep your scroll position.
  - Sorting is correct and pagination clamps out-of-range pages.
  - Empty and no-results states are clear.
- **Cart and wishlist:**
  - Both persist across reloads and survive corrupted storage.
  - Adding the same item again merges the quantity.
  - The free-delivery meter in the drawer works.
- **Checkout:**
  - Clear error messages; the cart is kept on failure.
  - The button is disabled while submitting, and realistic double-clicks are guarded.
  - Delivery is AED 15 below AED 200 and free above it.
- **Responsive and stable:**
  - No horizontal scrolling at any of 9 widths across 6 key pages.
  - No console errors or broken images across 24 routes.
- **Old URLs:** Shopify-style URLs redirect inside the app.
- **Data protection today:** the live Firestore rules deny every unauthenticated read. HTTPS and HSTS (with preload) are correct. No secrets are in git or the bundle.

---

## 8. Not tested, and why

| ID | What | Why | How to test it |
|---|---|---|---|
| F-03 | External link destinations | Social sites block automated requests; only the link format was checked | Click each link once by hand |
| P-11 | INP from real users | The site has no real traffic yet | After launch, check Chrome UX Report or add the `web-vitals` library with analytics |
| SEC-05 | Storage rules | Firebase Storage is not used | Lock it down (`allow read, write: if false`) if it is enabled later |
| SEC-11 | Payment verification | No payment gateway is integrated | See F-54 |
| T-09 | Memory leaks | No heap profiling was done | Chrome DevTools → Memory: record heap snapshots while navigating 20 pages and opening and closing the cart 20 times |

Also not possible on the live site, because Firebase Auth is not set up: sign-in, registration, password reset, sessions, and admin access as a signed-in non-admin (F-57, SEC-06). Real order creation against a real API was also not possible: there is no deployed API, and creating production orders was out of scope. Order behaviour was verified with mocked API responses (F-50 to F-52).

---

## 9. Prioritised action plan

Every confirmed issue, in fix order. Items in the same step can be done together.

### Step 1: Before any launch (Critical)

| # | Issue | Fix summary |
|---|---|---|
| 1 | F-48, F-55, B-08, T-10 | Deploy the backend on HTTPS (Cloud Run, or Functions with a Hosting `/api/**` rewrite); set `VITE_API_URL` or use the relative `/api`; rebuild and redeploy; fail the build if the production API URL contains `localhost` |
| 2 | SEC-09, B-04 | Recalculate prices, delivery and totals on the server from the catalogue; ignore client prices |
| 3 | SEC-17 | Publish Privacy, Terms and Return/Refund pages; link them in the footer and checkout |

### Step 2: Before launch (High)

| # | Issue | Fix summary |
|---|---|---|
| 4 | SEC-10, F-40 | Validate quantities on the client and server; rebuild the cart from the catalogue when loading it |
| 5 | F-53 | Random order IDs and `.create()` so orders are never overwritten |
| 6 | T-11 | Return an error instead of keeping orders only in memory; initialise Firebase only with real credentials |
| 7 | SEC-07, SEC-08 | Remove or protect `GET /api/orders/:id` and `POST /api/seed` |
| 8 | SEC-04 | Replace `firestore.rules` with the locked-down production rules and commit them |
| 9 | SEC-13 | Add a root `.gitignore`; untrack `backend/node_modules`, `.firebase/` and `__pycache__/` |
| 10 | SEC-20 | Add stock levels and out-of-stock handling |
| 11 | P-12 | Move product images off the Shopify CDN before Shopify is switched off |
| 12 | S-01, S-02, S-04 | Titles, descriptions and JSON-LD (Product, BreadcrumbList, Organization) for every page |
| 13 | S-07, S-11 | Generate `sitemap.xml`; pre-render product, category and static pages |
| 14 | S-12 | Connect `idealpackstore.com` to Firebase Hosting when you switch over from Shopify |

### Step 3: Soon after launch (Medium)

| # | Issue | Fix summary |
|---|---|---|
| 15 | B-11, B-09, B-10 | Order emails to the customer and the shop; order lookup link; tax invoice |
| 16 | B-02 | Show the VAT amount and TRN |
| 17 | F-45, F-46, F-51, SEC-15, SEC-16 | Phone and whitespace validation; submit guard and idempotency key; server validation; limited CORS; rate limits |
| 18 | SEC-18, S-10, S-14, P-06 | `firebase.json`: security headers, 301 redirects for old URLs, real 404s, long caching for `/assets/**` |
| 19 | SEC-19 | Update the Firebase SDKs and run `npm audit` again |
| 20 | M-03, A-06, A-07 | Escape and focus handling in dialogs; contrast fixes |
| 21 | U-05 | Decode `&amp;` in the 52 affected product titles |
| 22 | P-02, U-13, P-04, P-05 | Show the hero H1 without the fade, self-host fonts, split the bundle |
| 23 | S-06, S-08, S-09 | `robots.txt`, canonical tags, Open Graph tags |
| 24 | F-57 | Enable Firebase Auth or hide the account links |
| 25 | F-41 | Quantity limits |
| 26 | F-54 | Decide on online payments; if yes, integrate with server-side verification |
| 27 | T-05, T-06 | Add an error boundary; add unit, end-to-end and API tests |
| 28 | SEC-06 | Test the admin endpoints with a non-admin account once Auth is on |

### Step 4: Polish (Low)

| # | Issue |
|---|---|
| 29 | F-21, F-22, F-23 (filter edge cases) |
| 30 | F-47, F-56 (email and phone patterns) |
| 31 | A-05, A-08, A-09, A-10 (skip link, labels, heading order, search ARIA) |
| 32 | M-08, M-09 (touch targets, small text) |
| 33 | S-13, S-15 (product image alt, robots) |
| 34 | P-08 (`srcset`) |
| 35 | U-04, U-11 (image fallback test, duplicate titles) |
| 36 | B-05, B-06, B-07 (pack and carton data, MOQ, coupons, as business decisions) |
| 37 | T-03, T-04, T-08, T-12 (build warning, lint, memoised context, shared search component) |

---

## 10. Evidence index

All evidence is in [`audit-evidence/`](audit-evidence/):

| File | Contents |
|---|---|
| `audit-results.json` | Route inventory (24 routes), links, search, filters, wishlist, cart, checkout, contact, auth, cards, keyboard, responsive (54 checks), performance timings |
| `audit2-results.json` | Header search, card add-to-cart and drawer, product page quantity, not-found pages, captured order request body, double-click and double-Enter tests |
| `lighthouse/*.summary.json` | Scores and metrics for the 4 Lighthouse runs |
| `screenshots/checkout-error.png` | Live checkout failing (F-48) |
| `screenshots/checkout-success.png` | Confirmation page with a mocked API (F-52) |
| `screenshots/header-suggest.png` | Search suggestions; `&amp;` visible in a title (U-05) |
| `screenshots/cart-drawer.png`, `cart-page.png`, `cart-empty.png` | Cart flows |
| `screenshots/wishlist-empty.png`, `wishlist-filled.png` | Wishlist states |
| `screenshots/mobile-menu.png`, `mobile-filters.png`, `r-320-*.png`, `r-390-shop.png`, `r-768-shop.png`, `r-1024-shop.png`, `r-1920-shop.png` | Responsive checks |
| `screenshots/admin.png`, `login.png` | Admin redirect and the disabled sign-in |
| `scripts/audit.mjs`, `scripts/audit2-tail.mjs` | The automation used, for re-running the audit |
