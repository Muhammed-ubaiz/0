// Stand-in for src/firebase.js in the emulator tests: the same exports, but always wired to the
// local Firebase Emulators under a "demo-" project. The Firebase SDK never contacts real servers
// for demo- projects, so these tests cannot touch the production database even if misconfigured.
import { initializeApp, setLogLevel } from 'firebase/app';
import * as authSdk from 'firebase/auth';
import * as fsSdk from 'firebase/firestore/lite';
import * as stSdk from 'firebase/storage';

export const PROJECT_ID = 'demo-idealpack';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FIRESTORE_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
const STORAGE_HOST = process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199';

// The role tests expect refusals; without this the SDK prints each one as an error.
setLogLevel('silent');

export const isAuthConfigured = true;
export const isFirebaseConfigured = true;

const app = initializeApp({ apiKey: 'demo-key', appId: 'demo-app', projectId: PROJECT_ID, storageBucket: `${PROJECT_ID}.appspot.com` });
const auth = authSdk.getAuth(app);
authSdk.connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
const db = fsSdk.getFirestore(app);
const [host, port] = FIRESTORE_HOST.split(':');
fsSdk.connectFirestoreEmulator(db, host, Number(port));

export const loadAuthSdk = () => Promise.resolve({ ...authSdk, auth });
export const loadFirestore = () => Promise.resolve({ ...fsSdk, db });
const storage = stSdk.getStorage(app);
const [storageHost, storagePort] = STORAGE_HOST.split(':');
stSdk.connectStorageEmulator(storage, storageHost, Number(storagePort));
export const loadStorage = () => Promise.resolve({ ...stSdk, storage });

/** Signs the shared test app in as one account; Firestore requests then carry its token. */
export async function signInAs(email, password) {
  if (auth.currentUser) await authSdk.signOut(auth);
  return (await authSdk.signInWithEmailAndPassword(auth, email, password)).user;
}

/** Signs the shared test app out (requests then go unauthenticated). */
export async function signOutAll() {
  if (auth.currentUser) await authSdk.signOut(auth);
}

/** App Check is off in the emulator tests (same as src/firebase.js without a site key). */
export const appCheckToken = () => Promise.resolve(null);
