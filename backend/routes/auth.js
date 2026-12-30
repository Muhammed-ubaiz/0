// Sign-up, sign-in and sessions: /api/auth/*
//   POST /register           customer or wholesale sign-up (doesn't sign in)
//   POST /login              customer or wholesale sign-in        -> access token + refresh cookie
//   POST /refresh            new access token from the refresh cookie (rotates it)
//   POST /logout             ends this device's sign-in
//   GET  /me                 the signed-in customer
//   POST /staff/login, /staff/refresh, /staff/logout, GET /staff/me   the same for dashboard staff
// Staff can't sign up here: accounts are created with `npm run create-staff`.
// The refresh token travels only in an httpOnly cookie limited to /api/auth, never in a response body.
// /refresh and /logout need the X-Auth-Refresh header: other websites can't send it without CORS
// approval, so they can't use a visitor's cookie.
import express from 'express';
import { AuthError } from '../lib/accounts/service.js';
import { TOO_MANY, identityLimits, normalizeEmail } from '../lib/security.js';

const MIN = 60 * 1000;
export const COOKIES = Object.freeze({ customer: 'idealpack_session', staff: 'idealpack_staff_session' });
export const REFRESH_HEADER = 'x-auth-refresh';
const COOKIE_PATH = '/api/auth';

const LIMITS = {
  registerEmail: { name: 'register-email', windowMs: 60 * MIN, max: 5 },
  loginEmail: { name: 'login-email', windowMs: 15 * MIN, max: 10 },
  staffEmail: { name: 'staff-login-email', windowMs: 15 * MIN, max: 5 },
};

export function readCookie(req, name) {
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === name) {
      try {
        return decodeURIComponent(part.slice(at + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function cookieOptions({ isProduction, env = process.env }) {
  const sameSite = env.COOKIE_SAMESITE === 'none' ? 'None' : env.COOKIE_SAMESITE === 'lax' ? 'Lax' : 'Strict';
  // SameSite=None is only accepted by browsers on Secure cookies.
  const secure = isProduction || env.COOKIE_SECURE === '1' || sameSite === 'None';
  return { sameSite, secure };
}

function setSessionCookie(res, name, token, expiresAt, options) {
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  const parts = [`${name}=${encodeURIComponent(token)}`, `Path=${COOKIE_PATH}`, `Max-Age=${maxAge}`, 'HttpOnly', `SameSite=${options.sameSite}`];
  if (options.secure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res, name, options) {
  const parts = [`${name}=`, `Path=${COOKIE_PATH}`, 'Max-Age=0', 'HttpOnly', `SameSite=${options.sameSite}`];
  if (options.secure) parts.push('Secure');
  res.append('Set-Cookie', parts.join('; '));
}

const bearer = (req) => (req.headers.authorization || '').replace(/^Bearer /, '');

export function authRouter({ getAccounts, verifyToken, limiter, rateLimit, isProduction = false }) {
  const router = express.Router();
  const options = cookieOptions({ isProduction });

  // Sign-in answers must never be cached by a browser or a proxy.
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    req.accounts = getAccounts();
    if (!req.accounts) return res.status(503).json({ error: 'Sign-in isn’t available right now. Please try again later.' });
    next();
  });

  const fail = (res, err, what) => {
    if (err instanceof AuthError) {
      if (err.status === 429) res.set('Retry-After', String(15 * 60));
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    console.error(`[Auth] ${what} failed:`, err.message);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  };

  const tooMany = (res, result) => {
    res.set('Retry-After', String(result.retryAfter));
    return res.status(429).json({ error: TOO_MANY });
  };

  const needRefreshHeader = (req, res, next) => (req.get(REFRESH_HEADER) === '1' ? next() : res.status(403).json({ error: 'Missing request header.' }));

  const session = (kind) => (res, result) => {
    setSessionCookie(res, COOKIES[kind], result.refreshToken, result.refreshExpiresAt, options);
    return res.json({ accessToken: result.accessToken, tokenType: 'Bearer', expiresIn: result.expiresIn, account: result.account });
  };

  router.post('/register', rateLimit({ name: 'register-ip', windowMs: 60 * MIN, max: 10 }), async (req, res) => {
    const body = req.body ?? {};
    const over = await identityLimits(limiter, [[LIMITS.registerEmail, normalizeEmail(body.email)]]);
    if (over) return tooMany(res, over);
    try {
      const account = await req.accounts.register({ accountType: body.accountType, email: body.email, password: body.password, name: body.name, phone: body.phone });
      return res.status(201).json({ account });
    } catch (err) {
      return fail(res, err, 'Sign-up');
    }
  });

  const login = (kind) => async (req, res) => {
    const body = req.body ?? {};
    const over = await identityLimits(limiter, [[kind === 'staff' ? LIMITS.staffEmail : LIMITS.loginEmail, normalizeEmail(body.email)]]);
    if (over) return tooMany(res, over);
    try {
      const result = await req.accounts.login({ kind, accountType: kind === 'customer' ? body.accountType ?? 'customer' : undefined, email: body.email, password: body.password, ip: req.clientIp, userAgent: req.get('user-agent') });
      return session(kind)(res, result);
    } catch (err) {
      return fail(res, err, 'Sign-in');
    }
  };

  const refresh = (kind) => async (req, res) => {
    try {
      const result = await req.accounts.refresh({ kind, token: readCookie(req, COOKIES[kind]), ip: req.clientIp, userAgent: req.get('user-agent') });
      return session(kind)(res, result);
    } catch (err) {
      if (err instanceof AuthError) clearSessionCookie(res, COOKIES[kind], options);
      return fail(res, err, 'Session refresh');
    }
  };

  const logout = (kind) => async (req, res) => {
    try {
      await req.accounts.logout({ token: readCookie(req, COOKIES[kind]) });
    } catch (err) {
      console.error('[Auth] Sign-out failed:', err.message);
    }
    clearSessionCookie(res, COOKIES[kind], options);
    return res.json({ success: true });
  };

  const me = (kind) => async (req, res) => {
    const user = await verifyToken(bearer(req));
    if (!user || user.kind !== kind) return res.status(401).json({ error: 'Sign-in required' });
    try {
      const account = await req.accounts.account(kind, user.uid);
      return account ? res.json({ account }) : res.status(401).json({ error: 'Sign-in required' });
    } catch (err) {
      return fail(res, err, 'Account read');
    }
  };

  router.post('/login', rateLimit({ name: 'login-ip', windowMs: 10 * MIN, max: 30 }), login('customer'));
  router.post('/refresh', needRefreshHeader, rateLimit({ name: 'refresh-ip', windowMs: 10 * MIN, max: 120 }), refresh('customer'));
  router.post('/logout', needRefreshHeader, logout('customer'));
  router.get('/me', rateLimit({ name: 'me-ip', windowMs: MIN, max: 120 }), me('customer'));

  router.post('/staff/login', rateLimit({ name: 'staff-login-ip', windowMs: 10 * MIN, max: 10 }), login('staff'));
  router.post('/staff/refresh', needRefreshHeader, rateLimit({ name: 'staff-refresh-ip', windowMs: 10 * MIN, max: 60 }), refresh('staff'));
  router.post('/staff/logout', needRefreshHeader, logout('staff'));
  router.get('/staff/me', rateLimit({ name: 'staff-me-ip', windowMs: MIN, max: 120 }), me('staff'));

  return router;
}
