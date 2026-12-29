// Small helpers for signing in and out, shared by the sign-in pages and the account code.

/**
 * Where to go after signing in: only a page of this website. Anything else (another site,
 * "//host", a sign-in page, which would loop) becomes `fallback`.
 */
export function safeReturn(from, fallback = '/') {
  if (typeof from !== 'string' || !/^\/(?![/\\])/.test(from)) return fallback;
  let url;
  try {
    url = new URL(from, 'https://store.invalid');
  } catch {
    return fallback;
  }
  if (url.origin !== 'https://store.invalid' || /^\/(login|register|admin|wholesale\/(login|register))(\/|$)/.test(url.pathname)) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Sends a request with the user's sign-in token. If the server refuses the token, gets a new one
 * from Firebase and tries once more: a token that had just expired then works, and a session that
 * was really ended (disabled account, changed password) makes Firebase sign the user out.
 */
export async function withToken(user, send) {
  try {
    return await send(await user.getIdToken());
  } catch (error) {
    if (error?.status !== 401) throw error;
    return send(await user.getIdToken(true));
  }
}

// The order just placed, for the thank-you page. Kept in memory only (it has the customer's name
// and address), for that customer only, and forgotten when the account changes.
let placed = null;
export const rememberOrder = (uid, order) => {
  placed = { uid, order };
};
export const rememberedOrder = (uid, orderId) => (uid && placed?.uid === uid && placed.order.orderId === orderId ? placed.order : null);
export const forgetOrder = () => {
  placed = null;
};
