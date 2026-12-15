# Ideal Pack Store: Security Report

**Date:** 15 December 2026 (Step 12)  
**Scope:** the React storefront and admin dashboard, the Express order server (Cloud Functions), `firestore.rules`, `storage.rules`, `firebase.json`, the dependencies of both projects, and the git history of branch `redesign-retail-wholesale`.  
**Method:** code review, and tests on the local Firebase Emulators and in headless browsers. Nothing was deployed. No production setting or record was changed, no real email was sent, and no payment was processed. The Firebase project is still on the free Spark plan.

**Verdict: not ready for production yet.** Every issue found in code has been fixed and tested locally, but three things must be done during the production deployment before real orders are taken (see "Launch blockers"). In particular, the rate-limit fix depends on one value, the proxy hop count, that can only be confirmed on the live server.

---

## 1. Summary of findings

| # | Finding | Severity | Status |
|---|---|---|---|
| S1 | Rate limits could be bypassed with a forged `X-Forwarded-For` header | **High** | Fixed in code; hop count to confirm live (launch blocker) |
| S2 | Rate limits were per server instance (in memory), so up to 3× higher with 3 instances, and reset on every cold start | **High** | Fixed: counters shared in Firestore |
| S3 | Critical and high-severity vulnerabilities in dependencies (frontend: 2 critical, 4 high; backend: 1 critical) | **High** | Fixed: 0 known vulnerabilities in both projects |
| S4 | First-admin rule in `firestore.rules` pinned to one account ID | Medium | Fixed: rule removed, recovery path documented |
| S5 | A blocked customer could order as a guest with a dotted or `+tag` Gmail address or the same phone | Medium | Fixed: matched by normalised email and phone; limits per sender |
| S6 | No limits per sender or store-wide on orders and enquiries | Medium | Fixed |
| S7 | App Check not enabled | Medium | Prepared (off by default); rollout steps in LAUNCH_CHECKLIST.md |
| S8 | Order managers could set any stock number on a product | Low | Fixed: they can only increase stock |
| S9 | API responses had only `X-Content-Type-Options` | Low | Fixed: full security header set |
| S10 | Email records (recipients, subjects) kept indefinitely | Low | Fixed: retention purge (default 365 days, at least 30) |
| S11 | `backend/node_modules` was committed in the past (commits `9844f4d`, removed in `ad76a3d`) | Info | No secrets in it (checked); only history size |
| S12 | Staff writes to products, banners and categories, and inventory and audit entries, are not validated field by field in the rules | Low | Accepted: staff are trusted; documented |
| S13 | Customer address list entries are not validated individually in the rules (count ≤ 10, document ≤ 1 MB) | Low | Accepted; documented |
| S14 | Requests made directly to the function's own URL (not through Hosting) can still choose their rate-limit key | Low | Mitigated by per-sender and store-wide limits; documented |
| S15 | Web API key restrictions not verified | Low | Instructions in LAUNCH_CHECKLIST.md (console setting) |

Functional bugs found by the end-to-end tests (not security, fixed in the same step) are listed in AUDIT_REPORT.md, Phase H.

---

## 2. Fixed vulnerabilities in detail

### S1. Rate-limit bypass with a forged `X-Forwarded-For` header (High)

**What was wrong.** The order server set `trust proxy: true`, and Cloud Functions' own framework switches it on too. Express then takes the client address from the left-most `X-Forwarded-For` entry, which the client writes. A client could send a new made-up address with each request and never reach the limits on orders (10 per 10 minutes), coupons, enquiries, newsletter sign-ups or account calls.

**Fix** (`backend/lib/security.js`):
- **Where the address comes from:** the server works it out itself, from a fixed number of trusted proxies counted from the right (`TRUST_PROXY_HOPS`). It never uses Express's `trust proxy`, and sets it to `false`.
  - **0:** local development. The socket address is used and the header is ignored.
  - **1:** the function's own URL. Google's front end adds the client.
  - **2 (production default):** behind Firebase Hosting. Hosting adds the client, then the front end adds Hosting.
- **Comparing addresses:** IPv4-mapped IPv6 is treated as IPv4, ports are dropped, and IPv6 is grouped by /64, so rotating through one connection's IPv6 addresses gains nothing.
- **Unreadable entries:** they count as one shared "unknown" client, so they can't create fresh buckets.
- **Audit logs:** they record the same worked-out address.

**Regression tests:**
- `backend/tests/security.test.mjs` (9 tests): hop counting, forged entries ignored, the old behaviour shown for comparison, address normalisation, hop setting validation, window behaviour.
- `backend/tests/security-api.test.mjs`, through the real server with 2 hops: 12 orders from one client, each with a different forged left-most address. The first 10 succeed, the 11th and 12th get 429, and another real client is unaffected.
- `backend/tests/security-local.test.mjs`: with 0 hops, forged headers change nothing.

