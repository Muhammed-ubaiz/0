import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, api, apiFile, isApiConfigured } from '../lib/api';
import { authRequest, createSessionClient } from '../lib/authClient';
import { toast } from '../lib/alert';
import { customerCart } from '../lib/customerCart';
import { forgetOrder, withToken } from '../lib/session';
import { setListOwner } from '../lib/storedList';
import { AuthContext } from './auth';

// Customer and wholesale sign-in against the order server (backend/routes/auth.js):
// passwords checked with Argon2id on the server, a 15-minute access token (JWT) kept in memory
// only, and a refresh token in an httpOnly cookie the page can't read. Staff sign in separately.
//
// Not on the server yet, so these say so plainly: Google sign-in, password reset and change,
// email confirmation, saving name/phone/addresses, and wholesale prices for approved accounts.

const NOT_YET = {
  google: 'Google sign-in isn’t available yet. Please sign in with your email and password.',
  reset: 'Password reset isn’t available yet. Please contact us and we’ll help you sign in.',
  password: 'Changing your password isn’t available yet. Please contact us if you need to change it.',
  verify: 'Email confirmation isn’t available yet.',
  details: 'Saving your details isn’t available yet. Please add them at checkout.',
  withdraw: 'Withdrawing a wholesale request isn’t available yet. Please contact us.',
};
const notYet = (key) => async () => {
  throw new Error(NOT_YET[key]);
};

const NO_ACCOUNT = { status: 'none', profile: null, type: null, wholesale: false, wholesaleStatus: 'none' };
const SAVE_WAIT = 3000; // how long signing out waits for cart changes still being saved

// Set while someone is signed in in this browser, so guests never send a refresh request.
const SIGNED_IN_KEY = 'idealpack_signed_in';
const markSignedIn = (on) => {
  try {
    if (on) localStorage.setItem(SIGNED_IN_KEY, '1');
    else localStorage.removeItem(SIGNED_IN_KEY);
  } catch {
    // Storage blocked: sign-in still works for this page.
  }
};
const wasSignedIn = () => {
  try {
    return localStorage.getItem(SIGNED_IN_KEY) === '1';
  } catch {
    return true;
  }
};

// The customer's session: token in memory, refresh cookie restored on a return visit.
const customer = createSessionClient({ base: '', lock: 'idealpack-auth-refresh', canRestore: wasSignedIn });

