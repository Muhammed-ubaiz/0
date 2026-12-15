// Stand-in for src/firebase.js in the emulator tests: the same exports, but always wired to the
// local Firebase Emulators under a "demo-" project. The Firebase SDK never contacts real servers
// for demo- projects, so these tests cannot touch the production database even if misconfigured.
import { initializeApp, setLogLevel } from 'firebase/app';
import * as authSdk from 'firebase/auth';
import * as fsSdk from 'firebase/firestore/lite';

export const PROJECT_ID = 'demo-idealpack';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
const FIRESTORE_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';

// The role tests expect refusals; without this the SDK prints each one as an error.
setLogLevel('silent');

export const isAuthConfigured = true;
export const isFirebaseConfigured = true;

const app = initializeApp({ apiKey: 'demo-key', appId: 'demo-app', projectId: PROJECT_ID });
const auth = authSdk.getAuth(app);
authSdk.connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
const db = fsSdk.getFirestore(app);
const [host, port] = FIRESTORE_HOST.split(':');
fsSdk.connectFirestoreEmulator(db, host, Number(port));

export const loadAuthSdk = () => Promise.resolve({ ...authSdk, auth });
export const loadFirestore = () => Promise.resolve({ ...fsSdk, db });
export const loadStorage = () => Promise.resolve(null);

/** Signs the shared test app in as one account; Firestore requests then carry its token. */
export async function signInAs(email, password) {
  if (auth.currentUser) await authSdk.signOut(auth);
  return (await authSdk.signInWithEmailAndPassword(auth, email, password)).user;
}
