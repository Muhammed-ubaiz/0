// Firestore backup and restore through the Admin SDK (works on the free Spark plan with a
// service account key; see LAUNCH_CHECKLIST.md for the managed exports Blaze adds).
//
//   node scripts/backup.js export <folder> [--collections products,categories]
//   node scripts/backup.js import <folder> --project <projectId> [--collections ...]
//
// - The backup folder must be OUTSIDE this repository: it holds customers, orders and other
//   personal data and must never be committed. Store it encrypted (for example a BitLocker or
//   FileVault drive, or an encrypted cloud folder) and delete old copies.
// - Each collection is one JSON file, with a manifest of document counts and SHA-256 checksums.
// - A restore writes every document back as it was (overwriting documents with the same id; it
//   never deletes others). It asks for the project id on the command line, and refuses the
//   production project unless ALLOW_PRODUCTION_RESTORE=yes is also set.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { admin, hasCredentials, projectId } from '../firebaseConfig.js';

export const COLLECTIONS = ['products', 'categories', 'banners', 'settings', 'privateSettings', 'orders', 'customers', 'inquiries', 'coupons', 'couponUses', 'couponRedemptions', 'inventoryMovements', 'invoices', 'counters', 'emails', 'admins', 'auditLogs'];
const PRODUCTION = 'idealpack-store';
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

function parseArgs(argv) {
  const [command, folder, ...rest] = argv;
  const options = {};
  for (let i = 0; i < rest.length; i += 2) options[rest[i].replace(/^--/, '')] = rest[i + 1];
  return { command, folder, collections: options.collections ? options.collections.split(',').map((name) => name.trim()).filter(Boolean) : COLLECTIONS, project: options.project };
}

function insideRepo(folder) {
  const relative = path.relative(repoRoot, path.resolve(folder));
  return !relative.startsWith('..') && !path.isAbsolute(relative);
}

export async function exportCollections(db, folder, collections) {
  fs.mkdirSync(folder, { recursive: true });
  const manifest = { project: projectId, createdAt: new Date().toISOString(), collections: {} };
  for (const name of collections) {
    const docs = (await db.collection(name).get()).docs.map((doc) => ({ id: doc.id, data: doc.data() }));
    const text = JSON.stringify(docs, null, 1);
    fs.writeFileSync(path.join(folder, `${name}.json`), text);
    manifest.collections[name] = { documents: docs.length, sha256: sha256(text) };
  }
  fs.writeFileSync(path.join(folder, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

export async function importCollections(db, folder, collections) {
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
  const restored = {};
  for (const name of collections) {
    const file = path.join(folder, `${name}.json`);
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    if (manifest.collections[name] && sha256(text) !== manifest.collections[name].sha256) throw new Error(`${name}.json does not match its checksum: the backup is damaged or was edited.`);
    const docs = JSON.parse(text);
    for (let i = 0; i < docs.length; i += 400) {
      const batch = db.batch();
      docs.slice(i, i + 400).forEach(({ id, data }) => batch.set(db.collection(name).doc(id), data));
      await batch.commit();
    }
    restored[name] = docs.length;
  }
  return restored;
}

async function main() {
  const { command, folder, collections, project } = parseArgs(process.argv.slice(2));
  if (!['export', 'import'].includes(command) || !folder) {
    console.error('Usage: node scripts/backup.js export <folder> [--collections a,b]\n       node scripts/backup.js import <folder> --project <projectId> [--collections a,b]');
    process.exit(1);
  }
  if (insideRepo(folder)) {
    console.error('Choose a folder outside the repository: backups contain personal data and must never be committed.');
    process.exit(1);
  }
  const unknown = collections.filter((name) => !COLLECTIONS.includes(name));
  if (unknown.length) {
    console.error(`Unknown collections: ${unknown.join(', ')}`);
    process.exit(1);
  }
  if (!hasCredentials) {
    console.error('This needs server credentials (backend/serviceAccountKey.json or GOOGLE_APPLICATION_CREDENTIALS), or the Firestore emulator.');
    process.exit(1);
  }
  const db = admin.firestore();
  if (command === 'export') {
    const manifest = await exportCollections(db, folder, collections);
    console.log(`Exported ${Object.values(manifest.collections).reduce((sum, c) => sum + c.documents, 0)} documents from ${projectId} to ${folder}. Keep it encrypted; it holds personal data.`);
  } else {
    if (project !== projectId) {
      console.error(`To restore into "${projectId}", repeat its id: --project ${projectId}`);
      process.exit(1);
    }
    if (projectId === PRODUCTION && !process.env.FIRESTORE_EMULATOR_HOST && process.env.ALLOW_PRODUCTION_RESTORE !== 'yes') {
      console.error('Restoring into production also needs ALLOW_PRODUCTION_RESTORE=yes. Take a fresh export first.');
      process.exit(1);
    }
    const restored = await importCollections(db, folder, collections);
    console.log(`Restored ${Object.entries(restored).map(([name, count]) => `${name}: ${count}`).join(', ')} into ${projectId}.`);
  }
  process.exit(0);
}

const runDirectly = Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (runDirectly) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
