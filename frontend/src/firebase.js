// Firebase loads only when real web keys are set in frontend/.env:
//   VITE_FIREBASE_API_KEY=...
//   VITE_FIREBASE_APP_ID=...
//   VITE_FIREBASE_STORAGE_BUCKET=... (optional; for admin image uploads)
// Each part (Auth, Firestore, Storage) is downloaded only when something first needs it.
const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
const appId = import.meta.env.VITE_FIREBASE_APP_ID;
const projectId = 'idealpack-store';

export const isAuthConfigured = Boolean(apiKey && appId);
export const isFirebaseConfigured = isAuthConfigured;

let appPromise;
let authPromise;
let firestorePromise;
let storagePromise;

// App Check (reCAPTCHA v3): only when a site key is set, so nothing changes until the rollout.
// Development can use a debug token registered in the Firebase console (VITE_APPCHECK_DEBUG_TOKEN).
const appCheckSiteKey = import.meta.env.VITE_APPCHECK_SITE_KEY;
let appCheckPromise;

/** The one Firebase app instance, shared by Auth, Firestore and Storage. */
function loadApp() {
  appPromise ??= import('firebase/app').then(async (app) => {
    const instance = app.initializeApp({
      apiKey,
      appId,
      projectId,
      authDomain: `${projectId}.firebaseapp.com`,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app`,
    });
    if (appCheckSiteKey) {
      if (import.meta.env.DEV && import.meta.env.VITE_APPCHECK_DEBUG_TOKEN) self.FIREBASE_APPCHECK_DEBUG_TOKEN = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN;
      appCheckPromise = import('firebase/app-check').then((sdk) => ({ sdk, appCheck: sdk.initializeAppCheck(instance, { provider: new sdk.ReCaptchaV3Provider(appCheckSiteKey), isTokenAutoRefreshEnabled: true }) }));
      // Auth, Firestore and Storage pick App Check up automatically once it's initialized.
      await appCheckPromise;
    }
    return instance;
  });
  return appPromise;
}

/** An App Check token for calls to the order server, or null when App Check isn't set up. Never throws. */
export async function appCheckToken() {
  if (!appCheckSiteKey || !isFirebaseConfigured) return null;
  try {
    await loadApp();
    const { sdk, appCheck } = await appCheckPromise;
    return (await sdk.getToken(appCheck, false)).token;
  } catch {
    return null;
  }
}

export function loadAuthSdk() {
  if (!isAuthConfigured) return Promise.resolve(null);
  authPromise ??= Promise.all([loadApp(), import('firebase/auth')]).then(([app, auth]) => {
    // Local storage first: it's where signing in saves the session, and a tab only notices a sign-in
    // or sign-out made in another tab in the storage it starts with. The others find older sessions
    // and those kept for one tab only.
    const instance = auth.initializeAuth(app, {
      persistence: [auth.browserLocalPersistence, auth.indexedDBLocalPersistence, auth.browserSessionPersistence],
      // No popupRedirectResolver here: it loads Firebase's sign-in iframe (about 96 KB) on every page.
      // Google sign-in passes it when used (AuthContext), so the iframe loads only then.
    });
    // Development only: VITE_AUTH_EMULATOR=http://127.0.0.1:9099 uses the local Firebase Auth emulator
    // instead of real accounts. Production builds ignore it.
    const emulator = import.meta.env.DEV && import.meta.env.VITE_AUTH_EMULATOR;
    if (emulator) auth.connectAuthEmulator(instance, emulator, { disableWarnings: true });
    return { ...auth, auth: instance };
  });
  authPromise.catch(() => {
    authPromise = undefined; // try again next time
  });
  return authPromise;
}

/**
 * Firestore (the "lite" build: plain reads, writes and transactions, no live listeners,
 * so the store stays small). Development: VITE_FIRESTORE_EMULATOR=127.0.0.1:8080.
 */
export function loadFirestore() {
  if (!isFirebaseConfigured) return Promise.resolve(null);
  firestorePromise ??= Promise.all([loadApp(), import('firebase/firestore/lite')]).then(([app, fs]) => {
    const db = fs.getFirestore(app);
    const emulator = import.meta.env.DEV && import.meta.env.VITE_FIRESTORE_EMULATOR;
    if (emulator) {
      const [host, port] = emulator.split(':');
      fs.connectFirestoreEmulator(db, host, Number(port));
    }
    return { ...fs, db };
  });
  return firestorePromise;
}

/**
 * The full Firestore SDK, for the cart's live updates (the "lite" build above can't listen).
 * Downloaded only once a customer is signed in. Nothing is cached on disk, so no cart stays
 * behind on a shared computer.
 */
let liveFirestorePromise;
export function loadLiveFirestore() {
  if (!isFirebaseConfigured) return Promise.resolve(null);
  // Auth first, so every request carries the signed-in user's token.
  liveFirestorePromise ??= Promise.all([loadApp(), import('firebase/firestore'), loadAuthSdk()]).then(([app, fs]) => {
    const db = fs.initializeFirestore(app, { localCache: fs.memoryLocalCache() });
    const emulator = import.meta.env.DEV && import.meta.env.VITE_FIRESTORE_EMULATOR;
    if (emulator) {
      const [host, port] = emulator.split(':');
      fs.connectFirestoreEmulator(db, host, Number(port));
    }
    return { ...fs, db };
  });
  liveFirestorePromise.catch(() => {
    liveFirestorePromise = undefined; // try again next time (for example after a lost connection)
  });
  return liveFirestorePromise;
}

export function loadStorage() {
  if (!isFirebaseConfigured) return Promise.resolve(null);
  storagePromise ??= Promise.all([loadApp(), import('firebase/storage')]).then(([app, st]) => ({ ...st, storage: st.getStorage(app) }));
  return storagePromise;
}
