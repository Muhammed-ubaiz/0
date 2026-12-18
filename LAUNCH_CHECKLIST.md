# Ideal Pack Store: Production Launch Checklist

**Prepared:** 15 December 2026 (Step 12). Nothing below has been done yet. The project is on the free Spark plan, nothing new is deployed, and no paid service is enabled.

Work through the steps in order. A step marked **BLOCKER** must be done and checked before real customers place orders. Prices quoted are approximate: confirm them on Google's pricing pages when you start.

---

## 0. Before anything is switched on

- [ ] All code approved and pushed. Tests green:
  - `frontend`: `npm run lint`, `npm test`, `npm run test:emulator`, `npm run build`
  - `backend`: `npm test`, `npm run test:emulator`
  - Both emulator suites need Java on the PATH.
- [ ] **Owner and accountant:** company details for invoices, entered in Settings → Emails & invoices:
  - registered legal name, registered address, trade licence number
  - **the TRN, only if the business is VAT-registered**

  If it isn't registered, set VAT to 0 in Settings → Store. Charging 5% VAT without registration is not allowed. Have the accountant confirm the invoice and credit note format (sample PDF in Settings).
- [x] Online orders now require a signed-in account (16 December 2026). The order server refuses guest orders with 401. `ALLOW_GUEST_ORDERS` is for the automated tests only, and is ignored when `NODE_ENV=production`.

## 1. Billing safety, then Blaze

- [ ] Google Cloud console → Billing → **Budgets & alerts**: create a budget, for example USD 10 a month, with email alerts at 50%, 90% and 100%. Do this before upgrading.
- [ ] Firebase console → Usage and billing → upgrade to **Blaze** (pay as you go). The free allowances still apply on Blaze. At the current traffic, the expected cost is about USD 0–5 a month.
- [ ] Note that a budget sends alerts and **doesn't stop spending**. The cost ceiling comes from the function's maximum instances (step 3) and the rate limits.

## 2. Secrets and server settings

The order server reads these at runtime. Keys go in **Secret Manager**, never in `.env` files in the repository.

- [ ] `firebase functions:secrets:set BREVO_API_KEY` (or `RESEND_API_KEY`), after step 8.
- [ ] Server settings (`backend/.env` for the deployed function, or function parameters):
  - `NODE_ENV=production`
  - `EMAIL_PROVIDER=none` at first, then `brevo` in step 8
  - `EMAIL_FROM`
  - `SITE_URL=https://idealpack-store.web.app` (or the custom domain)
  - `TRUST_PROXY_HOPS=2`
  - `APPCHECK_MODE=off`
  - `IP_DIAGNOSTICS=1`, only until step 4
- [ ] Confirm `CORS_ORIGINS` lists only the store's own sites, including the custom domain once it exists.

## 3. Deploy the order server (Cloud Functions)

- [ ] `firebase deploy --only functions`.
  - `backend/index.js` sets `maxInstances: 3`, `concurrency: 40`, `minInstances: 0` (nothing runs while the store is idle), `memory: 512MiB` and `timeoutSeconds: 60`.
  - Keep `maxInstances` low; raise it only if the Functions dashboard shows requests waiting.
- [ ] `https://idealpack-store.web.app/api/health` answers `{"status":"ok", ...}`.

## 4. **BLOCKER:** confirm the rate-limit fix live

The server works out the client address from `TRUST_PROXY_HOPS` (SECURITY_REPORT.md, S1). It must be checked on the real platform:

1. From your own computer, open `https://idealpack-store.web.app/api/health`. With `IP_DIAGNOSTICS=1` it shows `clientIp`, `proxyHops` and `forwardedFor`.
2. `clientIp` must be **your own public address** (compare with a "what is my IP" site), not a Google address.
3. Send a forged header: `curl -H "X-Forwarded-For: 1.2.3.4" https://idealpack-store.web.app/api/health`. `clientIp` must **still be your address**, not `1.2.3.4`.
4. If `clientIp` is a Google address, the hop count is too high, so lower `TRUST_PROXY_HOPS` by 1. If it's `1.2.3.4`, the count is too low, so raise it. Redeploy and repeat.
5. Set `IP_DIAGNOSTICS` back to empty and redeploy.
6. Optional: send 11 test enquiries from one connection and check the 11th gets "Too many requests". Then delete those enquiries in the dashboard.

