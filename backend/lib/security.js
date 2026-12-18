// Client addresses, rate limits, security headers and App Check for the order server.
//
// Client address. X-Forwarded-For is a list anyone can start: a client can send
// "X-Forwarded-For: 1.2.3.4" and each proxy then appends what it saw. Only the entries added by
// proxies we trust are real, and they are at the right-hand end. TRUST_PROXY_HOPS is how many
// proxies stand in front of the server (counted like Express's `trust proxy` number), and the
// client is the entry that many places from the right; never the left-most one. Express's own
// `trust proxy` (which Cloud Functions switches on) is not used.
//
//   0  local development: no proxy; the socket address is the client.
//   1  the function's own URL: Google's front end appended the client (right-most entry).
//   2  behind Firebase Hosting (https://idealpack-store.web.app/api/...): Hosting appended the
//      client, then Google's front end appended Hosting's address (client is 1 from the right).
//
// The production default is 2 (Hosting) and must be confirmed with one live request after
// deployment (IP_DIAGNOSTICS=1 shows what the server sees; see LAUNCH_CHECKLIST.md).
//
// Rate limits are counted in Firestore when the server uses Firestore, so they hold across all
// instances (Cloud Functions runs up to 3), and in memory otherwise (one process, development).
// Forms also have limits per email and phone and a store-wide cap, so a forged or rotating
// address gains nothing beyond those.
import { createHash } from 'node:crypto';
import { isIP } from 'node:net';

// ---- Client address ---------------------------------------------------------------------

/** One address in a comparable form: IPv4 as is, IPv4-mapped IPv6 as IPv4, other IPv6 by its /64 network. */
export function normalizeIp(value) {
  let ip = String(value ?? '').trim().replace(/^\[|\]$/g, '');
  if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(ip)) ip = ip.split(':')[0]; // "1.2.3.4:5678"
  if (ip.toLowerCase().startsWith('::ffff:') && isIP(ip.slice(7)) === 4) ip = ip.slice(7);
  const kind = isIP(ip);
  if (kind === 4) return ip;
  if (kind === 6) {
    // One home or mobile connection usually gets a whole /64, so count it as one client.
    const full = expandIpv6(ip);
    return `${full.slice(0, 4).join(':')}::/64`;
  }
  return '';
}

function expandIpv6(ip) {
  const [head, tail = ''] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const missing = 8 - left.length - right.length;
  return [...left, ...Array(Math.max(0, missing)).fill('0'), ...right].map((part) => part.padStart(4, '0'));
}

/** How many proxies stand in front of the server: TRUST_PROXY_HOPS, else 2 on Cloud Functions (behind Hosting), 0 elsewhere. */
export function proxyHops(env = process.env) {
  const configured = env.TRUST_PROXY_HOPS;
  if (configured !== undefined && configured !== '') {
    const hops = Number(configured);
    if (!Number.isInteger(hops) || hops < 0 || hops > 5) throw new Error('TRUST_PROXY_HOPS must be a whole number from 0 to 5.');
    return hops;
  }
  return env.K_SERVICE && !env.FUNCTIONS_EMULATOR ? 2 : 0;
}

/**
 * The client's address for rate limits. With 0 hops the socket address; otherwise the entry that
 * many places from the right of X-Forwarded-For (1 = the right-most). Entries further left are
 * what the client wrote and are ignored. A header shorter than expected falls back to its first entry.
 */
export function clientIp(req, hops) {
  const socket = req.socket?.remoteAddress ?? req.connection?.remoteAddress ?? '';
  if (!hops) return normalizeIp(socket) || 'unknown';
  const header = req.headers?.['x-forwarded-for'];
  const chain = (Array.isArray(header) ? header.join(',') : String(header ?? '')).split(',').map((part) => part.trim()).filter(Boolean);
  if (!chain.length) return normalizeIp(socket) || 'unknown';
  const entry = chain[Math.max(0, chain.length - hops)] ?? chain[0];
  return normalizeIp(entry) || 'unknown';
}

// ---- Rate limits --------------------------------------------------------------------------

const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 40);

/**
 * Fixed-window counters. `hit(rule, key)` counts one request and says whether it's within the
 * limit. Firestore (shared by all instances) when `store` is the Firestore driver, otherwise
 * memory. If Firestore can't be reached the memory count still applies, so a database hiccup
 * neither blocks every customer nor removes the limit.
 */