**Remaining:** the hop count of 2 follows how Firebase Hosting and Google's front end append addresses, but it must be confirmed with one live request (LAUNCH_CHECKLIST.md, step 4). If it's wrong in one direction, all customers share one counter and limits trigger too early. In the other direction, the bypass returns. **Launch blocker until confirmed.**

### S2. Limits counted per instance (High)

**What was wrong.** Counters lived in each server instance's memory. With up to 3 instances, the effective limit was up to 3× higher, and every cold start reset it.

**Fix.** When the server runs on Firestore, counters are stored in `rateLimits/{hash}` and updated in a transaction. A hash of the rule, the key and the time window names each counter, so no IP address is stored. If Firestore can't be reached, the instance's own count still applies, so a database problem neither blocks everyone nor removes the limit.

**Tests** (backend emulator suite):
- two separate limiters, standing in for two instances, share one count: the 6th request is refused even though each limiter saw only 3
- 8 concurrent hits against a limit of 5 allow exactly 5

**Cost:** one Firestore transaction per limited request. Set a TTL policy on `rateLimits.expiresAt` so old counters are deleted for free (LAUNCH_CHECKLIST.md).

### S3. Dependency vulnerabilities (High)

| Project | Before | After | How |
|---|---|---|---|
| Frontend | 2 critical (`cross-spawn` command injection on Windows, `websocket-driver` DoS), 4 high (`firebase`/`@firebase/firestore`/`@grpc/grpc-js` certificate check and error disclosure), 3 moderate (`eslint`, `minimatch`, `@eslint/config-array`) | **0** | `npm audit fix` (no forced upgrades) |
| Backend | 1 critical (`websocket-driver`), 9 moderate (`uuid` bounds check via `firebase-admin` 12, `fast-xml-parser` ReDoS, `gaxios`), 1 low (`node-forge`) | **0** | `npm audit fix`, then `firebase-admin` 12 → 14.6.0 |

`firebase-admin` 13+ removed the older `admin.auth()` / `admin.firestore()` API. `backend/firebaseConfig.js` now uses the modular API and still offers the same `admin.*()` calls to the rest of the code. Without this, the server would silently have fallen back to local mode. It was found because the emulator suite failed, while the file-store unit tests didn't notice. All backend tests, including the emulator suite with real sign-in tokens, pass on 14.6.0. `firebase-functions` 7.4.0 supports firebase-admin 14.

Several of the fixed packages are development tools only (`eslint`, `cross-spawn`, `minimatch`) and never reach the website.

### S4. First-admin rule (Medium)

**What was wrong.** `firestore.rules` let one hard-coded account ID create its own admin record if it had none. That's harmless while the record exists, but it puts a permanent privilege path in the rules for that account. If the record were ever deleted, it would grant admin again to whoever controls that account.

**Fix:**
- The rule is removed, along with the dashboard code that tried to use it.
- Admins are added by an admin (Settings → Team).
- The first or a recovery admin is set up on the server with `node backend/scripts/set-role.js <email> admin` (service account key; works on Spark), or by creating `admins/{uid}` in the Firebase console.

**Test:** an account with the old pinned ID can't create its own admin record (frontend emulator suite).

**Before deploying these rules:** confirm in the Firebase console that `admins/{owner uid}` exists with role `admin`. Otherwise the owner would need the script or the console to get back in. Nothing is locked out for existing admins.

### S5. Blocked customers ordering as guests (Medium)

**What was wrong.** A blocked account's own email was refused, but the same inbox written differently (`First.Last+x@gmail.com`) or the same phone number was not.

**Fix:**
- At checkout, the server compares the order's normalised email with every blocked profile. For Gmail, dots and `+tags` are ignored.
- It does the same with the normalised UAE phone number (both the profile phone and the shop phone).

**Test:** a blocked customer's phone, or a Gmail variant of their address, is refused with 403.

**Known limit:** someone using a completely different email and phone can't be linked to a blocked account. Blocking is a deterrent, not identity checking. A stronger option is to require a signed-in, verified account for online orders, which is a business decision. The per-sender limits (S6) cap how much any one new identity can do.

### S6. Limits per sender and store-wide (Medium)

On top of the per-address limits:

| Form | Per email | Per phone | Whole store |
|---|---|---|---|
| Orders | 10 per hour | 10 per hour | 300 per 10 minutes |
| Enquiries and newsletter | 5 per hour | 5 per hour | 120 per 10 minutes |

A retried checkout with the same idempotency key returns the existing order before any limit is counted, so a customer's double-click never uses up their limit.

**Tests:**
- one email from 11 different addresses: the 11th order is refused
- enquiries from one address, and from one sender across many addresses: the 6th is refused

### S7. App Check (prepared, off)