## 5. **BLOCKER:** production security rules

- [ ] In the Firebase console → Firestore → `admins`, confirm the owner's account has a record with `role: admin` and `active: true`. The new rules remove the old first-admin rule. Without that record, the owner would set it up again with `node backend/scripts/set-role.js <email> admin`.
- [ ] `firebase deploy --only firestore:rules`. Deploy these **before** adding sizes or colours to a product: the cart can't save a chosen option under the older rules.
- [ ] Known limit: an order manager can cancel or return an order with up to 8 different options of the same product. Above that, an admin has to do it.
- [ ] Sign in to `/admin` as the owner, and as one order manager if there is one, and check that the dashboard loads.
- [ ] Firestore → **TTL policies**: add a policy on collection `rateLimits`, field `expiresAt`, so old rate-limit counters are deleted automatically, free of charge.

## 6. Website

- [ ] Build with `VITE_API_URL=/` (Hosting sends `/api/**` to the function), then `firebase deploy --only hosting`.
- [ ] Hosting → Release history keeps the previous version, which gives one-click rollback (section 15).

## 7. Firebase Storage and the 1,112 product images

- [ ] Firebase console → Storage → **Get started** (needs Blaze). Choose the same region as Firestore. About 5 GB of storage is in the free allowance.
- [ ] `firebase deploy --only storage` (deploys `storage.rules`; tested on the emulator).
- [ ] Set `VITE_STORAGE_ENABLED=true` and `VITE_FIREBASE_STORAGE_BUCKET`, rebuild and deploy the website. Admin image uploads then switch on.
- [ ] **Image migration (a separate, approved task):** 727 product images (735 references, all loading on 18 December) are still served from the original Shopify store, `idealpackstore.com/cdn/shop/…`. The plan, with every product's images and their proposed new paths, is `reports/product-data/image-migration-manifest.json`. Firebase Hosting on the free plan can hold them, but its 360 MB a day of free transfer is too little for launch traffic, so this step assumes Storage on Blaze or another chosen image host.
  1. A one-off script downloads each image once.
  2. It uploads them under `catalog/products/` with long cache headers.
  3. It rewrites each product's `images` in Firestore, after a backup (section 13).
  4. It re-checks every product page for broken images.

  Keep the old URLs working until all products are switched. Add the Storage domain to the site CSP `img-src` (already includes `firebasestorage.googleapis.com`).

## 7a. Catalogue corrections (approved groups only, after a backup)

- [ ] `node backend/scripts/backup.js export <folder>` first.
- [ ] Category and name fixes: `migrate-products.mjs --plan reports/product-data/catalogue-fixes-plan.json --groups category,names`. That is 17 changes, and no URL changes.
- [ ] Original-store descriptions: `--groups description` from `migration-plan.json` (367 products).
- [ ] The owner answers the open questions in `FINAL_AUDIT_REPORT.md` 8.1: duplicates, pack counts, SKUs, and a kitchen category. Any URL that changes gets a 301 in `firebase.json` `redirects`.

## 8. Email

- [ ] Create a free **Brevo** account (about 300 emails a day on the free plan). No paid plan is needed.
- [ ] Verify the sending domain `idealpackstore.com` with the records Brevo shows. In the domain's DNS:
  - **SPF:** one TXT record on the root, for example `v=spf1 include:spf.brevo.com ~all`. If an SPF record already exists, **add** the `include:` to it; there must be only one SPF record.
  - **DKIM:** the TXT or CNAME record(s) Brevo gives, for example `brevo1._domainkey`.
  - **DMARC:** TXT on `_dmarc.idealpackstore.com`, starting with `v=DMARC1; p=none; rua=mailto:dmarc@idealpackstore.com`. After two to four weeks of clean reports, change it to `p=quarantine`.
  - Brevo's code TXT record for domain ownership.
