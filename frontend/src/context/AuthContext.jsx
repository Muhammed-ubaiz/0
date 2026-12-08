import { useCallback, useEffect, useMemo, useState } from 'react';
import { isAuthConfigured, loadAuthSdk } from '../firebase';
import { api } from '../lib/api';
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

async function requireSdk() {
  const sdk = await loadAuthSdk();
  if (!sdk) throw new Error('Sign-in is not available yet. Please contact us to place your order.');
  return sdk;
}

// No business details loaded (signed out, or not fetched yet).
const NO_ACCOUNT = { status: 'none', profile: null, wholesale: false };

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(isAuthConfigured);
  // The signed-in customer's business details, which unlock wholesale products.
  const [account, setAccount] = useState(NO_ACCOUNT);

  useEffect(() => {
    let unsubscribe = () => {};
    let cancelled = false;
    loadAuthSdk().then((sdk) => {
      if (!sdk || cancelled) return;
      unsubscribe = sdk.onAuthStateChanged(sdk.auth, (next) => {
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
    if (!current) {
      setAccount(NO_ACCOUNT);
      return;
    }
    setAccount((previous) => ({ ...previous, status: 'loading' }));
    try {
      const data = await api('/api/account', { token: await current.getIdToken() });
      setAccount({ status: 'ready', profile: data.profile, wholesale: Boolean(data.wholesale) });
    } catch {
      setAccount({ status: 'error', profile: null, wholesale: false });
    }
  }, []);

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
      // True when the signed-in customer has a business account with a shop address.
      canBuyWholesale: Boolean(user && account.wholesale),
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
          await sdk.signInWithPopup(sdk.auth, new sdk.GoogleAuthProvider());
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
      async register(name, email, password, business) {
        const sdk = await requireSdk();
        let created;
        try {
          created = await sdk.createUserWithEmailAndPassword(sdk.auth, email, password);
          await sdk.updateProfile(created.user, { displayName: name });
          await sdk.sendEmailVerification(created.user);
        } catch (error) {
          throw friendly(error);
        }
        if (business) {
          try {
            const data = await api('/api/account', { method: 'PUT', token: await created.user.getIdToken(), body: business });
            setAccount({ status: 'ready', profile: data.profile, wholesale: Boolean(data.wholesale) });
          } catch (error) {
            const failure = new Error(`Your account was created, but we couldn’t save your shop details${error.message ? `: ${error.message}` : ''}. You can add them from your account page.`);
            failure.accountCreated = true;
            throw failure;
          }
        }
      },
      /** Saves or updates the signed-in customer's business details. */
      async saveBusiness(details) {
        if (!user) throw new Error('Please sign in first.');
        const data = await api('/api/account', { method: 'PUT', token: await user.getIdToken(), body: details });
        setAccount({ status: 'ready', profile: data.profile, wholesale: Boolean(data.wholesale) });
        return data.profile;
      },
      async signOut() {
        const sdk = await requireSdk();
        await sdk.signOut(sdk.auth);
      },
      getToken: () => user?.getIdToken() ?? Promise.resolve(null),
    }),
    [user, loading, account],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