- **Website:** App Check (reCAPTCHA v3) starts only when `VITE_APPCHECK_SITE_KEY` is set. Auth, Firestore and Storage then attach tokens automatically, and calls to the order server send `X-Firebase-AppCheck`.
- **Order server:** `APPCHECK_MODE` is `off` (default), `monitor` (verify and log, never refuse) or `enforce` (refuse without a valid token). `/api/health` stays open. CORS allows the header.
- **Tests:** off passes everything; monitor counts missing and invalid tokens but never refuses; enforce refuses missing and forged tokens and accepts valid ones; health is exempt. With no site key set, the website was tested end to end and behaves exactly as before.
- **Not tested:** real reCAPTCHA tokens, which need a site key and a deployed site. The rollout is in LAUNCH_CHECKLIST.md: key, then monitor, then a week of metrics, then enforce, per service.
- **CSP:** when App Check is switched on, the site's Content-Security-Policy must also allow `https://www.google.com` and `https://www.gstatic.com` in `script-src` and `frame-src` (in LAUNCH_CHECKLIST.md).

### S8. Order managers setting any stock (Low)

The rule let order managers change `stock`, so they can restock cancelled orders, but allowed any value. It now allows only a whole number that is not lower than the current stock.

**Test:** an increase works; setting stock to 0 or to text is refused.

### S9. API security headers (Low)

