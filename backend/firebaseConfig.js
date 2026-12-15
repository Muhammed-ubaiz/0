// The server's Firebase Admin connection. Uses the modular Admin SDK (firebase-admin/app and
// friends; the older `admin.auth()`-style namespace was removed in firebase-admin 13+), and
// exports a small `admin` object with the same calls the rest of the backend already uses.
import { applicationDefault, cert, getApp, initializeApp } from 'firebase-admin/app';
import { getAppCheck } from 'firebase-admin/app-check';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const projectId = process.env.FIREBASE_PROJECT_ID || 'idealpack-store';

let db = null;
let isFirebaseConnected = false;
// True only with real credentials or the Firestore emulator: then the backend stores data in Firestore.
let hasCredentials = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const storageBucket = process.env.FIREBASE_STORAGE_BUCKET || undefined;

/** The Admin SDK services, called the same way as before: admin.auth(), admin.firestore(), ... */
const admin = {
  app: () => getApp(),
  auth: () => getAuth(),
  firestore: () => getFirestore(),
  appCheck: () => getAppCheck(),
  storage: () => getStorage(),
};

try {
  const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_KEY || path.join(__dirname, 'serviceAccountKey.json');

  if (fs.existsSync(serviceAccountPath)) {
    const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
    initializeApp({
      credential: cert(serviceAccount),
      projectId: serviceAccount.project_id || projectId,
      storageBucket,
    });
    hasCredentials = true;
    db = getFirestore();
    isFirebaseConnected = true;
    console.log(`[Firebase] Initialized with service account for project: ${projectId}`);
  } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    initializeApp({
      credential: applicationDefault(),
      projectId,
      storageBucket,
    });
    hasCredentials = true;
    db = getFirestore();
    isFirebaseConnected = true;
    console.log(`[Firebase] Initialized with application default credentials for project: ${projectId}`);
  } else {
    // Initialize with project ID default. On Google Cloud (Cloud Functions / Cloud Run, which
    // set K_SERVICE) this picks up the runtime's own service account automatically, so no key
    // file is needed or deployed. The local emulator also sets K_SERVICE; STORE_DRIVER=file
    // keeps emulator tests off the production database.
    try {
      initializeApp({
        projectId,
        storageBucket,
      });
      db = getFirestore();
      isFirebaseConnected = true;
      if (process.env.K_SERVICE && !process.env.FUNCTIONS_EMULATOR) hasCredentials = true;
      console.log(`[Firebase] Initialized with projectId: ${projectId}${hasCredentials ? ' (Google Cloud runtime credentials)' : ''}`);
    } catch (err) {
      console.warn(`[Firebase] Cloud connection fallback: local mode enabled (${err.message})`);
    }
  }
} catch (error) {
  console.warn(`[Firebase] Notice: ${error.message}. Running in local storage fallback mode.`);
}

export { admin, db, hasCredentials, isFirebaseConnected, projectId, storageBucket };
