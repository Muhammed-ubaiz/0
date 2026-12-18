import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isAuthConfigured, loadAuthSdk } from '../firebase';
import { api, apiFile } from '../lib/api';
import * as profiles from '../lib/customerProfile';
import { toast } from '../lib/alert';
import { customerCart } from '../lib/customerCart';
import { forgetOrder, withToken } from '../lib/session';
import { setListOwner } from '../lib/storedList';
import { AuthContext } from './auth';

const MESSAGES = {
  'auth/invalid-credential': 'That email and password do not match. Check the email, or use “Forgot password?” to set a new password.',
  'auth/wrong-password': 'That email and password do not match.',
  'auth/user-not-found': 'That email and password do not match.',
  'auth/email-already-in-use': 'An account with this email already exists. Try signing in.',
  'auth/weak-password': 'Please use a stronger password: at least 8 characters, with a letter and a number.',
  'auth/password-does-not-meet-requirements': 'Please use a stronger password: at least 8 characters, with a letter and a number.',
  'auth/cancelled-popup-request': 'Google sign-in was closed before it finished.',
  'auth/account-exists-with-different-credential': 'You already have an account with this email. Please sign in with your email and password.',
  'auth/user-token-expired': 'Your session has ended. Please sign in again.',
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/too-many-requests': 'Too many attempts. Please wait a moment and try again.',
  'auth/network-request-failed': 'We could not reach the server. Check your connection and try again.',
  'auth/popup-closed-by-user': 'Google sign-in was closed before it finished.',
  'auth/popup-blocked': 'Your browser blocked the Google sign-in window. Please allow pop-ups and try again.',
  'auth/operation-not-allowed': 'Sign-in with email is not switched on yet. Please contact us to place your order.',
  'auth/configuration-not-found': 'Sign-in with email is not switched on yet. Please contact us to place your order.',
  'auth/invalid-login-credentials': 'That email and password do not match. Check the email, or use “Forgot password?” to set a new password.',
  'auth/missing-password': 'Please enter your password.',
  'auth/user-disabled': 'This account has been disabled. Please contact the store.',
  'auth/unauthorized-domain': 'Sign-in is not allowed from this web address. Add it under Firebase → Authentication → Settings → Authorized domains.',
  'auth/invalid-api-key': 'Sign-in is set up with an invalid Firebase key. Check VITE_FIREBASE_API_KEY.',
  'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'Sign-in is set up with an invalid Firebase key. Check VITE_FIREBASE_API_KEY.',
};

// Unknown errors keep Firebase's code, so the message is still something to act on.
const friendly = (error) => {
  if (!error.code) return error; // already a message for the customer
  const message = MESSAGES[error.code] || `Something went wrong (${error.code.replace('auth/', '')}). Please try again.`;
  return Object.assign(new Error(message), { code: error.code });
};

/** Asks the order server for the one-time welcome email. Best effort: sign-up never waits for it. */
const sendWelcome = (user) => {
  user.getIdToken().then((token) => api('/api/account/welcome', { method: 'POST', token })).catch(() => {});
};

async function requireSdk() {
  const sdk = await loadAuthSdk();
  if (!sdk) throw new Error('Sign-in is not available yet. Please contact us to place your order.');
  return sdk;
}

// How long signing out waits for cart changes still being saved.
const SAVE_WAIT = 3000;

// No profile loaded (signed out, or not fetched yet).
const NO_ACCOUNT = { status: 'none', profile: null, wholesale: false, wholesaleStatus: 'none' };
const accountFrom = (profile) => ({ status: 'ready', profile, wholesale: profiles.wholesaleStatusOf(profile) === 'approved', wholesaleStatus: profiles.wholesaleStatusOf(profile) });
// Staff sign in to /admin with the same Firebase project; they aren't store customers.
const onAdminPages = () => typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');

