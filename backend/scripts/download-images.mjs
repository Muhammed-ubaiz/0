// Copies every catalogue image off the old Shopify store, for self-hosting. It only reads the live
// catalogue (public Firestore reads) and writes local files: nothing in the database changes.
//
//   node scripts/download-images.mjs [--out ../image-migration] [--concurrency 6]
//
// For each image it keeps the original file (masters/) and WebP copies at the widths the site asks
// for (webp/<name>-<width>.webp; a copy is never enlarged past the original), then checks every file: it must be
// a real image of the expected type, and each copy must keep the original's aspect ratio. Run it
// again to resume: files already there and valid are not downloaded again.
//
// The result is manifest.json: every image, the products/categories/banners that use it (with the
// gallery position), and where its copies are. The website maps old URLs to these copies by file
// name (frontend/src/lib/catalog.js imageUrl), so no product record has to be rewritten.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const WIDTHS = [160, 320, 480, 640, 960, 1600];
const PROJECT = 'idealpack-store';
const STORE_FILES = /^https?:\/\/(www\.)?idealpackstore\.com\/cdn\/shop\/files\//;
const SHOPIFY_FILES = 'https://cdn.shopify.com/s/files/1/0978/4895/1101/files/';

/** The file name an image is stored under: the Shopify file name without its extension. */
export const imageName = (url) => decodeURIComponent(new URL(url).pathname.split('/').pop()).replace(/\.[a-z0-9]+$/i, '');
export const isOldStoreImage = (url) => typeof url === 'string' && (STORE_FILES.test(url) || url.includes('cdn.shopify.com/s/files/'));
const sourceUrl = (url) => url.replace(STORE_FILES, SHOPIFY_FILES).split('?')[0];

/** Width, height and type of a PNG, JPEG, GIF or WebP file, or null if it isn't one. */
export function imageInfo(buffer) {
  const b = buffer;
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { type: 'png', width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  if (b.length > 10 && b.toString('ascii', 0, 3) === 'GIF') return { type: 'gif', width: b.readUInt16LE(6), height: b.readUInt16LE(8) };
  if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = b.toString('ascii', 12, 16);
    if (chunk === 'VP8 ') return { type: 'webp', width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (chunk === 'VP8L') {
      const bits = b.readUInt32LE(21);
      return { type: 'webp', width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8X') return { type: 'webp', width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
    return null;
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i += 1; continue; }
      const marker = b[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      const length = b.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { type: 'jpeg', width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
      i += 2 + length;
    }
  }
  return null;
}

/**
 * Every standard width is made for every image, so the site can ask for any of them without
 * knowing how big the original is. Shopify doesn't enlarge: a copy asked wider than the
 * original comes back at the original's size.
 */
export const widthsFor = () => WIDTHS;

async function liveRecords() {
  const base = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
  const value = (v) => {
    if ('stringValue' in v) return v.stringValue;
    if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(value);
    if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, value(x)]));
    return v.integerValue ?? v.doubleValue ?? v.booleanValue ?? v.timestampValue ?? null;
  };
  const read = async (collection, where) => {
    const res = await fetch(`${base}:runQuery`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: collection }], ...(where ? { where } : {}) } }) });
    const rows = await res.json();
    if (!res.ok) throw new Error(`${collection}: ${JSON.stringify(rows).slice(0, 200)}`);
    return rows.filter((row) => row.document).map((row) => ({ id: row.document.name.split('/').pop(), ...value({ mapValue: row.document }) }));
  };
  const active = { fieldFilter: { field: { fieldPath: 'status' }, op: 'EQUAL', value: { stringValue: 'active' } } };
  const [products, categories, banners] = await Promise.all([read('products', active), read('categories'), read('banners').catch(() => [])]);
  return { products, categories, banners };
}

/** Every old-store image with the records that use it. */
export function collectImages({ products, categories, banners }) {
  const images = new Map();
  const use = (url, by) => {
    if (!isOldStoreImage(url)) return;
    const name = imageName(url);
    const entry = images.get(name) ?? { name, url, source: sourceUrl(url), usedBy: [] };
    entry.usedBy.push(by);
    images.set(name, entry);
  };
  for (const p of products) [...new Set([p.image, ...(p.images ?? [])].filter(Boolean))].forEach((url, position) => use(url, { products: p.handle ?? p.id, position, main: url === p.image }));
  for (const c of categories) use(c.image, { categories: c.handle ?? c.id });
  for (const b of banners) ['desktopImage', 'mobileImage', 'image'].forEach((field) => use(b[field], { banners: b.id, field }));
  return [...images.values()];
}

