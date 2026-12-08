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

/** The one Firebase app instance, shared by Auth, Firestore and Storage. */
function loadApp() {
  appPromise ??= import('firebase/app').then((app) =>
    app.initializeApp({
      apiKey,
      appId,
      projectId,
      authDomain: `${projectId}.firebaseapp.com`,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || `${projectId}.firebasestorage.app`,
    }),
  );
  return appPromise;
}

export function loadAuthSdk() {
  if (!isAuthConfigured) return Promise.resolve(null);
  authPromise ??= Promise.all([loadApp(), import('firebase/auth')]).then(([app, auth]) => {
    const instance = auth.getAuth(app);
    // Development only: VITE_AUTH_EMULATOR=http://127.0.0.1:9099 uses the local Firebase Auth emulator
    // instead of real accounts. Production builds ignore it.
    const emulator = import.meta.env.DEV && import.meta.env.VITE_AUTH_EMULATOR;
    if (emulator) auth.connectAuthEmulator(instance, emulator, { disableWarnings: true });
    return { ...auth, auth: instance };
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

export function loadStorage() {
  if (!isFirebaseConfigured) return Promise.resolve(null);
  storagePromise ??= Promise.all([loadApp(), import('firebase/storage')]).then(([app, st]) => ({ ...st, storage: st.getStorage(app) }));
  return storagePromise;
}