- [ ] Put the API key in Secret Manager (step 2). Set `EMAIL_PROVIDER=brevo`, `EMAIL_FROM="Ideal Pack <orders@idealpackstore.com>"`, and **`EMAIL_REDIRECT_TO=<your own inbox>`**. Redeploy.
- [ ] Place one test order and walk it through confirmed, shipped and delivered. Every email should arrive in your inbox (Gmail, and Outlook if possible), with the invoice PDF attached. Check spam placement.
- [ ] Remove `EMAIL_REDIRECT_TO` and redeploy. Emails now go to customers.
- [ ] Settings → Emails & invoices: set the staff notification addresses and the reply-to address.
- [ ] Monthly: run "purge" for email records older than 12 months (`POST /api/admin/emails/purge`), or add a scheduled function for retries and purge. Cloud Scheduler includes free jobs.

## 9. App Check (after launch, staged)

1. Firebase console → App Check → register the web app with **reCAPTCHA v3** (free). Copy the site key.
2. Add to the site's Content-Security-Policy (`firebase.json`):
   - `https://www.google.com` and `https://www.gstatic.com` to `script-src`
   - `https://www.google.com` to `frame-src`
   - `https://content-firebaseappcheck.googleapis.com` is already covered by `https://*.googleapis.com`
3. Build with `VITE_APPCHECK_SITE_KEY=<key>` and deploy. Set `APPCHECK_MODE=monitor` on the server and redeploy.
4. Watch App Check → Metrics, and the server logs (`[AppCheck] monitor ...`), for about a week. Almost all requests should be verified.
5. Enforce one service at a time:
   - Firestore → Enforce
   - Storage → Enforce
   - `APPCHECK_MODE=enforce` on the server

   Don't enforce **Authentication** until its own metrics are clean.
6. Undo: switch enforcement off in the console, or set `APPCHECK_MODE=monitor` again.

## 10. Accounts and keys

- [ ] Google Cloud → APIs & Services → Credentials → the **Browser key** used by the website: restrict it with **HTTP referrers** to `https://idealpack-store.web.app/*`, `https://idealpack-store.firebaseapp.com/*` and the custom domain. Restrict its APIs to those Firebase uses.
- [ ] Firebase Authentication → Settings:
  - authorised domains include only the store's domains
  - turn on **email enumeration protection**
  - set a password policy (8+ characters)
- [ ] **Google sign-in, on the live site:** OAuth consent screen with the store name, support email and privacy link. Sign in once with a Google account, then check the account and the welcome email. This can't be tested on the emulator.

## 11. Custom domain and SSL

- [ ] Hosting → **Add custom domain**, for example `idealpackstore.com` and `www`. Add the DNS records it shows; Firebase issues and renews the SSL certificate (free).
- [ ] Set the new domain in:
  - `SITE_URL` (server) and `VITE_SITE_URL` (website), which drives canonical links and the sitemap
  - `CORS_ORIGINS`
  - Auth authorised domains, and the API key referrers
  - the email links
- [ ] Redirect `www` to the main domain (or the reverse) in Hosting.

## 12. Payments (when card payments are added)

- [ ] The webhook groundwork exists (`backend/lib/payments.js`, `POST /api/payments/webhook`) and stays **off** until both `PAYMENT_PROVIDER` and `PAYMENT_WEBHOOK_SECRET` are set (put the secret in Secret Manager). A gateway adapter must turn the provider's webhook into the neutral event described in that file, signed as `X-Payment-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "t.body">`. Test it with the provider's sandbox keys before any live key, and only with the owner's approval.

Card payments are not built: today it's cash on delivery and bank transfer only. Requirements for a provider (for example a UAE gateway, or Stripe):