// Set while someone is signed in in this browser. Firebase keeps the session in IndexedDB, which
// can't be checked before the sign-in library loads; this says whether to load it straight away.
const SIGNED_IN_KEY = 'idealpack_signed_in';
const remember = (signedIn) => {
  try {
    if (signedIn) localStorage.setItem(SIGNED_IN_KEY, '1');
    else localStorage.removeItem(SIGNED_IN_KEY);
  } catch {
    // Storage blocked: sign-in still works, it just loads a moment later next time.
  }
};
const wasSignedIn = () => {
  try {
    return localStorage.getItem(SIGNED_IN_KEY) === '1';
  } catch {
    return true;
  }
};
// Pages that need to know who is signed in before they can show anything.
const NEEDS_ACCOUNT = /^\/(account|cart|checkout|order-confirmation|admin)(\/|$)/;

/**
 * Runs start() now for a returning signed-in customer or on pages that need the account, and
 * otherwise once the page has loaded: when the browser is idle or at the first tap or key press.
 * Guests (most first visits) then don't download and run the sign-in library while the page
 * is still loading. Returns a function that cancels the wait.
 */
function whenNeeded(start) {
  if (wasSignedIn() || NEEDS_ACCOUNT.test(window.location.pathname)) {
    start();
    return () => {};
  }
  const events = ['pointerdown', 'keydown', 'touchstart'];
  const idle = window.requestIdleCallback ?? ((callback) => setTimeout(callback, 1500));
  const cancelIdle = window.cancelIdleCallback ?? clearTimeout;
  let handle;
  const go = () => {
    stop();
    start();
  };
  const stop = () => {
    events.forEach((name) => window.removeEventListener(name, go, true));
    window.removeEventListener('load', wait);
    cancelIdle(handle);
  };
  const wait = () => {
    handle = idle(go, { timeout: 3000 });
  };
  events.forEach((name) => window.addEventListener(name, go, { capture: true, passive: true }));
  if (document.readyState === 'complete') wait();
  else window.addEventListener('load', wait);
  return stop;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(isAuthConfigured);
  // The signed-in customer's business details, which unlock wholesale products.
  const [loaded, setLoaded] = useState({ uid: null, account: NO_ACCOUNT });
  // Who is signed in right now. A reply that arrives for someone else is dropped, and details are
  // only shown to the customer they belong to.
  const currentUid = useRef(null);
  // A sign-out on its way: signing in waits for it, so it can never sign out the next customer.
  const leaving = useRef(null);
  const setAccount = useCallback((uid, account) => {
    if (currentUid.current === uid) setLoaded({ uid, account });
  }, []);
  const account = useMemo(
    () => (!user ? NO_ACCOUNT : loaded.uid === user.uid ? loaded.account : { ...NO_ACCOUNT, status: 'loading' }),
    [user, loaded],
  );

  /** Switches to another customer, or to nobody: everything kept for the last one goes first. */
  const show = useCallback((next) => {
    const uid = next?.uid ?? null;
    if (currentUid.current !== uid) {
      forgetOrder();
      setLoaded({ uid: null, account: NO_ACCOUNT });
      customerCart.setUser(uid);
    }
    currentUid.current = uid;
    remember(Boolean(uid));
    setListOwner(uid);
    setUser(next);
  }, []);

  useEffect(() => {
    let unsubscribe = () => {};
    let cancelled = false;
    const stopWaiting = whenNeeded(() => loadAuthSdk().then((sdk) => {
      if (!sdk || cancelled) return;
      unsubscribe = sdk.onAuthStateChanged(sdk.auth, (next) => {
        if (leaving.current && next) return; // signing out: nobody is shown until it's done
        // Not asked for here: the session ended, or they signed out in another tab.
        if (!next && currentUid.current && !leaving.current && !onAdminPages()) toast('You’ve been signed out. Please sign in again to continue.', { tone: 'info' });
        show(next);
        setLoading(false);
      });
    }).catch(() => {
      // Sign-in couldn't be downloaded: carry on as a guest instead of waiting forever.
      if (!cancelled) setLoading(false);
    }));
    return () => {
      cancelled = true;
      stopWaiting();
      unsubscribe();
    };
  }, [show]);

  const loadAccount = useCallback(async (current) => {
    if (!current) return;
    setLoaded((previous) => ({ uid: current.uid, account: previous.uid === current.uid ? { ...previous.account, status: 'loading' } : { ...NO_ACCOUNT, status: 'loading' } }));
    try {
      // The profile is read straight from Firestore (no order server needed). A customer who
      // signs in for the first time gets one, so they appear in the admin's customer list.
      const profile = onAdminPages() ? await profiles.readProfile(current) : await profiles.ensureProfile(current);
      setAccount(current.uid, accountFrom(profile));
    } catch (error) {
      setAccount(current.uid, { ...NO_ACCOUNT, status: 'error', message: error.message });
    }
  }, [setAccount]);

  useEffect(() => {
    // Reacting to sign-in and sign-out: the account is fetched for whoever is signed in.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadAccount(user);
  }, [user, loadAccount]);

  const value = useMemo(
    () => ({
      user,
      loading,
      isAuthConfigured,
      account,
      // True when an admin has approved the customer's wholesale account.
      canBuyWholesale: Boolean(user && account.wholesale),
      reloadAccount: () => loadAccount(user),
      // "Remember me" keeps the session after the browser closes; otherwise it lasts for this tab session.
      // 'memory' (the admin dashboard) keeps it only until the page is refreshed or closed.
      async signIn(email, password, remember = true) {
        const sdk = await requireSdk();
        await leaving.current;
        const persistence = remember === 'memory' ? sdk.inMemoryPersistence : remember ? sdk.browserLocalPersistence : sdk.browserSessionPersistence;
        try {
          await sdk.setPersistence(sdk.auth, persistence);
          return (await sdk.signInWithEmailAndPassword(sdk.auth, email, password)).user;
        } catch (error) {
          throw friendly(error);
        }
      },
      async signInWithGoogle(remember = true) {
        const sdk = await requireSdk();
        if (leaving.current) await leaving.current;
        try {
          await sdk.setPersistence(sdk.auth, remember ? sdk.browserLocalPersistence : sdk.browserSessionPersistence);
          const result = await sdk.signInWithPopup(sdk.auth, new sdk.GoogleAuthProvider(), sdk.browserPopupRedirectResolver);
          if (sdk.getAdditionalUserInfo(result)?.isNewUser) sendWelcome(result.user);
        } catch (error) {
          throw friendly(error);
        }
      },
      async resetPassword(email) {
        const sdk = await requireSdk();
        try {
          await sdk.sendPasswordResetEmail(sdk.auth, email);
        } catch (error) {
          // Never tell a visitor whether an email address has an account.
          if (error.code === 'auth/user-not-found') return;
          throw friendly(error);
        }
      },
      /** Changes the password: Firebase asks for the current one first. */
      async changePassword(current, next) {
        const sdk = await requireSdk();
        const me = sdk.auth.currentUser;
        if (!me?.email) throw new Error('Please sign in first.');
        try {
          await sdk.reauthenticateWithCredential(me, sdk.EmailAuthProvider.credential(me.email, current));
        } catch (error) {
          if (['auth/invalid-credential', 'auth/wrong-password', 'auth/invalid-login-credentials'].includes(error.code)) throw new Error('Your current password isn’t right.', { cause: error });
          throw friendly(error);
        }
        try {
          await sdk.updatePassword(me, next);
        } catch (error) {
          throw friendly(error);
        }
      },
      /** Emails the link that confirms the customer's address. */
      async sendVerification() {
        const sdk = await requireSdk();
        try {
          await sdk.sendEmailVerification(sdk.auth.currentUser);
        } catch (error) {
          throw friendly(error);
        }
      },
      /**
       * Creates the account, then saves the business details when they were given.
       * Resolves with { verificationSent }: a failed email never undoes the new account.
       */
      async register({ name, email, password, phone = '', business }) {
        const sdk = await requireSdk();
        await leaving.current;
        let created;
        try {
          // Stay signed in, whatever an earlier sign-in in this tab chose.
          await sdk.setPersistence(sdk.auth, sdk.browserLocalPersistence);
          created = await sdk.createUserWithEmailAndPassword(sdk.auth, email, password);
        } catch (error) {
          throw friendly(error);
        }
        // The account exists from here on: neither of these may report it as "not created".
        await sdk.updateProfile(created.user, { displayName: name }).catch(() => {});
        const verificationSent = await sdk.sendEmailVerification(created.user).then(() => true, () => false);
        try {
          // The profile, with the shop details as a wholesale request when they were given.
          let profile = await profiles.ensureProfile(created.user, { name, phone });
          // The sign-in listener may have saved the profile first, before it knew the phone number.
          if (phone && profile.phone !== phone) profile = await profiles.saveDetails(created.user, profile, { name, phone });
          if (business) profile = await profiles.requestWholesale(created.user, profile, business);
          setAccount(created.user.uid, accountFrom(profile));
          sendWelcome(created.user);
          return { verificationSent };
        } catch (error) {
          const failure = new Error(`Your account was created, but we couldn’t save your details${error.message ? `: ${error.message}` : ''}. You can add them from your account page.`);
          failure.accountCreated = true;
          throw failure;
        }
      },
      /** Sends shop details as a wholesale request (an admin approves it). */
      async saveBusiness(details) {
        if (!user) throw new Error('Please sign in first.');
        const profile = await profiles.requestWholesale(user, account.profile, details);
        setAccount(user.uid, accountFrom(profile));
        return profile;
      },
      async withdrawWholesale() {
        if (!user) throw new Error('Please sign in first.');
        setAccount(user.uid, accountFrom(await profiles.withdrawWholesale(user, account.profile)));
      },
      /** Name and phone; the name also becomes the sign-in display name. */
      async saveDetails(details) {
        if (!user) throw new Error('Please sign in first.');
        const profile = await profiles.saveDetails(user, account.profile, details);
        const sdk = await requireSdk();
        if (details.name.trim() !== (user.displayName ?? '')) await sdk.updateProfile(user, { displayName: details.name.trim() }).catch(() => {});
        setAccount(user.uid, accountFrom(profile));
      },
      async saveAddresses(addresses) {
        if (!user) throw new Error('Please sign in first.');
        setAccount(user.uid, accountFrom(await profiles.saveAddresses(user, account.profile, addresses)));
      },
      /** The customer's own orders (from the order server, which leaves out staff-only details). */
      async loadOrders() {
        if (!user) throw new Error('Please sign in first.');
        return (await withToken(user, (token) => api('/api/account/orders', { token }))).orders;
      },
      async loadOrder(orderId) {
        if (!user) throw new Error('Please sign in first.');
        return (await withToken(user, (token) => api(`/api/account/orders/${encodeURIComponent(orderId)}`, { token }))).order;
      },
      /** The customer's own invoice or credit note as a PDF (the server checks the order is theirs). */
      async downloadInvoice(orderId, doc = 'invoice') {
        if (!user) throw new Error('Please sign in first.');
        return withToken(user, (token) => apiFile(`/api/account/orders/${encodeURIComponent(orderId)}/invoice.pdf${doc === 'credit-note' ? '?doc=credit-note' : ''}`, { token }));
      },
      /**
       * Signs out. The page forgets the customer at once (cart, account, lists, last order); the
       * saved cart stays in the database. A cart change still being saved gets a moment to finish.
       */
      signOut() {
        leaving.current ??= (async () => {
          try {
            show(null);
            const sdk = await requireSdk();
            // The stored session goes first, so closing the page now still leaves nobody signed in.
            await sdk.setPersistence(sdk.auth, sdk.inMemoryPersistence).catch(() => {});
            await Promise.race([customerCart.settled(), new Promise((done) => setTimeout(done, SAVE_WAIT))]);
            await sdk.signOut(sdk.auth);
            // Follow the other tabs again: this one signs in too when the customer does there.
            await sdk.setPersistence(sdk.auth, sdk.browserLocalPersistence).catch(() => {});
          } finally {
            leaving.current = null;
          }
        })();
        return leaving.current;
      },
      getToken: () => user?.getIdToken() ?? Promise.resolve(null),
    }),
    [user, loading, account, loadAccount, setAccount, show],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
