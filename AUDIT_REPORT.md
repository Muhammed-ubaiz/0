# Ideal Pack Store: Project Audit

**Date:** 9 December 2026  
**Scope:** the whole codebase (React storefront, admin dashboard, Express backend, Firebase configuration) and the live site at https://idealpack-store.web.app  
**Code version:** branch `redesign-retail-wholesale`, commit `cdcef75` (not merged into `main`)

**Method:** inspection and testing only. No code was changed, no file was deleted, nothing was pushed to GitHub or deployed to Firebase. The production database was only read, never written. The test build went to a temporary folder, not to `frontend/dist`. No credential appears in this report.

---

## Progress since the audit (updated 15 December 2026, Phase H)

Sections 1 to 6 below are the original audit, kept as the starting point. This section records what has been built and **verified** since. The Firebase project is still on the free Spark plan and nothing has been deployed. All testing used the local Firebase Emulators (Auth, Firestore with the project's security rules, Functions, Hosting), never the production database.

### Phase A: order server prepared for Firebase (pushed, commit `b8d20e8`)

- The existing Express backend runs as one Cloud Function (`backend/index.js`). Firebase Hosting sends `https://idealpack-store.web.app/api/**` to it, so the site and API share one address, with no CORS or CSP changes and no localhost.
- On Firebase it uses the platform's own credentials, so no key file is deployed. It is capped at 3 instances, and nothing runs while the store is idle.
- The function wrapper's own permissive CORS was found and switched off; only the store's sites may call the API.
- **Not deployed:** this needs the Blaze plan, to be switched on at the final production deployment. Estimated cost at current traffic: about $0–1 a month (Google's free allowances; set a budget alert).

### Phase B: checkout and order management (commit `4f6b1a8`)

**Fixed:**
- **VAT setting ignored.** The website and server hard-coded 5% and ignored "Prices include VAT". Both now use the admin's VAT rate and included/added setting through one shared rule, so the total shown is the total charged. With VAT added on top, it is applied to goods minus coupon plus delivery.
- **VAT missing from admin orders.** VAT now appears in the admin's order panel and on the invoice.

**Verified on the emulators (33 of 33 checks):**

| Area | Result |
|---|---|
| Checkout | Order created with a unique ID; saved in Firestore with customer, address, items, quantities, server prices, coupon, delivery, VAT and total in AED; linked to the signed-in customer |
| Totals | Website total equals server total (delivery AED 15 under AED 200, 10% coupon, 5% VAT included) |
| Stock | Goes down automatically (5 → 3), goes back on cancellation (2 → 3) with a stock-movement record, never restocked twice |
| Duplicates | The same checkout sent twice gives one order, one stock change and one coupon use |
| Validation | Sold-out, over-stock and invalid quantities are refused; a total that no longer matches is refused |
| Admin dashboard | The real dashboard code lists the new order with full details; status moves pending → confirmed → processing → packed → shipped → delivered with history; skipped steps are refused; bank transfer can't be marked paid without a reference; cash on delivery is marked paid after delivery |
| Security rules | Customers can't read or change orders; nobody can create orders directly in Firestore; even an admin writing directly can't skip steps or fake a payment |
| WhatsApp fallback | Offered when the server is unreachable or answers with a web page; a refused order shows its reason instead |

### Phase C: customer accounts (commit `4f6b1a8`; Firestore rules and website deployed)

**Root cause of "We couldn't load your account":** the account page loaded everything through the order server, which doesn't run on the Spark plan.

**What changed:**
- **Profile data.** Name, phone, addresses and the wholesale request now read and save directly in each customer's own Firestore record (`customers/{uid}`), with every field checked by the security rules. The account page works without the order server; in production this takes effect once the rules and website are deployed, both free.
- **Profile creation.** Every customer gets a profile on first sign-in on the shop (not on admin pages), so all registered customers appear in the admin.
- **Account page.** New sections: My orders (details and tracking), Profile (name, phone, password-reset link), Addresses (add, edit, delete, default, up to 10) and Wholesale.
- **Checkout.** A "Deliver to a saved address" picker fills in the address fields.
- **Wholesale approval.** Shop details are now a *request* (pending). Only an admin approves or rejects it, from Customers in the dashboard, with an optional note to the customer. The order server sells wholesale lines only to approved accounts, and customers can't approve themselves (rules).
- **Admin Customers page.** New wholesale status column, a "Requests to review" filter and tile, and a notification for pending requests.
- **Order history.** Comes from new server routes that return only the customer's own orders, without staff emails, internal notes or payment references; someone else's order answers "not found".

**Verified on the emulators (24 of 24 checks):**
- **Accounts:** registration creates the profile, and a sign-up/sign-in race is handled; sign out and sign in work; a wrong password is refused; forgot password sends the reset email, the new password works and the old one is refused.
- **Profile and addresses:** name and phone save; addresses can be added, edited, set as default and deleted; more than 10 addresses is refused.
- **Privacy:** a customer can't read or write another customer's profile, and can't read orders directly.
- **Wholesale:** customers can't approve themselves; a request is saved as pending; wholesale buying is refused while pending (403) or signed out (401); an order manager can't approve; the admin approves; the approved customer buys wholesale; approved business details can't be self-edited.
- **Admin:** the registered customer appears in the admin list with their request, and the request shows in notifications.
- **Orders:** history shows only the customer's own orders; order details show items, totals, VAT, address, tracking number and timeline with no staff data; another customer's order gives 404.
- **Withdrawing:** a pending request can be withdrawn.
- **Earlier features:** the wholesale enquiry form still saves enquiries.

**Other checks:**
- Backend tests: 40 of 40 pass, including the website-and-server total-matching tests and end-to-end API tests.
- Lint: clean. Production build: passes. Firestore rules: compile.

**Not verified:**
- **Layout on phones, tablets and desktops.** The browser extension wasn't connected; the new pages use the site's existing responsive patterns.
- **Clicking through the pages in a real browser.** The tests ran the real website and dashboard code in Node against the emulators.
- **Google sign-in.** It can't be emulated here.
- **"Remember me".** Browser session persistence was checked by code review only.
- **Wishlist and cart.** Stored in the browser on each device, not on the account; checked by code review only.

### Phase D: coupons and discounts (commit `87527de`; rules and website deployed)

**Already there and kept:** create, edit and delete coupons; percentage and fixed AED discounts; minimum order; maximum discount; start and expiry dates; total usage limit; retail/wholesale restriction; product and category restrictions; the server calculates every discount; apply and remove at checkout.

**Added:**
- **Per-customer limit.** Counted per account and per email address, so a signed-in customer can't reuse a code by typing another email. Records are hashed, so they hold no email.
- **Usage history.** One record per order (order, customer, discount, total), written in the same atomic step as the order. Admins see it from the "Used" count on Offers; it is kept even if the coupon is deleted.
- **On/off switch** in the Offers list, besides the edit dialog.
- **Clear messages:** not valid, no longer available (switched off), not active yet, expired, usage limit reached, "You've already used this coupon", minimum order not met, doesn't apply to these products.
- **Security rules** for the new records: staff with offer access can read them; only the order server writes them.

**Fixed:**
- **Coupon refused at ordering showed no reason.** If a coupon stopped being valid between applying it and placing the order, checkout showed only "We couldn't place your order online". It now shows the reason, removes the coupon, and the customer can order without it.
- **Stale discount after a cart change.** Changing the cart after applying a coupon kept the old discount, so the order was refused as "Prices have changed". The discount is now tied to the exact cart; any change drops it until the code is applied again.

**Verified on the emulators (19 of 19 checks), plus 11 new backend tests:**
- **Admin:** creates percentage, fixed, wholesale, limited and scheduled coupons; edits keep the usage count; the on/off switch works; duplicate codes are refused; an order manager can't create or switch coupons (dashboard and rules).
- **Checkout:** the server's discount is used, never the browser's; the website total equals the server total with delivery and 5% VAT; usage is recorded.
- **Limits:**
  - Per customer: the same account with another email is refused, while a new guest email is allowed.
  - Total: a one-use coupon's second use is refused.
  - Race: two orders taking the last use at the same moment, exactly one succeeds (Firestore transaction).
- **Messages:** unknown, switched off, not yet active and expired codes each get their own message.
- **Restrictions:** a wholesale-only coupon doesn't apply to a retail cart and works for an approved wholesale customer.
- **Totals:** a discount larger than the goods leaves only delivery; the total is never negative.
- **Privacy:** customers can't read coupons, usage history or per-customer records; nobody can write usage records directly, not even an admin.
- **Delete:** a deleted coupon's usage history stays.

**Security finding to fix at production deployment:**
- The order server's rate limits (for example 10 orders per 10 minutes) identify visitors by the `X-Forwarded-For` header, and the server trusts all of it (`trust proxy: true`). On the emulators a **forged header bypassed the limit**. This was there before this phase.
- The fix (trusting only the address added by Firebase's own proxy) depends on the exact header chain Firebase Hosting and Cloud Functions send. That can only be confirmed once the server is live. Guessing wrong could make all customers share one limit, so it's left for the deployment step, where it will be checked with a live request.

**Policy note:** a coupon use is counted when the order is placed and stays counted if the order is later cancelled.

### Phase E: complete admin dashboard audit (commit `563acf1`; not deployed)

**Checked against your list.** Already working and not rebuilt:
- **Dashboard:** real figures, charts and date filters.
- **Products:** add, edit, duplicate, archive and delete; search, filters, sorting, pagination and bulk actions; retail and wholesale; CSV import and export.
- **Categories:** with reorder.
- **Inventory:** adjustments, alerts and history.
- **Orders:** status flow, cancellations with restock, invoices and exports.
- **Customers:** list, profiles and wholesale approval.
- **Marketing:** coupons, banners and homepage, featured products, newsletter list and export, enquiries.
- **Reports:** with Excel, PDF and CSV.
- **Settings:** company, contact, WhatsApp, delivery, VAT and payments.
- **Team, roles and audit log.**

**Added:**
- **Minimum order value** (Settings). The order server refuses orders below it, telling the customer how much to add, and the cart and checkout show the same message and keep the order button off.
- **Business hours** (Settings), shown on the contact page and in the footer.
- **Block or unblock online ordering** for a customer (Customers → customer panel, admins only):
  - The order server refuses that account and its email, including as a guest.
  - Security rules stop customers from changing the block themselves.
  - The customer sees a notice on their account page.
  - Disabling the sign-in itself still needs the Firebase console, or a server with Admin SDK credentials.
- **Image uploads prepared for Storage.** The upload button is switched off, with a clear note, until Firebase Storage exists; it switches on with `VITE_STORAGE_ENABLED=true`. Pasted image links are now checked against the hosts the store's security policy allows, so an image that would be blocked on the live store can't be added by mistake.

**Bugs found and fixed:**
1. **Admin sign-in race.** If a customer's saved shop session was still being restored when an admin submitted the login form (within about a second of the page opening), the dashboard trusted the customer's session. It then tried, and was refused, a first-admin write, and the admin's sign-in didn't take effect. Now only the exact account returned by the login form is trusted. Reproduced in Edge, then verified fixed.
2. **Dashboard scrolled sideways at tablet width (768px)** by 212px: wide tables stretched the grid. Cards now shrink and their tables scroll inside them.
3. **My account page at phone width was clipped** on the right: the section tabs stretched the layout, and the shop hides sideways scrolling, so it showed as cut-off content. Fixed.
4. **Phone layout:** dashboard stat labels were cut off ("Total prod…"), and the sales-launch notice broke into three columns. Fixed.

**Test results:**

| Suite | Result |
|---|---|
| Admin actions on the emulators (real dashboard code, rules enforced) | **25 of 25**. Settings (save, persist, refuse invalid), minimum order, categories, products, inventory (add, remove and set with history; never below zero; low-stock alert), banners, homepage, enquiries and newsletter, blocking customers, team roles and audit log. Roles: a product manager can't reach orders, customers, settings or coupons; an order manager can't edit or delete products; a customer has no admin access at all |
| Real browser (Microsoft Edge, headless, emulator site) | **70 of 70**. Admin login (wrong and right password); all 14 admin pages at 1440, 1024, 768 and 390px with no console errors, no error messages and no clipped or sideways content; top-menu dropdown, section tabs, phone menu, product form on a phone, logout and the redirect after it; customer login; every My account section on a phone; business hours on the contact page |
| Regression on fresh emulators | Checkout 33/33, accounts 24/24, coupons 19/19 |
| Backend tests, lint, production build, Firestore rules | 51/51; clean; passes; compiles |

**Not verified:** physical phones and tablets (Edge rendered phone and tablet sizes on a desktop); Safari and Firefox; Google sign-in.

**Server catalogue cache:** the order server caches products for 60 seconds. A product added or repriced in the admin takes up to a minute to reach checkout; meanwhile the website shows "Prices have changed" instead of charging a stale price.

### Phase F: admin re-audit, bulk pricing and a repeatable emulator test suite (15 December 2026; not committed or deployed)

**Method.** Every item in the Step 8 list was checked against the code before anything was changed. Phase E had already built or verified nearly all of it, so nothing that works was rebuilt. No production data was read or written: the new automated tests use a `demo-` Firebase project, which the SDK can never send to real servers, and the browser check used the local emulators.

**Checked and already complete (not rebuilt):**

| Area | Status |
|---|---|
| Dashboard | Revenue, orders, customers, products, pending, completed and cancelled orders, low and out-of-stock alerts, recent orders, sales charts with date filters, all from real orders (cancelled, returned and pre-launch test orders left out) |
| Products | Add, edit, duplicate, archive, delete; search, category, stock and status filters; sorting; pagination; retail and wholesale pages; SKU (unique), price, category, stock, visibility (active, draft, archived); CSV import and export; image management |
| Categories and inventory | Category add, edit, reorder and delete; stock add, remove and set in one transaction, never below zero, with history; low-stock thresholds; stock returned once on cancellation |
| Orders | List, search, filters, full details, status flow with skipped steps refused, cancellations with restock, invoice printing, export |
| Customers | Accounts and guest buyers, order history per customer, search and filters, wholesale approve and reject, block online ordering |
| Marketing | Coupons, banners and homepage slider, featured products, newsletter list and export, wholesale enquiries |
| Reports | Daily, weekly, monthly and yearly; best sellers; retail and wholesale split; revenue and order reports; CSV, Excel and PDF; AED formatting; cancelled and test orders left out |
| Settings | Company, contact, WhatsApp, delivery charges, VAT, minimum order, business hours, payments; saved in Firestore |
| Security | Admin sign-in held in memory only (a reload asks again), roles in `admins/{uid}`, protected routes, the same permissions enforced by `firestore.rules` |

**Added:**
- **Bulk price change** (Retail or Wholesale products → select → *Change prices*). Raises or lowers the selected products by a percentage (−90% to +500%), with a live preview of one product before saving.
  - **Retail:** the selling price moves, and on sale items the regular price too, so the discount stays the same.
  - **Wholesale:** the wholesale price and every quantity tier move.
  - Prices round to the nearest fils, never fall below AED 0.01, and products without that kind of price are skipped.
  - Added to both the dashboard's Firestore layer and the Express admin API, with the shared rule in one place (`repricePatch`, `bulkPriceInput`). It is recorded in the audit log.
- **Unfeature** button in the bulk toolbar. The action already existed but had no button.
- **Repeatable emulator test suite** for the admin (`frontend/tests/emulator/`, run with `npm run test:emulator`). It runs the real `firebaseAdmin.js` against the Auth and Firestore emulators with `firestore.rules` enforced, under the `demo-idealpack` project. Phase E's emulator scripts were not kept in the repository; this one is.
- **Lint now covers the test and build scripts** (Node globals for `tests/` and `scripts/`).

**Bugs found and fixed:**
1. **The frontend unit test suite was failing (10 of 11).** The cart-totals test still expected the shape from before VAT and minimum order were added in Phases B and E. The calculation was right; the test was out of date. Updated, and now 11 of 11.
2. **Products without a photo broke the products table's image.** They rendered `<img src="">`, which React flags and which makes the browser request the page again. Products can be saved without photos, so the table now shows a placeholder, as the Categories page and dashboard already did. Found by the browser check.

**Test results:**

| Suite | Result |
|---|---|
| Admin emulator suite (new, in the repository; real dashboard code, rules enforced) | **12 of 12** groups (about 100 checks): catalogue import; products create, edit (stock change recorded), duplicate, archive, delete, duplicate SKU and invalid sale price refused; bulk feature, unfeature and price change (retail +10% with the sale ratio kept, wholesale on a retail product refused, 0% refused); categories create, edit, reorder, delete; inventory add, remove, set, never below zero, threshold, history; orders status flow, skipped step refused, cancellation restocks exactly once; rules refuse direct order creation and order edits; customers wholesale approval, block and unblock; banners, coupons (duplicate refused, on/off), homepage, enquiries; settings save, persist, invalid VAT refused; roles (product manager can't reach orders or settings or delete; order manager can't edit products or settings; a customer has no admin access and can't make themselves admin, checked in the dashboard and directly against the rules); team roles and audit log |
| Real browser (Microsoft Edge, headless, dev server on the emulators) | **17 of 17**: admin sign-in; bulk *Change prices* end to end (preview AED 10.00 → 11.00, saved in Firestore, unselected products untouched, out-of-range value keeps the button off); the dialog and toolbar on a phone; **all 14 admin pages at 1440, 1024, 768 and 390px** with no error messages, no console errors and no sideways scrolling |
| Backend tests | **56 of 56** (5 new for bulk pricing) |
| Frontend unit tests | **11 of 11** |
| Lint and production build | Clean; passes |

**Not verified:** physical phones and tablets; Safari and Firefox; Google sign-in; Claude's own browser extension (not connected, so the headless Edge check stood in). The order server's stock deduction at checkout was verified in Phase B and not re-run here, because the order server needs Blaze in production.

**Local only.** Everything in Phase F is in the working copy, verified locally, not committed, not deployed. The production site is unchanged.

### Phase G: email notifications and PDF invoices (15 December 2026; not committed or deployed)

**Starting point.** There was no email code. "Invoice (PDF)" in the order panel was a browser print of the order, without an invoice number. Password reset already used Firebase Authentication and is kept as it is.

**What was built** (all on the existing Express order server):

| Part | What it does |
|---|---|
| Email templates (`backend/lib/email/templates.js`) | 14 emails: welcome; order confirmation; new order (staff); order confirmed, processing, packed, shipped (with courier and tracking link), delivered, delivery failed, cancelled, returned; invoice (PDF attached); enquiry (staff); wholesale approved or rejected. Table-based HTML with inline styles, one 600px column that narrows on phones, the logo, store contact details and links, and a plain-text version of each. Every value is escaped. |
| Email queue (`backend/lib/email/queue.js`) | Every email is first saved in `emails/{id}`, with the id derived from what it's about (for example `order-IP123-status-shipped`) and created only once, so a retried checkout or a repeated status change never sends twice. Status: Pending, Sent or Failed, with the error. Failed emails are retried after 1, 5, 30 and 120 minutes, up to 5 attempts, whenever staff update an order or open the email history. Staff can retry any one at any time. A failed email never fails the order, status change or approval that caused it. |
| Email providers (`backend/lib/email/transports.js`) | `outbox` (development default) writes each email and its attachments to `backend/.data/outbox/` and sends nothing. `brevo` and `resend` use the providers' HTTP APIs. `none` (production default) sends nothing until a provider is configured. Keys come only from environment variables or Firebase secrets, never from the database or the browser, and the dashboard shows only the provider name and whether it can send. `EMAIL_REDIRECT_TO` sends every email to one test inbox. |
| Invoices and credit notes (`backend/lib/invoice.js`) | Server-side A4 PDF (pdfkit). It shows: logo; seller name, address, phone, email, website, TRN and trade licence (when set); invoice number; date of issue and date of supply; order reference; bill-to (the approved business address for wholesale customers) and delivery address; each line's description, SKU, quantity, unit price and VAT rate; subtotal; coupon discount; delivery; taxable amount; VAT; total; payment method and status. The document is titled "Tax Invoice" when a TRN is set, otherwise "Invoice" with a note saying why. |
| Numbering and records | Sequential, unique numbers (`INV-000001`, `CN-000001`; the prefix is set in Settings) from a counter advanced in the same Firestore transaction that saves the invoice. Each invoice is saved once in `invoices/{number}` as a frozen copy of the stored order and the seller details at the time. It is never recalculated from current prices, and resends and downloads redraw the identical document. |
| Tax point | The invoice is issued and emailed when the order is delivered or marked paid, whichever comes first. A paid bank transfer is invoiced at payment. Staff can issue it earlier once the order is confirmed. A cancelled or returned order that was invoiced gets a credit note for the full amount, attached to the cancellation email; the invoice itself is kept. |
| Admin dashboard | The order panel has a new "Invoice and emails" card: Download, Print and Resend for the invoice and credit note; "Issue invoice now"; and the order's email history with status, attempts, errors and Retry. Status toasts now say whether the customer was emailed and which invoice was issued. **Settings → Emails & invoices**: provider status; invoice company details (registered name, address, TRN, trade licence, website, prefixes, footer note); sender name, reply-to and staff notification addresses; on/off per template; previews of every template at desktop and phone widths and as plain text; a sample invoice PDF; and the full email history with a status filter and "Retry due". The old print is renamed "Order summary". |
| Customer account | My orders shows the invoice and credit note numbers, with "Download PDF". The server checks that the order belongs to the signed-in customer; another customer's order answers "not found". |
| Triggers | Checkout sends the confirmation and staff emails. A wholesale, contact or customization enquiry notifies staff, but a newsletter sign-up does not. Sign-up and first-time Google sign-in send the welcome email once per account. After the dashboard saves a status, payment or wholesale decision in Firestore, it asks the server to follow up; if the server can't be reached, the change is still saved and the toast says no email was sent. |
| Security | `emails`, `invoices`, `counters` and `privateSettings` are server-only: the existing catch-all rule denies every browser, admins included (now tested). Viewing invoices and emails needs `orders.read`; issuing, resending and retrying need `orders.write`; email and invoice settings and previews are admin-only (`settings.read` / `settings.write`); wholesale emails need `customers.write`. |

**Bug found and fixed:** a product saved without a photo made every storefront image (cards, search, cart, checkout, category menu) render `<img src="">`. React warns about this, and the browser re-requests the page. `imageUrl()` now returns a neutral placeholder (`/product-placeholder.svg`). Found by the browser check.

**UAE invoicing.** The layout follows the Federal Tax Authority's tax-invoice contents (Executive Regulation, Article 59), using only details stored on the order or entered by the owner. **No company registration details or TRN were invented: all are blank until the owner fills them in** (Settings → Emails & invoices). Before taking real orders:
- Enter the registered legal name, address and trade licence number, and the TRN if the business is VAT-registered. Without a TRN the store is still set to charge 5% VAT (Settings → Store), which an unregistered business must not do. Confirm the registration status and set VAT to match.
- Have an accountant confirm the format. It doesn't show a VAT amount per line (each line shows its rate, and the totals show the VAT, so the stored order's rounding is kept), and it prints only Latin characters (Arabic names would show as "?").
- Credit notes cover the full invoice. Partial refunds or returns aren't supported yet.

**Email provider recommendation: Brevo,** free plan. Pricing below is from third-party summaries in December 2026; confirm it on the providers' pricing pages before signing up.

| | Brevo | Resend | SMTP (e.g. a mailbox provider) |
|---|---|---|---|
| Free plan | 300 emails a day, no time limit, transactional email through the API included ([dreamlit.ai](https://dreamlit.ai/blog/brevo-review), [mailflowauthority.com](https://mailflowauthority.com/esp-reviews/brevo-transactional-review)) | 3,000 a month, at most 100 a day ([devshot.co](https://devshot.co/blog/resend-pricing), [email-sdk.dev](https://email-sdk.dev/blog/resend-pricing)) | Depends on the mailbox; usually low daily limits and not meant for bulk sending |
| First paid tier | From about $9 a month for 5,000 emails ([enrichlabs.ai](https://www.enrichlabs.ai/blog/brevo-pricing)) | Pro, $20 a month for 50,000 ([devshot.co](https://devshot.co/blog/resend-pricing)) | Mailbox subscription |
| Fit | An order produces about 8 emails, so the free plan covers about 35 orders a day | About 12 orders a day on the free plan | Needs the extra `nodemailer` package; not built |

Brevo's higher daily limit gives the most room without paying. Both are built in, so switching is a one-line setting. **Set-up (free, but the server needs Blaze to run):**
1. Create a Brevo account (free).
2. Verify the domain `idealpackstore.com`: add Brevo's SPF and DKIM records, plus a DMARC record, in the domain's DNS.
3. Set `EMAIL_PROVIDER=brevo`, `EMAIL_FROM="Ideal Pack <orders@idealpackstore.com>"`, and the API key as a Firebase secret (`firebase functions:secrets:set BREVO_API_KEY`).
4. Test first with `EMAIL_REDIRECT_TO` set to your own inbox.

The free plan may add Brevo branding; check this in the dashboard after sign-up. No account was created and nothing was purchased.

**Test results (all local; nothing sent):**

| Suite | Result |
|---|---|
| Backend unit and API tests (`npm test`) | **81 of 81** (25 new): every template renders HTML and plain text with values escaped; invoice amounts copied from the stored order (retail, wholesale, coupon, VAT included and added on top), and unchanged by a later price change; PDF contents (number, TRN, licence, lines, totals); sequential numbers with 6 concurrent issues; one invoice per order; status emails, invoice at delivery, credit note on return; no invoice for an order cancelled before invoicing; bank transfer invoiced at payment; duplicate prevention; a failed email retried after its wait and never resent once sent; automatic retries stopping at 5; a later staff update retrying due emails; switched-off templates; welcome once per account; wholesale decision emails; staff enquiry notification; nothing for newsletter sign-ups; settings validation; provider choice and redirect, with the key never shown; through the real server, an order sending exactly 2 emails and a retried checkout none; a failed email not failing the order |
| Checkout → order → invoice totals | **4 of 4** cases: the website's checkout total, the server's saved order and the invoice agree on subtotal, discount, delivery, VAT and total (retail; 10% coupon with VAT on top; wholesale tier price with a fixed coupon and free delivery; mixed retail and wholesale) |
| Backend emulator suite (new, `backend/npm run test:emulator`; Firestore driver, real sign-in tokens, `demo-` project) | **9 of 9**: order emails on Firestore; status emails then the invoice at delivery through the admin API; a repeated notify sending nothing; customers downloading only their own invoice (another customer gets 404, signed out gets 401); staff access by role (admin and order manager yes; product manager and customers no); settings admin-only with the key never shown; 5 concurrent invoice requests getting 5 consecutive numbers in Firestore transactions; credit note on cancellation with the PDF attached and downloadable by the customer; wholesale email admin-only; staff retry of a failed email |
| Frontend emulator suite | **13 of 13**: one new test proves emails, invoices, counters and private settings can't be read or written from any browser, admins included |
| Real browser (headless Edge, dashboard and order server on the emulators) | **22 of 22**: invoice card and email history in the order panel; each status change emailing the customer; delivery issuing INV-000001; all 8 emails sent; Download, Print and Resend; nothing sent (9 files in the outbox); Emails & invoices tab (test-mode notice, TRN warning, a preview in a sandboxed frame, history, invalid TRN refused, fits a 390px phone); the customer seeing and downloading their invoice; no console errors |
| Email layout (headless Edge) | **28 of 28**: all 14 emails at 600px and 375px with no sideways scrolling |
| Frontend unit tests, lint, production build | 11 of 11; clean; passes |

Sample PDFs from the emulator orders (invoices `INV-000001` and `EMU-000002`–`EMU-000006`, credit note `CN-000001`) were generated with `SAMPLE_PDF_DIR=<folder> npm run test:emulator` and reviewed.

**Not verified:**
- Sending through a real provider, and deliverability (no account was created, as instructed).
- How the emails look in Outlook, Gmail and Apple Mail. They use the table and inline-style layout these clients support, but only Chromium rendered them.
- Arabic text in PDFs.
- The emulator email tests ran the order server's Express admin API. The dashboard's own follow-up call to the server was checked in the browser test.

**Local only:** nothing in Phase G is live. Like checkout, every email and invoice feature needs the order server, which needs Blaze.

### Phase H: security audit, fixes and final end-to-end testing (Step 12; 15 December 2026; not committed or deployed)

Full details: **SECURITY_REPORT.md**. Launch steps: **LAUNCH_CHECKLIST.md**. Phase G (emails and invoices) is in the same working copy, still uncommitted.

**Vulnerabilities found and fixed** (all verified locally; nothing deployed):

| # | Vulnerability | Severity | Fix |
|---|---|---|---|
| S1 | Rate limits bypassed with a forged `X-Forwarded-For` | High | The client address comes from a fixed number of trusted proxy hops (`TRUST_PROXY_HOPS`, 2 behind Hosting), not Express `trust proxy`. **The hop count must be confirmed live (launch blocker).** |
| S2 | Rate limits only per server instance | High | Counters shared in Firestore (`rateLimits`), updated in transactions; falls back to each instance's own count if Firestore fails |
| S3 | Dependencies: frontend 2 critical and 4 high, backend 1 critical, plus moderates | High | `npm audit fix`; `firebase-admin` 12 → 14.6.0, with `firebaseConfig.js` moved to the modular API. **0 known vulnerabilities in both projects.** |
| S4 | First-admin rule pinned to one account ID | Medium | Rule and dashboard code removed; recovery through `set-role.js` or the console. Confirm the owner's admin record before deploying the rules. |
| S5 | Blocked customers ordering as guests with a Gmail variant or the same phone | Medium | Matched by normalised email and phone; documented that different identities can't be linked |
| S6 | No per-sender or store-wide limits | Medium | Orders: 10 per hour per email and per phone, 300 per 10 minutes store-wide. Enquiries: 5 per hour per sender, 120 per 10 minutes store-wide. |
| S7 | App Check off | Medium | Prepared, off by default: site key on the website; `APPCHECK_MODE` off, monitor or enforce on the server; staged rollout in the checklist |
| S8 | Order managers could set any stock | Low | The rule allows increases only |
| S9 | Few API security headers | Low | CSP `default-src 'none'`, frame denial, `nosniff`, no-referrer, CORP, COOP, HSTS, `no-store` |
| S10 | Email records kept forever | Low | Admin purge: 365 days by default, at least 30; invoices are kept |
| S11 | `node_modules` committed in old commits | Info | No secrets in it; history size only |

**Reviewed and sound** (details in SECURITY_REPORT.md section 3):
- Firestore rules for every collection; server-only collections are closed to every browser
- Storage rules
- the server checks sign-in tokens and roles on every admin route, and order ownership on customer routes
- validation and 1 MB body limits
- generic error messages
- CORS
- CSRF doesn't apply (bearer tokens, not cookies)
- no injection routes
- XSS escaping
- server-side prices, stock, coupons and VAT
- atomic stock and coupon use
- idempotent orders
- payment changes only with proof
- no secrets in the repository or its history
- `.gitignore`
- browser and server logs

**Functional bugs found by the end-to-end tests, and fixed:**
1. **Checkout ignored a signed-in customer's details.** Name, email and phone stayed empty although the account has them. They're now filled in from the account and stay editable, and the WhatsApp fallback and coupon check use the same values.
2. **"Use my shop details" at checkout read the old profile layout.** It appeared for every signed-in customer with " · ," and clicking it cleared the emirate. It now appears only when the account has shop details, and fills them in correctly.
3. **Signing out from My account landed on the sign-in page,** not the store. The page's own "signed out → sign in" redirect raced the navigation. It now leaves the page first.
4. **The wholesale page said "Cartons of up to 0 pieces".** It now also uses the admin's units-per-carton, and shows neutral wording when no size is known.
5. **firebase-admin 14 dropped the API the server used,** so it would have silently fallen back to local mode. Moved to the modular API (see S3).
6. **The emulator test stand-in lacked the new App Check export.** Fixed. This is the test set-up, not the site.

**Test results (final run, after all fixes):**

| Suite | Tests | Pass | Fail | Skipped |
|---|---|---|---|---|
| Frontend lint | – | clean | – | – |
| Frontend unit tests | 11 | 11 | 0 | 0 |
| Frontend emulator suite (admin CRUD; Firestore and Storage rules; roles) | 17 | 17 | 0 | 0 |
| Backend unit and API tests (orders, coupons, totals, wholesale, admin, emails, invoices, **16 security regression tests**) | 98 | 98 | 0 | 0 |
| Backend emulator suite (Firestore driver, real tokens: emails, invoices, roles, shared rate limits, stock race, backup and restore) | 14 | 13 | 0 | 1 (optional sample-PDF export) |
| Production build | – | passes | – | – |
| npm audit (frontend, backend) | – | 0 / 0 vulnerabilities | – | – |

Browser end-to-end checks (headless; dev server and order server on the emulators; all after the fixes):

| Check | Result |
|---|---|
| Customer journey (Edge) | **33 of 33**: home; keyboard skip link; search; category; product page; wishlist; cart; coupon checked by the server; guest checkout, with the saved total equal to the shown total (AED 109.27 with a 10.47 discount); confirmation and staff emails; registration and welcome email; sign-out; wrong password refused; sign-in; prefilled signed-in checkout; order history showing only the customer's own orders; invoice at delivery and download; newsletter; wholesale enquiry and staff email; password reset sent by Firebase Auth; 12 pages at 390px; no console errors; no failed requests |
| Admin (Edge) | **17 of 17**: sign-in; bulk price change end to end; all 14 admin pages at 1440, 1024, 768 and 390px with no errors or sideways scrolling |
| Storefront redesign (Edge) | **18 of 18**: full-screen sign-in and sign-up, account, header avatar, category menu (desktop and phone) |
| Emails and invoices (Edge) | **22 of 22**: invoice card, status emails, invoice at delivery, resend, settings, previews, customer download |
| Firefox 162 (WebDriver BiDi, production build) | **16 of 16**: 8 pages at 1366px and 390px, rendered, no sideways scrolling, no console errors |

**Not tested:**
- Safari: no macOS here.
- Physical phones and tablets: none connected. Phone and tablet sizes were emulated.
- Chrome separately: it's installed and uses the same engine as Edge.
- Real Google sign-in, real App Check tokens and a real email provider.
- The live rate-limit hop count.

These are listed in LAUNCH_CHECKLIST.md.

**Backup and recovery:** `backend/scripts/backup.js` exports and restores Firestore collections as JSON through the Admin SDK. It works on Spark with a service account key. Safety:
- it refuses folders inside the repository
- it checksums every file
- a restore needs the project id repeated
- restoring to production needs `ALLOW_PRODUCTION_RESTORE=yes`

Tested on the emulator: export, damage, restore and exact comparison; a partial restore; a damaged file refused; a folder in the repository refused. Production options and costs (managed exports, point-in-time recovery; Blaze) are in LAUNCH_CHECKLIST.md, section 13.

**Not production-ready yet.** The code-level issues are fixed, but these remain open:
- the launch blockers below
- the order server isn't deployed (needs Blaze)
- invoice company and VAT details aren't entered
- no email provider is set up

### Security issues (current)

Updated in Phase H; full list and severities in SECURITY_REPORT.md.

**Fixed locally (Phase H):**
- the `X-Forwarded-For` rate-limit bypass (code fixed; live check still needed, blocker 1)
- per-instance rate limits
- critical and high dependency vulnerabilities
- the first-admin rule (removed)
- blocked-customer email and phone variants
- per-sender and store-wide limits
- order-manager stock decreases
- API security headers
- email record retention

**Launch blockers:**
1. **Confirm `TRUST_PROXY_HOPS` with a live request** (LAUNCH_CHECKLIST.md, step 4). Until then the rate-limit fix is unverified in production.
2. **Deploy the new `firestore.rules` and `storage.rules`,** after confirming the owner's `admins/{uid}` record exists. Production still has the old first-admin rule.
3. **Email provider key in Secret Manager, plus SPF, DKIM and DMARC,** before any real email is sent.
4. **The final live checkout test** (LAUNCH_CHECKLIST.md, step 15).

**Remaining risks (not blockers):**
- App Check is not enforced; staged rollout after launch.
- Direct calls to the function's own URL can still choose their rate-limit key. The per-sender and store-wide caps limit the effect.
- Different identities can't be linked to a blocked customer. Requiring sign-in for online orders is the business option.
- Staff writes aren't validated field by field in the rules.
- The web API key's restrictions and Auth email-enumeration protection are console settings still to set.
- Google sign-in hasn't been tested against the real provider.

### Features that need Blaze or Firebase Storage

| Needs | Features |
|---|---|
| **Blaze:** the order server (Cloud Functions) | Saving orders; stock reservation; coupons at checkout; order history and tracking for customers; wholesale buying; wholesale enquiry and newsletter forms; server-side minimum order and blocked-customer checks; the rate-limit fix; **all email notifications, the email queue and retries, PDF invoices and credit notes, invoice downloads, Emails & invoices settings and previews** (Phase G) |
| **A free email provider account (Brevo recommended) plus domain DNS records** | Actually sending emails (Phase G); free plan, no purchase |
| **Blaze:** Firebase Storage (new buckets need Blaze) | Image uploads for products, categories, banners and the logo; moving images off `idealpackstore.com` |
| **A server with Admin SDK credentials** | Disabling customer sign-ins from the dashboard; listing sign-in accounts that never made a profile or an order |
| **Free (Spark)** | Everything else already live: the admin dashboard, rules, accounts, wholesale approval, store settings |

### Missing functionality (not built yet)
Card payments; cart and wishlist saved to the account; newsletter unsubscribe handling (list and export only); pre-rendering for SEO; partial credit notes (partial refunds and returns); a scheduled email-retry job (retries now run during staff activity); Arabic text in PDF invoices.

### Updated status (changes from section 1)

| # | Area | Status now |
|---|---|---|
| 8 | Customer authentication | Completed and verified on emulators; **live**: profile, addresses and wholesale requests (rules and website deployed) |
| 9 | Cart and wishlist | Completed (per device); not linked to the account |
| 10 | Checkout | Completed and verified on emulators; production needs the order server (Blaze) |
| 11 | Order management | Completed and verified on emulators, including stock and status flow |
| 12 | Coupons and discounts | Completed and verified on emulators (Phase D); production needs the order server (Blaze) |
| 13 | Wholesale | Approval workflow verified on emulators and **live** in the admin; buying and the enquiry form need the order server in production |

### What is live and what is only verified locally

| Feature | Live on idealpack-store.web.app | Verified on emulators only |
|---|---|---|
| Account profile, addresses, wholesale request, admin approval | Yes | |
| Admin dashboard, rules for customers and orders | Yes | |
| Checkout saving orders, stock, coupons, order history | No (WhatsApp fallback) | Yes |
| Coupon per-customer limits, usage history, on/off switch, new messages | No | Yes |
| Phase E: minimum order, business hours, customer blocking (committed `563acf1`) | No | Yes |
| Phase F: bulk price change, Unfeature button, photo placeholder, emulator test suite (committed `0907f7f`) | No | Yes |
| Phase G: emails, email queue, PDF invoices and credit notes, invoice downloads, Emails & invoices settings | No | Yes |
| Phase H: security fixes (rate limits, rules, headers, App Check groundwork, dependencies), checkout prefill and sign-out fixes, backup script | No | Yes |

### Remaining tasks (final deployment instructions)

The full ordered procedure, with commands and checks, is in **LAUNCH_CHECKLIST.md**. In short:

1. **Approve and commit** Phases G and H (still in the working copy), then push.
2. **Owner and accountant:**
   - enter the invoice company details, plus the TRN only if VAT-registered
   - set VAT to match the registration
   - approve the invoice format
3. **Budget alert, then Blaze.**
4. **Secrets and settings:** the provider key in Secret Manager; `NODE_ENV=production`, `TRUST_PROXY_HOPS=2`, `IP_DIAGNOSTICS=1` (temporary), `APPCHECK_MODE=off`.
5. **Deploy the functions.** Confirm the hop count with a live request (blocker), then turn the diagnostics off.
6. **Deploy the rules** (blocker), after confirming the owner's admin record exists. Add the `rateLimits.expiresAt` TTL policy.
7. **Deploy the website** with `VITE_API_URL=/`.
8. **Storage:** create it, deploy `storage.rules`, enable uploads. Migrating the 1,112 product images is a separate, approved task.
9. **Email:** Brevo (free), SPF, DKIM and DMARC, test with `EMAIL_REDIRECT_TO`, then live.
10. **Custom domain and SSL;** web API key referrer restrictions; Auth settings; Google sign-in test.
11. **Final live checkout test** (blocker); set the sales launch date.
12. **After launch:**
    - App Check rollout (monitor, then enforce)
    - scheduled email retries and purge
    - daily managed exports or point-in-time recovery
    - monitoring alerts
    - Search Console and analytics
    - card payments (requirements in LAUNCH_CHECKLIST.md, section 12)

---

## 1. Summary

The storefront, the admin dashboard and the Firebase security set-up are built and working. **The business flow is not yet complete in production, for one main reason: the order server (Express backend) is not deployed.** Because of that, the live site cannot:

- save an order to the database (checkout falls back to WhatsApp);
- send a wholesale enquiry, contact message or newsletter sign-up to the database;
- save a customer's business details, so **no customer can unlock wholesale buying**;
- validate coupon codes.

The second gap is **Firebase Storage**, which has not been created, so product, category and banner images **cannot be uploaded** from the admin. All product images are still loaded from the old shop's domain (`idealpackstore.com`).

**Production data today:** 377 products and 12 categories (real catalogue); 0 orders, 0 customers, 0 enquiries, 0 coupons, 0 banners; 1 admin; no store settings saved yet.

### Status overview

| # | Area | Status |
|---|---|---|
| 1 | Frontend pages and functionality | Completed and verified (build); in-browser behaviour **not verified** |
| 2 | Mobile and desktop responsiveness | **Not verified** (no browser access during audit) |
| 3 | Firebase configuration and database | Partially completed: Auth and Firestore verified; Storage **not implemented** |
| 4 | Admin login and authentication | Completed and verified |
| 5 | Admin dashboard | Completed; verified by tests and code; clicks **not verified** |
| 6 | Product and category management | Partially completed: create, edit and delete work; image upload **broken** |
| 7 | Inventory and stock | Completed; not exercised on live data |
| 8 | Customer authentication | Partially completed: sign-in works; account details **broken** in production |
| 9 | Cart and wishlist | Completed (stored in the browser) |
| 10 | Checkout | **Broken** in production (WhatsApp fallback only) |
| 11 | Order management | Completed in the admin; no order can reach it yet |
| 12 | Payment integration | **Not implemented** (offline methods only) |
| 13 | Wholesale enquiry system | **Broken** in production |
| 14 | Security rules and protected routes | Completed and verified, with 4 improvements recommended |
| 15 | SEO and performance | Partially completed |

---

## 2. Tests that were run

| Check | Result | Evidence |
|---|---|---|
| ESLint on `frontend/src` | **Pass**, 0 errors, 0 warnings | `npx eslint src` |
| Production build (Vite) | **Pass**, built in 2.3 s | `vite build` to a temporary folder |
| Backend tests (`node --test`) | **Pass**, 26 of 26 | Orders, pricing, wholesale tiers, coupons, roles, validation, local store transactions, order and payment rules, and a check that `firestore.rules` matches the dashboard's rules |
| Live pages | **Pass**, every route answers 200 | `/`, `/shop`, `/wholesale`, `/cart`, `/checkout`, `/account`, `/login`, `/admin`, `/admin/login` |
| Live security headers | **Pass** | CSP, HSTS (preload), `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy, Permissions-Policy |
| Live caching | **Pass** | HTML `no-cache`; built JS and CSS `max-age=31536000, immutable` |
| Firestore: public reads | **Pass** | Query for active products returns 377; categories return 12 |
| Firestore: private data without sign-in | **Pass**, refused (403) | `orders`, `customers`, `admins` |
| Firebase Storage bucket | **Fail**, 404 | Neither `idealpack-store.firebasestorage.app` nor `idealpack-store.appspot.com` exists |
| Local backend (read-only calls) | **Pass** | `/api/health` 200; `/api/storefront` 200; unknown coupon refused; empty order refused (400); admin API without a token refused (401) |
| Secrets in Git | **Pass** | No `.env` or service-account file is tracked. The only key-like string in history is a placeholder, not the live key |
| Browser test (layout, clicks, console) | **Not run** | The Chrome extension was not connected |
| Firestore rules emulator tests | **Not run** | The emulator needs Java, which isn't installed |

Earlier in development the dashboard's sales calculations and the Excel export were also tested (8 checks, all passing); those tests aren't part of the project's test command yet.

---

## 3. Findings by area

### 3.1 Frontend pages and functionality

**Completed and verified (build); in-browser behaviour not verified.**

- 30 storefront routes (including the not-found page and legacy Shopify addresses such as `/products/…` and `/collections/…` that redirect to the new ones) and 15 admin routes. All build and lint cleanly.
- Pages: home, shop, categories, category, product, wholesale, retail, new arrivals, offers, food packaging, compare, FAQ, wishlist, cart, checkout, login, register, account, about, contact, privacy, terms, refund policy.
- The storefront reads products, categories, banners and settings from Firestore, with a browser cache and a fallback to the bundled catalogue (`frontend/src/data/products.json`) if Firestore is slow or unreachable.

**Note:** the bundled catalogue is a second copy of the products. If Firestore can't be reached, the store shows this copy, which doesn't include edits made in the admin.

### 3.2 Mobile and desktop responsiveness

**Not verified** in this audit: the browser could not be used.

Code evidence of responsive design: the storefront uses about 440 breakpoint classes (`sm:` 202, `lg:` 179, `md:` 33, `xl:` 20). It has a mobile menu, a mobile bottom navigation and responsive product grids, and earlier screenshot-driven fixes covered mobile. The admin has a slide-in menu below 1280 px and scrollable tables.

**Recommended:** a manual pass at 375 px, 768 px, 1024 px and 1440 px, or automated screenshots (see the roadmap).

### 3.3 Firebase configuration and database connection

**Partially completed.**

| Service | Status | Evidence |
|---|---|---|
| Authentication | Working | Admin sign-in works; Firebase answers "invalid credentials" correctly |
| Firestore | Working | Public reads succeed; private reads are refused; rules deployed |
| Storage | **Not implemented** | Bucket missing (404); `storage.rules` exists but was never deployed |
| Hosting | Working | Site live with security headers |
| App Check | **Not implemented** | Not configured anywhere in the code |

- Web configuration comes from `frontend/.env` (`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_APP_ID`, `VITE_SITE_URL`). **`VITE_API_URL` is empty**, which is the cause of the production gaps in sections 3.8, 3.10 and 3.13.
- `settings/site` doesn't exist yet. The store uses built-in defaults for contact details, delivery fee, VAT and payment methods, and no sales launch date is set.
- The backend has no service-account key (`backend/serviceAccountKey.json` missing). Locally it stores data in `backend/.data`, not Firestore.

### 3.4 Admin login and authentication

**Completed and verified.**

- Email and password through Firebase Auth. Wrong credentials show "Invalid username or password".
- Sessions are kept **in memory only**: a refresh or new tab asks for the password again. Sessions restored from the browser are refused and signed out.
- Access requires an active record in `admins/{uid}` with a valid role (admin, product manager, order manager). An email address alone never grants access.
- Every `/admin/*` address goes through the same guard; signed-out visitors are sent to the login page.
- Log out is in the profile menu and the mobile menu.
- The store owner's sign-in and dashboard access were confirmed earlier through the owner's own screenshots.

### 3.5 Admin dashboard

**Completed; verified by tests and code review; clicking through every page was not verified in this audit.**

- 15 pages: Dashboard, Retail products, Wholesale products, Categories, Inventory, Orders, Payments, Shipping, Customers, Enquiries, Offers & coupons, Banners & homepage, Reports, Settings, Login.
- All figures are calculated from Firestore. No demo data, sample orders or hardcoded figures were found (searched for demo, dummy, mock, sample, fake and random-number generation).
- Sales figures respect a "sales launch date" and leave out orders marked as tests.
- Exports in Excel (.xlsx), PDF (through the browser's "Save as PDF") and CSV.
- With today's empty data, every module shows zeros and "No sales data available".

### 3.6 Product and category management

**Partially completed.**

| Feature | Status |
|---|---|
| Add, edit, duplicate, archive, permanently delete products | Completed (Firestore, permission-checked, audit-logged) |
| Bulk actions, CSV import and export | Completed |
| SKU, variants, retail and sale price, wholesale price, tiers, MOQ, carton details | Completed (validated) |
| Categories (with parent categories) | Completed |
| Units sold, sales history, best- and least-selling | Completed |
| **Image upload** (products, categories, banners, logo) | **Broken**: Firebase Storage doesn't exist |
| Images of the existing catalogue | **Risk**: all 1,112 image links point to `idealpackstore.com` |

If the old shop at `idealpackstore.com` is closed or its files move, **every product photo on the new site breaks**.

### 3.7 Inventory and stock management

**Completed; not exercised on live data** (0 stock movements so far).

- Current stock, low-stock threshold per product, low-stock and out-of-stock alerts.
- Stock adjustment (set, add, remove) with a reason, saved together with a movement record.
- Movement history per product; inventory report and export.
- Checkout reserves stock and cancellations or returns put it back. This needs the order server.

### 3.8 Customer authentication

**Partially completed.**

| Feature | Status |
|---|---|
| Register, sign in, sign out, password reset (email and password) | Completed |
| "Continue with Google" | Wired in code; whether Google sign-in is switched on in the Firebase console is **not verified** |
| Account page: business details and wholesale access | **Broken in production**: it calls `/api/account` on the order server, which isn't deployed. Signed-in customers see "We couldn't load your account right now" |
| Register with business details | **Broken in production**: the account is created, but the shop details fail to save |

### 3.9 Cart and wishlist

**Completed** (behaviour in the browser not verified in this audit).

- Cart, wishlist, compare, recently viewed and view preferences are stored in the browser (`idealpack_cart`, `idealpack_wishlist`, `idealpack_compare`, `idealpack_recent`, `idealpack_view`).
- Retail and wholesale lines are kept separately, with MOQ and tier pricing for wholesale.
- **Limitation:** the cart and wishlist aren't linked to the customer's account, so they don't follow the customer to another device.

### 3.10 Checkout

**Broken in production** (works only as a WhatsApp fallback).

- The checkout form, validation, delivery fee and VAT display are complete.
- Placing an order calls `/api/orders`. With `VITE_API_URL` empty it fails at once, and the customer is offered **"Send order on WhatsApp"** with the order text filled in.
- So **no order is saved in Firestore, no stock is reserved, and the admin never sees the order.**
- The coupon box is hidden in production for the same reason.
- The server side is complete and tested: prices recalculated on the server, coupon checks, stock transactions, repeat-submit protection, rate limiting and payment methods following the admin settings.

### 3.11 Order management

**Completed in the admin; not reachable with real data yet.**

- Order list with search, filters by status, type and date, and an order detail panel (customer, items, address, totals).
- Status changes follow a fixed order: pending → confirmed → processing → packed → shipped → delivered, plus delivery failed, returned and cancelled.
- Tracking, payment recording, status history, printable or PDF invoice, and export.
- The same status and payment rules are enforced by Firestore's security rules and covered by tests.

### 3.12 Payment integration

**Not implemented** (offline payments only).

- Cash on delivery and bank transfer, each of which can be switched on or off in Settings.
- Payments are recorded by staff with proof: a bank transfer needs its reference; cash on delivery needs the order delivered or a receipt number. These rules are enforced in the dashboard and in the Firestore rules.
- There is **no card payment gateway**, no payment webhooks and no gateway reference IDs.
- Bank details entered in Settings aren't shown to customers or on invoices yet.

### 3.13 Wholesale enquiry system

**Broken in production.**

| Form | Production behaviour |
|---|---|
| Wholesale bulk enquiry (`/wholesale`) | Fails at once with "We couldn't send your enquiry right now…". **No WhatsApp fallback**: the enquiry is lost unless the customer phones or messages |
| Contact form | Fails, but offers a pre-filled WhatsApp message |
| Footer newsletter | Fails with an error message |
| Wholesale buying (business account) | Blocked: business details can't be saved (see 3.8) |

The admin Enquiries page is complete (statuses, notes, filters) but receives nothing until the order server is live.

### 3.14 Security rules and protected routes

**Completed and verified.**

- **Firestore rules:**
  - Public can read active products, categories, banners and settings only.
  - Orders, enquiries, customers, coupons, stock movements, the audit log and admin records are staff-only, by role.
  - Staff can change only the order fields they need, in a valid order, and can't mark a payment paid without proof.
  - Anything not listed is closed.
- **Site headers:** a strict content security policy (no inline scripts), HSTS with preload, clickjacking protection.
- **Admin routes:** in-memory sessions, a role check from Firestore, a permission per page.
- **Order server:** a CORS allow-list, a 1 MB request limit, per-route rate limits, token checks on admin and account routes, and prices calculated on the server.
- **Secrets:** `.env`, the service-account file and `backend/.data` are git-ignored; no secret is in Git.

**Recommended improvements:**

1. **Remove the first-admin set-up rule** (`firestore.rules` line 74). It pins the owner's account ID so it could create its own admin record once. The record now exists, so the rule is no longer needed. It's harmless while the record exists, but it would let that one account re-create its admin record if the record were deleted.
2. **Turn on Firebase App Check** for Firestore and Auth, to block scripted abuse of the public web key, such as mass sign-ups or heavy reads.
3. **Restrict the web API key** in Google Cloud to the site's domains. Whether this is already done was **not verified**.
4. **Product, banner and category writes by staff aren't checked field by field in the rules.** The dashboard validates them, but a staff account writing directly could save malformed data. This is low risk (staff are trusted), but it can be tightened.

### 3.15 SEO and website performance

**Partially completed.**

**What's in place:**
- Title, description, Open Graph tags, canonical URL and structured data (JSON-LD) set per page.
- `noindex` on cart, checkout, account, login, register, wishlist, compare and not-found pages.
- `robots.txt` blocks admin, cart, checkout and sign-in pages.
- `sitemap.xml` lists 403 URLs on the live domain.
- Long-term caching of built files; code split by page; the dashboard only loads for admin visitors.

| Issue | Impact |
|---|---|
| **Single-page app without pre-rendering.** Every address returns the same 2 KB HTML shell; titles, descriptions and content are added by JavaScript | Search engines that don't run JavaScript, and social-media link previews, see only the generic home title for every page |
| **Unknown addresses return 200 OK**, not 404 | The not-found page has `noindex`, which softens it, but crawlers still treat missing pages as real |
| **Images served from `idealpackstore.com`** | Out of your control, not resized or optimised for this site, and a single point of failure (see 3.6) |
| Largest script files: main bundle 230 KB (73 KB compressed), app 133 KB, animation library 135 KB, bundled catalogue 177 KB (33 KB compressed) | Acceptable, but the bundled catalogue and animation library are worth trimming for mobile users |
| Sitemap uses `idealpack-store.web.app` | Fine if that stays the main address; it must change if you move to your own domain |

Page speed (Lighthouse) was **not measured** in this audit.

---

## 4. Errors, missing features and risks

### Errors (broken in production)

1. Checkout doesn't save orders: WhatsApp fallback only (3.10).
2. Wholesale bulk enquiry fails with no fallback (3.13).
3. Newsletter sign-up fails (3.13).
4. Customer account page can't load business details; wholesale buying can't be unlocked (3.8).
5. Admin image upload fails because Storage doesn't exist (3.6).
6. Coupons can't be used at checkout (3.10).

### Missing features

1. Card payment gateway and payment webhooks (3.12).
2. Bank details shown to customers or on invoices (3.12).
3. Cart and wishlist saved to the customer's account (3.9).
4. Pre-rendering for search engines and link previews (3.15).
5. Order emails to customers and to staff. No email sending exists in the project.
6. Automated browser tests, Firestore rules tests and CI.

### Risks

1. Product images depend on the old shop's domain (3.6, 3.15).
2. The first-admin rule is still present (3.14).
3. App Check isn't enabled; API key restrictions aren't verified (3.14).
4. The bundled catalogue fallback can show stale products if Firestore is unreachable (3.1).

### Mock or placeholder data

- **None in production paths.** The only placeholder content is three testimonial entries in `frontend/src/data/site.js`, marked `placeholder: true`. They're shown in development only and aren't currently used on any page.

### Incomplete database connections

| Data | Written by | Production status |
|---|---|---|
| Orders | Order server | Not connected (server not deployed) |
| Enquiries and newsletter | Order server | Not connected |
| Customer business profiles | Order server | Not connected |
| Coupon checks | Order server | Not connected |
| Images | Firebase Storage | Not connected (Storage missing) |
| Store settings | Admin → `settings/site` | Connected, but never saved yet |

### Housekeeping (no action needed for the site)

- The project root also holds research and scraping scripts (`*.py`, `scraped/`, `_backup/`, `audit-evidence/`) and two older reports (`ECOMMERCE_AUDIT_REPORT.md`, `FINAL_AUDIT_REPORT.md`). Consider moving them out of the app repository or archiving them.
- The redesign branch `redesign-retail-wholesale` hasn't been merged into `main`.

---

## 5. Prioritised roadmap

### P0: needed before taking real orders

| # | Task | Fixes | Notes |
|---|---|---|---|
| 1 | **Deploy the order server** (for example Cloud Run or Cloud Functions) with a Firebase service account | Checkout, enquiries, newsletter, accounts, wholesale buying, coupons, stock | The code is ready. It needs the service account stored as a server secret (never in the frontend), `ALLOWED_ORIGINS` set to the site's address, `VITE_API_URL` set in `frontend/.env`, the server's address added to `connect-src` in `firebase.json`, then a rebuild |
| 2 | Test one real order end to end: place it, see it in the admin, move it to delivered, record the payment | Proves the core flow | Then set the **sales launch date** so this test order isn't counted |
| 3 | Add a WhatsApp fallback to the wholesale enquiry form | No lost enquiries in the meantime | Small change; the contact form already has one |

### P1: soon after launch

| # | Task | Fixes |
|---|---|---|
| 4 | Create Firebase Storage and deploy `storage.rules` | Image upload in the admin |
| 5 | Move product images from `idealpackstore.com` into Storage | Removes the dependency on the old shop |
| 6 | Save store settings once (contact details, delivery, VAT, payments, launch date) | Removes the reliance on defaults |
| 7 | Security: remove the first-admin rule, enable App Check, restrict the API key, confirm Google sign-in in the Firebase console | Section 3.14 |
| 8 | Order confirmation emails (customer and staff) | Customer trust and staff awareness |
| 9 | Show bank details after a bank-transfer order and on the invoice | Payment collection |

### P2: growth

| # | Task | Fixes |
|---|---|---|
| 10 | Card payment gateway (for example Network International, Telr or Stripe) with server-side webhooks that mark orders paid | Online payment |
| 11 | Pre-render product, category and home pages, and return real 404s | SEO and link previews |
| 12 | Image optimisation (resized and compressed images) and a lighter animation library on the storefront | Mobile speed |
| 13 | Automated tests: browser tests for checkout, account and admin; Firestore rules tests (needs Java for the emulator); CI on every push | Prevents regressions |
| 14 | Merge `redesign-retail-wholesale` into `main` | Release hygiene |

### P3: nice to have

15. Save cart and wishlist to the customer's account.
16. Genuine customer reviews, collected after delivery (never invented).
17. Archive the research scripts and old reports out of the repository.

---

## 6. Items not verified, and how to verify them

| Item | Why not verified | How to verify |
|---|---|---|
| Layout on phones, tablets and desktops | Browser not available | Manual check at 375, 768, 1024 and 1440 px, or automated screenshots |
| Clicking through every admin page | Needs the owner's password | Owner signs in and opens each page; or a test admin account |
| Google sign-in | Needs the Firebase console | Firebase console → Authentication → Sign-in method |
| API key restrictions | Needs Google Cloud console | APIs & Services → Credentials |
| Firestore rules in an emulator | Java not installed | Install Java, run `firebase emulators:start --only firestore` with rules tests |
| Page speed | Not measured | Lighthouse in Chrome DevTools on the live site |
| Full local checkout | Would write test orders to local data | Run once the order server is deployed (P0 item 2) |