- The order is created **unpaid**. It's marked paid **only** from the provider's server-to-server webhook, after checking the webhook's **signature** and that the amount and currency match the order. The browser's "success" page never marks anything paid. The rules already refuse staff payment changes for online methods.
- Webhook handling is idempotent (one payment event updates the order once). Refunds go through the provider, and the order and a credit note follow.
- Card data never touches this site: use the provider's hosted page or fields. Keep the provider's secret key and webhook secret in Secret Manager.
- Test with the provider's sandbox, including failed, cancelled and duplicate webhooks.

## 13. Backups and recovery

**Now (works on Spark):**
- `node backend/scripts/backup.js export <folder outside the repo>` with the service account key.
  - It writes one JSON file per collection, with checksums.
  - It refuses folders inside the repository.
  - **The backup holds personal data:** keep it on an encrypted drive, limit who has it, and delete copies older than your retention period.
- Restore: `node backend/scripts/backup.js import <folder> --project idealpack-store [--collections products,categories]`, with `ALLOW_PRODUCTION_RESTORE=yes` for production.
  - Always take a fresh export first.
  - A restore overwrites documents with the same id and never deletes others.
  - Tested on the emulator: export, damage, restore and compare, partial restore, and a damaged file refused.

**With Blaze (recommended once live):**
- **Managed exports:** a Cloud Storage bucket plus `gcloud firestore export gs://<bucket>/<date>`, scheduled daily with Cloud Scheduler. Cost: Firestore reads for the documents exported plus storage, about USD 0.02–0.03 per GB-month. At the current size, cents a month.
- **Point-in-time recovery (PITR):** Firestore → Disaster recovery. It allows reads of any version from the last 7 days, and costs storage for the retained versions.
- **Restoring one order or customer:** from an export, `backup.js import <folder> --collections orders` restores all orders in the file. For a single document, copy it from the export JSON into the Firebase console by hand.

## 14. Monitoring

- [ ] Google Cloud → Monitoring: alerts on:
  - function errors (5xx above a few a day)
  - latency
  - Firestore reads or writes per day near the free allowance
- [ ] Firebase console → Functions → Logs: check daily for the first week (`[Email] ... failed`, `[RateLimit]`, `Order save failed`).
- [ ] Search Console: verify the domain (DNS TXT), submit `https://<domain>/sitemap.xml`, and check coverage after a week.
- [ ] Analytics: Google Analytics 4 or the Firebase Analytics SDK, only with a consent banner if required. Not built yet.

## 15. Final live checkout test (**BLOCKER**)

- [ ] On the live site, as a real customer:
  1. sign up
  2. add a retail product
  3. apply a test coupon, then delete it afterwards
  4. place a cash-on-delivery order
  5. check the confirmation email
  6. in `/admin`: confirm, ship (with tracking) and deliver it
  7. check the status emails, the invoice PDF in the email, and the download from My orders
  8. cancel a second test order, and check the stock comes back and the cancellation email arrives
- [ ] A wholesale order from an approved business account.
- [ ] The wholesale enquiry form and the newsletter sign-up.
- [ ] Mark the test orders as test orders: set the **sales launch date** in Settings, so the reports exclude everything before it.

## 16. Rollback

- **Website:** Firebase console → Hosting → Release history → **Rollback** on the previous release. It's instant and free.
- **Order server:** redeploy the previous commit, `git checkout <previous tag> -- backend && firebase deploy --only functions`, or route traffic back in Cloud Run → Revisions.
- **Rules:** Firestore → Rules → history shows earlier versions; publish the previous one. Or redeploy `firestore.rules` from the previous commit.
- **Data:** restore from the latest export (section 13). Disable checkout first by setting `EMAIL_PROVIDER=none` and `VITE_API_URL` to empty, which redeploys the site with WhatsApp ordering. That way no new orders arrive during the restore.
- Tag every release in git (`git tag release-YYYYMMDD`), so the previous version is always one command away.
