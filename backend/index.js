// Cloud Functions entry point: the same Express app as `npm start`, served as one HTTPS
// function. Firebase Hosting sends https://idealpack-store.web.app/api/** to it (firebase.json),
// so the website and the API share one address: no CORS or CSP changes, no localhost.
import { onRequest } from 'firebase-functions/v2/https';
import { app } from './server.js';

export const api = onRequest(
  {
    region: 'us-central1', // next to Firestore (nam5)
    // One full CPU so an instance can serve several requests at once (concurrency).
    cpu: 1,
    memory: '512MiB',
    timeoutSeconds: 60,
    // A ceiling on cost and on abuse: at most this many instances at once. No instance is
    // kept warm (minInstances 0), so an idle store costs nothing to run.
    maxInstances: 3,
    concurrency: 40,
    // The Express app has its own CORS allow-list (server.js); the wrapper must not add a
    // permissive one on top of it.
    cors: false,
  },
  app,
);
