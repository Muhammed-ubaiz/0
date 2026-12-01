// Firebase Auth loads only when real web keys are set in frontend/.env:
//   VITE_FIREBASE_API_KEY=...
//   VITE_FIREBASE_APP_ID=...
const apiKey = import.meta.env.VITE_FIREBASE_API_KEY;
const appId = import.meta.env.VITE_FIREBASE_APP_ID;

export const isAuthConfigured = Boolean(apiKey && appId);

let sdk;

export function loadAuthSdk() {
  if (!isAuthConfigured) return Promise.resolve(null);
  sdk ??= Promise.all([import('firebase/app'), import('firebase/auth')]).then(([app, auth]) => {
    const instance = auth.getAuth(
      app.initializeApp({
        apiKey,
        appId,
        projectId: 'idealpack-store',
        authDomain: 'idealpack-store.firebaseapp.com',
      }),
    );
    // Development only: VITE_AUTH_EMULATOR=http://127.0.0.1:9099 uses the local Firebase Auth emulator
    // instead of real accounts. Production builds ignore it.
    const emulator = import.meta.env.DEV && import.meta.env.VITE_AUTH_EMULATOR;
    if (emulator) auth.connectAuthEmulator(instance, emulator, { disableWarnings: true });
    return { ...auth, auth: instance };
  });
  return sdk;
}