async function fetchFile(url, accept) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const res = await fetch(url, { headers: { accept }, signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (error) {
      if (attempt >= 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
    }
  }
}

const validFile = (file, type) => {
  try {
    const info = imageInfo(fs.readFileSync(file));
    return info?.type === type ? info : null;
  } catch {
    return null;
  }
};

async function processImage(entry, out) {
  const masterExt = path.extname(new URL(entry.source).pathname).toLowerCase().replace('.jpg', '.jpeg') || '.img';
  const masterFile = path.join(out, 'masters', `${entry.name}${masterExt}`);
  let master = fs.existsSync(masterFile) ? imageInfo(fs.readFileSync(masterFile)) : null;
  if (!master) {
    const buffer = await fetchFile(entry.source, 'image/png,image/jpeg,image/gif,*/*;q=0.1');
    master = imageInfo(buffer);
    if (!master) throw new Error('the original is not a readable image');
    fs.writeFileSync(masterFile, buffer);
  }
  const copies = [];
  for (const width of widthsFor(master.width)) {
    const file = path.join(out, 'webp', `${entry.name}-${width}.webp`);
    let info = validFile(file, 'webp');
    if (!info) {
      const buffer = await fetchFile(`${entry.source}?width=${width}&format=webp`, 'image/webp');
      info = imageInfo(buffer);
      if (info?.type !== 'webp') throw new Error(`the ${width} px copy is not WebP`);
      fs.writeFileSync(file, buffer);
    }
    const ratio = Math.abs(info.width / info.height - master.width / master.height) / (master.width / master.height);
    copies.push({ width, file: `webp/${entry.name}-${width}.webp`, actualWidth: info.width, height: info.height, bytes: fs.statSync(file).size, ratioOk: ratio < 0.02 });
  }
  return { master: { file: `masters/${entry.name}${masterExt}`, type: master.type, width: master.width, height: master.height, bytes: fs.statSync(masterFile).size }, copies };
}

async function main() {
  const args = process.argv.slice(2);
  const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
  const out = path.resolve(option('out', fileURLToPath(new URL('../../image-migration', import.meta.url))));
  const concurrency = Number(option('concurrency', 6));
  ['masters', 'webp'].forEach((dir) => fs.mkdirSync(path.join(out, dir), { recursive: true }));

  const records = await liveRecords();
  const images = collectImages(records);
  console.log(`${records.products.length} products, ${records.categories.length} categories, ${records.banners.length} banners: ${images.length} images on the old store.`);
  const results = [];
  let next = 0;
  let done = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next < images.length) {
      const entry = images[next++];
      try {
        results.push({ ...entry, ...(await processImage(entry, out)), ok: true });
      } catch (error) {
        results.push({ ...entry, ok: false, error: error.message });
      }
      done += 1;
      if (done % 50 === 0) console.log(`  ${done} / ${images.length}`);
    }
  }));
  results.sort((a, b) => a.name.localeCompare(b.name));
  const verified = results.filter((r) => r.ok && r.copies.length && r.copies.every((c) => c.ratioOk));
  const failed = results.filter((r) => !verified.includes(r));
  const sum = (list) => list.reduce((total, n) => total + n, 0);
  const summary = {
    createdAt: new Date().toISOString(),
    images: results.length,
    verified: verified.length,
    failed: failed.length,
    copies: sum(results.map((r) => r.copies?.length ?? 0)),
    masterMegabytes: +(sum(results.map((r) => r.master?.bytes ?? 0)) / 1048576).toFixed(1),
    webpMegabytes: +(sum(results.flatMap((r) => (r.copies ?? []).map((c) => c.bytes))) / 1048576).toFixed(1),
    widths: WIDTHS,
  };
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ ...summary, images: results }, null, 1));
  console.log(summary);
  failed.forEach((r) => console.log(`  NOT VERIFIED ${r.name}: ${r.error ?? 'aspect ratio changed'}`));
  if (failed.length) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