export function createRateLimiter({ store = null, clock = () => Date.now(), log = console } = {}) {
  const memory = new Map();
  const shared = store?.name === 'firestore';

  function countInMemory(id, windowMs, now) {
    const entry = memory.get(id);
    if (!entry || now >= entry.resetAt) {
      memory.set(id, { count: 1, resetAt: now + windowMs });
    } else {
      entry.count += 1;
    }
    if (memory.size > 20000) for (const [key, value] of memory) if (now >= value.resetAt) memory.delete(key);
    return memory.get(id).count;
  }

  async function countShared(id, windowMs, now, resetAt) {
    return store.transaction(async (tx) => {
      const doc = await tx.get('rateLimits', id);
      const count = (doc?.count ?? 0) + 1;
      // expiresAt lets a Firestore TTL policy delete old counters (see LAUNCH_CHECKLIST.md).
      tx.set('rateLimits', id, { count, resetAt: new Date(resetAt).toISOString(), expiresAt: new Date(resetAt + windowMs).toISOString() });
      return count;
    });
  }

  /** Counts one request for `key` under `rule` ({ name, windowMs, max }). */
  async function hit(rule, key) {
    const now = clock();
    const windowStart = Math.floor(now / rule.windowMs) * rule.windowMs;
    const resetAt = windowStart + rule.windowMs;
    const id = hash(`${rule.name}|${key}|${windowStart}`);
    let count;
    if (shared) {
      try {
        count = await countShared(id, rule.windowMs, now, resetAt);
      } catch (error) {
        log.warn(`[RateLimit] Shared counter unavailable, using this instance's count: ${error.message}`);
        count = countInMemory(id, rule.windowMs, now);
      }
    } else {
      count = countInMemory(id, rule.windowMs, now);
    }
    return { allowed: count <= rule.max, count, retryAfter: Math.max(1, Math.ceil((resetAt - now) / 1000)) };
  }

  return { hit, shared };
}

export const TOO_MANY = 'Too many requests. Please wait a few minutes or contact us on WhatsApp.';

/** Express middleware: one limit per client address. */
export function rateLimitMiddleware(limiter, rule, hops) {
  return async (req, res, next) => {
    const result = await limiter.hit(rule, clientIp(req, hops));
    if (result.allowed) return next();
    res.set('Retry-After', String(result.retryAfter));
    return res.status(429).json({ error: TOO_MANY });
  };
}

/** Limits on who a form is from, besides where it comes from. Returns the first exceeded limit, or null. */
export async function identityLimits(limiter, checks) {
  for (const [rule, key] of checks) {
    if (!key) continue;
    const result = await limiter.hit(rule, key);
    if (!result.allowed) return result;
  }
  return null;
}

/** A comparable phone number: digits only, UAE numbers as 9715XXXXXXXX. */
export function normalizePhone(value) {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `971${digits.slice(1)}`;
  if (digits.length === 9 && digits.startsWith('5')) digits = `971${digits}`;
  return digits;
}

/** A comparable email: lower case; for Gmail, without dots and +tags (the same inbox). */
export function normalizeEmail(value) {
  const email = String(value ?? '').trim().toLowerCase();
  const [local, domain] = email.split('@');
  if (!domain) return email;
  const base = local.split('+')[0];
  return ['gmail.com', 'googlemail.com'].includes(domain) ? `${base.replace(/\./g, '')}@gmail.com` : `${base}@${domain}`;
}

// ---- Headers --------------------------------------------------------------------------------

/** Security headers for every API response (JSON and PDFs; the API never serves pages). */
export function securityHeaders(req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    'Cross-Origin-Resource-Policy': 'same-site',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  });
  // Nothing personal is cached by browsers or shared caches unless a route says otherwise.
  if (!res.get('Cache-Control')) res.set('Cache-Control', 'no-store');
  next();
}

// ---- App Check --------------------------------------------------------------------------------

/**
 * Firebase App Check for the API. APPCHECK_MODE: off (default), monitor (verify and log, never
 * refuse: for the rollout), enforce (refuse requests without a valid token). The browser sends
 * the token in X-Firebase-AppCheck once the website has a site key (VITE_APPCHECK_SITE_KEY).
 */
export function appCheckMiddleware({ mode = 'off', verify, log = console, exempt = [] }) {
  const setting = ['monitor', 'enforce'].includes(mode) ? mode : 'off';
  const counts = { valid: 0, missing: 0, invalid: 0 };
  const middleware = async (req, res, next) => {
    // Mounted at /api, req.path loses that prefix, so the exemptions are matched on the full URL.
    const fullPath = String(req.originalUrl ?? req.path ?? '').split('?')[0];
    if (setting === 'off' || exempt.some((path) => fullPath.startsWith(path))) return next();
    const token = req.get('X-Firebase-AppCheck');
    let outcome = 'missing';
    if (token) {
      try {
        await verify(token);
        outcome = 'valid';
      } catch {
        outcome = 'invalid';
      }
    }
    counts[outcome] += 1;
    if (outcome !== 'valid') {
      if (setting === 'enforce') return res.status(401).json({ error: 'This request could not be verified. Please reload the page and try again.' });
      if ((counts.missing + counts.invalid) % 50 === 1) log.warn(`[AppCheck] monitor: ${outcome} token on ${req.method} ${req.path} (valid ${counts.valid}, missing ${counts.missing}, invalid ${counts.invalid})`);
    }
    return next();
  };
  middleware.mode = setting;
  middleware.counts = counts;
  return middleware;
}
