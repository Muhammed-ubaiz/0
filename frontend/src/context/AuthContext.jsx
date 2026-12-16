import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isAuthConfigured, loadAuthSdk } from '../firebase';
import { api, apiFile } from '../lib/api';
import * as profiles from '../lib/customerProfile';
import { setListOwner } from '../lib/storedList';
import { AuthContext } from './auth';

const MESSAGES = {
  'auth/invalid-credential': 'That email and password do not match. Check the email, or use “Forgot password?” to set a new password.',
  'auth/wrong-password': 'That email and password do not match.',
  'auth/user-not-found': 'That email and password do not match.',
  'auth/email-already-in-use': 'An account with this email already exists. Try signing in.',
  'auth/weak-password': 'Please use a password of at least 6 characters.',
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
  const message = MESSAGES[error.code] || `Sign-in failed${error.code ? ` (${error.code.replace('auth/', '')})` : ''}. Please try again.`;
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

// No profile loaded (signed out, or not fetched yet).
const NO_ACCOUNT = { status: 'none', profile: null, wholesale: false, wholesaleStatus: 'none' };
const accountFrom = (profile) => ({ status: 'ready', profile, wholesale: profiles.wholesaleStatusOf(profile) === 'approved', wholesaleStatus: profiles.wholesaleStatusOf(profile) });
// Staff sign in to /admin with the same Firebase project; they aren't store customers.
const onAdminPages = () => typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(isAuthConfigured);
  // The signed-in customer's business details, which unlock wholesale products.
  const [loaded, setLoaded] = useState({ uid: null, account: NO_ACCOUNT });
  // Who is signed in right now. A reply that arrives for someone else is dropped, and details are
  // only shown to the customer they belong to.
  const currentUid = useRef(null);
  const setAccount = useCallback((uid, account) => {
    if (currentUid.current === uid) setLoaded({ uid, account });
  }, []);
  const account = useMemo(
    () => (!user ? NO_ACCOUNT : loaded.uid === user.uid ? loaded.account : { ...NO_ACCOUNT, status: 'loading' }),
    [user, loaded],
  );

  useEffect(() => {
    let unsubscribe = () => {};
    let cancelled = false;
    loadAuthSdk().then((sdk) => {
      if (!sdk || cancelled) return;
      unsubscribe = sdk.onAuthStateChanged(sdk.auth, (next) => {
        currentUid.current = next?.uid ?? null;
        setListOwner(next?.uid);
        setUser(next);
        setLoading(false);
      });
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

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
        try {
          await sdk.setPersistence(sdk.auth, remember ? sdk.browserLocalPersistence : sdk.browserSessionPersistence);
          const result = await sdk.signInWithPopup(sdk.auth, new sdk.GoogleAuthProvider());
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
          throw friendly(error);
        }
      },
      /** Creates the account, then saves the business details when they were given. */
      async register({ name, email, password, phone = '', business }) {
        const sdk = await requireSdk();
        let created;
        try {
          created = await sdk.createUserWithEmailAndPassword(sdk.auth, email, password);
          await sdk.updateProfile(created.user, { displayName: name });
          await sdk.sendEmailVerification(created.user);
        } catch (error) {
          throw friendly(error);
        }
        try {
          // The profile, with the shop details as a wholesale request when they were given.
          let profile = await profiles.ensureProfile(created.user, { name, phone });
          // The sign-in listener may have saved the profile first, before it knew the phone number.
          if (phone && profile.phone !== phone) profile = await profiles.saveDetails(created.user, profile, { name, phone });
          if (business) profile = await profiles.requestWholesale(created.user, profile, business);
          setAccount(created.user.uid, accountFrom(profile));
          sendWelcome(created.user);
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
        return (await api('/api/account/orders', { token: await user.getIdToken() })).orders;
      },
      async loadOrder(orderId) {
        if (!user) throw new Error('Please sign in first.');
        return (await api(`/api/account/orders/${encodeURIComponent(orderId)}`, { token: await user.getIdToken() })).order;
      },
      /** The customer's own invoice or credit note as a PDF (the server checks the order is theirs). */
      async downloadInvoice(orderId, doc = 'invoice') {
        if (!user) throw new Error('Please sign in first.');
        return apiFile(`/api/account/orders/${encodeURIComponent(orderId)}/invoice.pdf${doc === 'credit-note' ? '?doc=credit-note' : ''}`, { token: await user.getIdToken() });
      },
      async signOut() {
        const sdk = await requireSdk();
        await sdk.signOut(sdk.auth);
      },
      getToken: () => user?.getIdToken() ?? Promise.resolve(null),
    }),
    [user, loading, account, loadAccount, setAccount],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
