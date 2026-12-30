// Talking to the order server's sign-in routes (backend/routes/auth.js), shared by customer
// sign-in (context/AuthContext.jsx) and staff sign-in (admin/staffAuth.jsx).
// The access token (JWT, 15 minutes) is kept in memory only; the refresh token is an httpOnly
// cookie the page can't read, sent only to /api/auth.
import { API_BASE, ApiError, isApiConfigured } from './api';

/** One request to /api/auth{path}. Carries the session cookie, so it sends credentials. */
export async function authRequest(path, { method = 'POST', body, token } = {}) {
  if (!isApiConfigured) throw new ApiError('Sign-in isn’t available right now.', { unavailable: true });
  let response;
  try {
    response = await fetch(`${API_BASE}/api/auth${path}`, {
      method,
      credentials: 'include',
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        // The server only refreshes or ends a session when this header is present (CSRF guard).
        ...(/\/(refresh|logout)$/.test(path) ? { 'X-Auth-Refresh': '1' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('We could not reach the server. Check your connection and try again.', { unavailable: true });
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new ApiError(data?.error || 'Something went wrong. Please try again.', { status: response.status, code: data?.code });
  return data;
}

const REFRESH_EARLY_MS = 30_000; // a token this close to expiry is renewed first
const ended = (error) => error?.status === 401 || error?.status === 403;

/**
 * The in-memory session for one kind of account.
 *   base        '' for customers, '/staff' for staff
 *   lock        name of the cross-tab lock: each refresh replaces the cookie, and two at once
 *               would look like a stolen token to the server, which then ends the session
 *   canRestore  whether a page with no token yet may try the cookie (a returning customer)
 */
export function createSessionClient({ base = '', lock, canRestore = () => false }) {
  let session = null; // { token, expiresAt }
  let refreshing = null;

  const keep = (data) => {
    session = { token: data.accessToken, expiresAt: Date.now() + data.expiresIn * 1000 };
    return data;
  };

  function refresh() {
    refreshing ??= (async () => {
      const run = () => authRequest(`${base}/refresh`);
      try {
        return keep(typeof navigator !== 'undefined' && navigator.locks ? await navigator.locks.request(lock, run) : await run());
      } catch (error) {
        if (ended(error)) session = null;
        throw error;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  return {
    async login(body) {
      return keep(await authRequest(`${base}/login`, { body }));
    },
    refresh,
    /** Ends the session on the server (best effort) and forgets the token. */
    async logout() {
      session = null;
      await authRequest(`${base}/logout`).catch(() => {});
    },
    forget() {
      session = null;
    },
    hasToken: () => Boolean(session),
    /** A valid access token, renewed when needed; null when signed out. */
    async token(force = false) {
      if (!force && session && session.expiresAt - Date.now() > REFRESH_EARLY_MS) return session.token;
      if (!session && !canRestore()) return null;
      try {
        return (await refresh()).accessToken;
      } catch (error) {
        if (ended(error)) return null;
        throw error;
      }
    },
  };
}

export { ended as sessionEnded };