/** The shape the pages already use (uid, email, displayName, getIdToken). */
const userFrom = (account) =>
  account && {
    uid: account.id,
    email: account.email,
    displayName: account.name ?? '',
    emailVerified: Boolean(account.emailVerified),
    accountType: account.accountType,
    metadata: { creationTime: account.createdAt },
    async getIdToken(force = false) {
      const token = await customer.token(force);
      if (!token) throw new ApiError('Your session has ended. Please sign in again.', { status: 401 });
      return token;
    },
  };

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => isApiConfigured && wasSignedIn());
  const [loaded, setLoaded] = useState({ uid: null, account: NO_ACCOUNT });
  // Who is signed in right now: a reply that arrives for someone else is dropped.
  const currentUid = useRef(null);
  const leaving = useRef(null);
  const setAccount = useCallback((uid, account) => {
    if (currentUid.current === uid) setLoaded({ uid, account });
  }, []);
  const account = useMemo(() => (!user ? NO_ACCOUNT : loaded.uid === user.uid ? loaded.account : { ...NO_ACCOUNT, type: user.accountType, status: 'loading' }), [user, loaded]);

  /** Switches to another customer, or to nobody: everything kept for the last one goes first. */
  const show = useCallback((next) => {
    const uid = next?.uid ?? null;
    if (currentUid.current !== uid) {
      forgetOrder();
      setLoaded({ uid: null, account: NO_ACCOUNT });
      customerCart.setUser(uid);
    }
    currentUid.current = uid;
    markSignedIn(Boolean(uid));
    setListOwner(uid);
    setUser(next);
  }, []);

  // A returning customer: the refresh cookie gives a new access token and the account.
  useEffect(() => {
    if (!isApiConfigured || !wasSignedIn()) return undefined;
    let cancelled = false;
    customer
      .refresh()
      .then((data) => !cancelled && show(userFrom(data.account)))
      .catch((error) => {
        if (cancelled) return;
        if (error.status === 401 || error.status === 403) show(null);
        // Server unreachable: stay a guest for now; the cookie is kept for the next visit.
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [show]);

  const loadAccount = useCallback(async (current) => {
    if (!current) return;
    const base = { ...NO_ACCOUNT, type: current.accountType };
    setLoaded((previous) => ({ uid: current.uid, account: previous.uid === current.uid ? { ...previous.account, status: 'loading' } : { ...base, status: 'loading' } }));
    try {
      const data = await withToken(current, (token) => api('/api/account', { token }));
      const profile = { email: current.email, name: current.displayName, accountType: current.accountType, ...(data.profile ?? {}) };
      setAccount(current.uid, { status: 'ready', profile, type: current.accountType, wholesale: Boolean(data.wholesale), wholesaleStatus: data.wholesaleStatus ?? 'none' });
    } catch (error) {
      if (error.status === 401) {
        show(null);
        toast('You’ve been signed out. Please sign in again to continue.', { tone: 'info' });
        return;
      }
      setAccount(current.uid, { ...base, status: 'error', message: error.message });
    }
  }, [setAccount, show]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadAccount(user);
  }, [user, loadAccount]);

  const value = useMemo(() => {
    const signedIn = () => {
      if (!user) throw new Error('Please sign in first.');
      return user;
    };

    /**
     * portal: 'customer' or 'wholesale'. The server refuses an account on the other portal.
     * The third argument ("remember me") is accepted for the pages, but every session currently
     * lasts 30 days on this browser until sign-out.
     */
    // eslint-disable-next-line no-unused-vars
    async function signIn(email, password, remember = true, portal = 'customer') {
      await leaving.current;
      const data = await customer.login({ email, password, accountType: portal === 'wholesale' ? 'wholesale' : 'customer' });
      const next = userFrom(data.account);
      show(next);
      return next;
    }

    function signOut() {
      leaving.current ??= (async () => {
        try {
          const hadSession = customer.hasToken() || wasSignedIn();
          show(null);
          await Promise.race([customerCart.settled(), new Promise((done) => setTimeout(done, SAVE_WAIT))]);
          if (hadSession) await customer.logout();
          else customer.forget();
        } finally {
          leaving.current = null;
        }
      })();
      return leaving.current;
    }

    return {
      user,
      loading,
      isAuthConfigured: isApiConfigured,
      account,
      // Wholesale prices for approved accounts aren't served yet (lib/wholesalePrices.js), so nobody
      // can buy at wholesale prices; the approval itself shows on the wholesale dashboard.
      canBuyWholesale: false,
      wholesalePricesReady: false,
      pricesVersion: 0,
      reloadAccount: () => loadAccount(user),
      signIn,
      signOut,
      signInWithGoogle: notYet('google'),
      resetPassword: notYet('reset'),
      changePassword: notYet('password'),
      sendVerification: notYet('verify'),
      saveDetails: notYet('details'),
      saveAddresses: notYet('details'),
      withdrawWholesale: notYet('withdraw'),

      /** A customer account; signs in straight after. verificationSent is null: no confirmation email yet. */
      async register({ name, email, password, phone = '' }) {
        await leaving.current;
        await authRequest('/register', { body: { accountType: 'customer', name, email, password, phone } });
        try {
          await signIn(email, password, true, 'customer');
        } catch (error) {
          const failure = new Error(`Your account was created, but we couldn’t sign you in: ${error.message} Please sign in.`);
          failure.accountCreated = true;
          throw failure;
        }
        return { verificationSent: null };
      },

      /** A wholesale account plus its shop details as the application; nobody stays signed in. */
      async registerWholesale({ name, email, password, phone = '', business }) {
        await leaving.current;
        await authRequest('/register', { body: { accountType: 'wholesale', name, email, password, phone } });
        try {
          const created = await signIn(email, password, true, 'wholesale');
          await withToken(created, (token) => api('/api/account', { method: 'PUT', token, body: business }));
        } catch (error) {
          const failure = new Error(`Your account was created, but we couldn’t send your shop details: ${error.message} Sign in and add them from your wholesale dashboard.`);
          failure.accountCreated = true;
          throw failure;
        } finally {
          await signOut();
        }
        return { verificationSent: null };
      },

      /** Sends shop details as a wholesale request (an admin approves it). */
      async saveBusiness(details) {
        const me = signedIn();
        const data = await withToken(me, (token) => api('/api/account', { method: 'PUT', token, body: details }));
        const profile = { email: me.email, name: me.displayName, accountType: me.accountType, ...(data.profile ?? {}) };
        setAccount(me.uid, { status: 'ready', profile, type: me.accountType, wholesale: Boolean(data.wholesale), wholesaleStatus: data.wholesaleStatus ?? 'none' });
        return profile;
      },
      async loadOrders() {
        return (await withToken(signedIn(), (token) => api('/api/account/orders', { token }))).orders;
      },
      async loadOrder(orderId) {
        return (await withToken(signedIn(), (token) => api(`/api/account/orders/${encodeURIComponent(orderId)}`, { token }))).order;
      },
      async downloadInvoice(orderId, doc = 'invoice') {
        return withToken(signedIn(), (token) => apiFile(`/api/account/orders/${encodeURIComponent(orderId)}/invoice.pdf${doc === 'credit-note' ? '?doc=credit-note' : ''}`, { token }));
      },
      getToken: () => (user ? customer.token() : Promise.resolve(null)),
    };
  }, [user, loading, account, loadAccount, setAccount, show]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