Every API response now has:
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: no-referrer`
- `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`
- `Cross-Origin-Resource-Policy: same-site`
- `Cross-Origin-Opener-Policy: same-origin`
- `Permissions-Policy`
- `Strict-Transport-Security`
- `Cache-Control: no-store`, unless a route sets its own

`X-Powered-By` is removed. The website's own headers (CSP, frame denial and others) were already set in `firebase.json`.

### S10. Email record retention (Low)

`POST /api/admin/emails/purge` (admins only) deletes email records older than the retention period: 365 days by default, never less than 30. Invoices are separate records and are kept.

**Test:** records older than the period are deleted, recent ones and invoices stay, and a period under 30 days is refused.

**Production:** run monthly, or add it to the scheduled function suggested for email retries.

---

## 3. Reviewed and found sound

**Firestore rules** (every collection; tested in the frontend emulator suite, 17 tests):
- **Products:** public read of active products only. Staff read drafts.
- **Orders:**
  - no browser can create or delete them
  - staff change only status, payment, tracking and history
  - the status flow can't skip steps
  - a payment is marked paid only with a reference, or on delivery for cash on delivery
  - online payment states can't be changed by staff at all
- **Customers:**
  - each customer reads and writes only their own profile
  - they can't change their email, `blocked`, the wholesale status or any role field
  - they can request wholesale but never approve it
  - only admins approve or block
- **Coupons, coupon usage, enquiries and newsletter, inventory history, audit log, team:** staff only, by role. The usage records can't be written by anyone, admins included.
- **Server-only:** `emails`, `invoices`, `counters`, `privateSettings` and `rateLimits` match nothing in the rules, so the catch-all denies every browser, admins included. This is tested for the first four.
- **Settings:** `settings/site` and `settings/homepage` are public by design: contact details, delivery fee, VAT, and the bank details shown for bank transfer.

**Storage rules** (tested on the Storage emulator):
- only staff can upload: product managers and admins for product, category and banner images, admins only for the logo
- only JPG, PNG and WebP under 5 MB; SVG is refused, because it can carry script
- only admins delete
- anyone can view store images
- everything else is closed

**Server endpoints:**
- **Admin routes:** every `/api/admin/*` route verifies the Firebase ID token (with revocation checks when the server has credentials) and the role, on the server.
- **Customer routes:** they verify the token and the order's owner, and answer "not found" for someone else's order or invoice.
- **Public forms:** they validate every field server-side (`lib/orders.js`, `lib/validate.js`).
- **Request size:** JSON bodies are limited to 1 MB (413 above), and image uploads to 6 MB.
- **Errors:** malformed JSON gets a plain 400 with no stack trace, and unexpected errors a generic 500. Details go only to server logs.
- **CORS:** only the store's own sites get CORS permission (tested).
- **CSRF:** not applicable. The API uses bearer tokens in the `Authorization` header, not cookies, and browsers can't add those cross-site. Public forms accept JSON only, from allowed origins.
- **Injection:** none possible. Firestore queries use fixed field names with values as parameters, and no input is passed to a shell or evaluated.
- **XSS:** React escapes all page output. The admin print view and every email template escape values explicitly (tested with a `<script>` name). PDFs are drawn as text.

**Checkout** (backend tests, emulator suite, browser journey):
- prices, stock, VAT, delivery and discounts are always worked out on the server; prices sent by the browser are ignored (tested)
- a total that no longer matches is refused, and the customer asked to review
- quantities must be whole numbers from 1 to the maximum
- wholesale lines need an approved business account, plus the minimum order quantity and tier prices
- coupons are checked again inside the order transaction: per-customer and total limits, expiry, channel
- an idempotency key makes a repeated submit return the same order
- stock comes off in the same transaction as the order: in the emulator race, 8 buyers for 3 units gave exactly 3 orders and stock 0
- cancellation restocks exactly once

**Email and invoices:**
- provider keys are read only from the environment (Firebase Secret Manager in production), never shown
- duplicate emails are prevented by record id
- automatic retries stop at 5
- invoice numbers are sequential in a transaction
- credit notes keep the invoice
- customers can download only their own invoices

All of this was tested in Phase G and is unchanged.

**Secrets:**
- No private key, service account file, `.env` file or provider key has ever been committed (all branches and history scanned).
- `.gitignore` covers `.env*` (except the examples), `serviceAccountKey.json`, `*-service-account*.json`, `*.pem`, `*.key` and logs.
- The Firebase web API key in the built website is a public identifier by design. Restrict it to the store's domains in Google Cloud (LAUNCH_CHECKLIST.md).
- Backups (`backend/scripts/backup.js`) refuse folders inside the repository.

**Browser logs:** the website logs only error objects and failed audit writes, and no tokens, passwords or customer details. Server logs carry order numbers and error messages, not customer emails or tokens.

**Authentication:**
- **Email and password:** handled by Firebase Auth, which protects sign-in itself.
- **Admin sessions:** kept in memory only, so a reload asks to sign in again. A customer session saved in the browser is never trusted by the dashboard.
- **Disabled accounts:** Firebase refuses their sign-in, and the server checks revoked tokens when it has credentials (always on Cloud Functions).
- **Tested in the browser:** registration, a wrong password refused, sign-in, sign-out, and the password reset email (on the Auth emulator).

---

## 4. Remaining risks

| Risk | Severity | What to do |
|---|---|---|
| The rate-limit hop count is unconfirmed until live | High until checked | LAUNCH_CHECKLIST.md step 4 (launch blocker) |
| The order server isn't deployed (needs Blaze), so production has no server-side checkout, emails or invoices | Blocker for selling online | LAUNCH_CHECKLIST.md |
| App Check isn't enforced | Medium | Roll out after launch: monitor first, then enforce |
| Direct calls to the function's own URL can choose their rate-limit key (S14) | Low | Per-sender and store-wide caps limit the effect |
| Different identities can't be linked to a blocked customer | Low | Business decision: require sign-in for online orders |
| Staff writes aren't validated field by field (S12) | Low | Accept, or add rules per collection later |
| Google sign-in isn't tested against the real provider | Low | Test once on the live site: Firebase console authorised domains, OAuth consent screen |
| Email: no provider, SPF, DKIM or DMARC yet; Arabic text in PDFs prints as "?" | Medium before email launch | LAUNCH_CHECKLIST.md "Email" section; embed an Arabic-capable font if needed |
| Invoices: company details and TRN not entered; VAT is charged while VAT registration is unconfirmed | Legal or business, before launch | Owner and accountant (LAUNCH_CHECKLIST.md) |
| No automated backups on Spark | Medium | Admin SDK export (`scripts/backup.js`) now; managed exports or point-in-time recovery with Blaze |
| Card payments aren't built | Not a vulnerability now | Requirements in LAUNCH_CHECKLIST.md (webhook signature check; paid only from verified provider events) |

## 5. Launch blockers (security)

1. **Confirm `TRUST_PROXY_HOPS` with a live request** (step 4 of the checklist). Until then, the rate-limit fix is unverified in production.
2. **Deploy the new `firestore.rules` and `storage.rules`**, after confirming the owner's `admins/{uid}` record exists. Production still has the first-admin rule until then.
3. **Put the email provider key in Firebase Secret Manager** (never `.env`), and set SPF, DKIM and DMARC for the sending domain before any real email is sent.

## 6. Test results (final run)

| Suite | Result |
|---|---|
| Backend unit and API tests | 98 of 98, including 16 security regression tests (security.test.mjs 9, security-api.test.mjs 6, security-local.test.mjs 1) |
| Backend emulator suite | 13 of 13, plus 1 optional skipped: shared rate limits, the stock race, backup and restore, roles, invoice access |
| Frontend emulator suite | 17 of 17: Firestore rules (server-only collections, the old first-admin account, order-manager stock, customer privacy), Storage rules, roles |
| Frontend unit tests, lint, build | 11 of 11; clean; passes |
| npm audit | 0 vulnerabilities in the frontend and the backend |
| Browser end to end | Edge customer journey 33 of 33; admin 17 of 17; storefront 18 of 18; emails and invoices 22 of 22; Firefox 16 of 16 |

Not tested: Safari and physical devices (none available); real Google sign-in, App Check tokens and email provider; the live proxy hop count.
