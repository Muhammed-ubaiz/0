// Bundles the emulator tests with Vite (the dashboard code imports JSON and Vite-only modules),
// swapping src/firebase.js for tests/emulator/firebase-emulator.js, then runs them with node --test.
//
// Run from frontend/ (needs Java for the Firestore emulator):
//   npm run test:emulator
// which starts the Auth and Firestore emulators with firestore.rules under the demo-idealpack
// project, runs this script, and stops them. Nothing reaches a real Firebase project.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const outDir = path.join(root, 'node_modules/.cache/admin-emulator-tests');

await build({
  configFile: false,
  root,
  logLevel: 'warn',
  resolve: {
    // Every `import … from '../firebase'` (src/admin, src/lib) gets the emulator-only stand-in.
    alias: [{ find: /^\.\.\/firebase$/, replacement: path.join(here, 'firebase-emulator.js') }],
  },
  build: {
    ssr: path.join(here, 'admin.emulator.test.mjs'),
    outDir,
    emptyOutDir: true,
    target: 'node22',
    rollupOptions: { output: { entryFileNames: 'admin.emulator.test.mjs' } },
  },
});

const result = spawnSync(process.execPath, ['--test', '--test-reporter=spec', path.join(outDir, 'admin.emulator.test.mjs')], {
  stdio: 'inherit',
  env: { ...process.env, BACKEND_DIR: path.resolve(root, '../backend') },
});
process.exit(result.status ?? 1);
