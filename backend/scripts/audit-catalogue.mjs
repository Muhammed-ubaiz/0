// Product catalogue audit and dry-run correction plan. It only reads files: nothing is written to
// any database, and no network call is made.
//
//   node scripts/audit-catalogue.mjs --live <products.json> --categories <categories.json>
//        [--source <source-catalogue.json>] [--out ../reports/product-data]
//
//   live:   the product records as they are in Firestore (the file backup.js exports, or a plain list)
//   source: the products of the original store, the only verified reference for prices, options and
//           pack sizes. Without it the catalogue is audited, but no corrections are proposed.
//
// It writes audit.csv (every finding), audit.md (the summary) and migration-plan.json (what
// migrate-products.mjs would change, with the value before and after). A fact that the original
// store contradicts or doesn't give is never filled in: it is listed for the owner to decide.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { channelOf, formatAED, isPackQuantity, isValidPrice, originalPrice, packCounts, packLabel, packOf, productWarnings, specsOf, variantsOf } from '../lib/productData.js';
import { decodeEntities } from '../lib/text.js';
import { productInput } from '../lib/validate.js';

const WHOLESALE_TYPE = 'Wholesale Packaging';
// An original price this far above the selling price looks like a typing mistake.
const SUSPICIOUS_DISCOUNT = 0.6;

const text = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** What the original store's description says is in one pack: a number, null (nothing), or NaN (unclear). */
export function statedPack(description) {
  const match = String(description ?? '').match(/pack size:\s*(.*?)(?:\n|material:|item #|$)/i);
  if (!match) return null;
  if (/\d\s*or\s*\d/i.test(match[1])) return NaN;
  const number = match[1].match(/\d[\d,]*/);
  return number ? Number(number[0].replace(/,/g, '')) : NaN;
}

/** The original store's options as our variants. Names stay as written; plain pack counts get a unit and a pack quantity. */
export function sourceVariants(source) {
  if (!source || (source.variants?.length ?? 0) < 2) return [];
  const packs = /package|pack/i.test(source.option ?? '') && source.variants.every((variant) => isPackQuantity(variant.name));
  return source.variants.map((variant) => ({
    name: packs ? `${variant.name} pcs` : variant.name,
    sku: variant.sku ?? '',
    price: variant.price,
    packQuantity: packs ? Number(variant.name) : null,
    stock: variant.available ? null : 0,
  }));
}

/** Product names that describe something else than the category they are in. Only clear cases, for a person to check. */
const CATEGORY_CHECKS = [
  [/\b(stainless|porcelain|melamine|wooden fork|solid wood|metal whisk|kettle|thermos|corrugated|carton|iftar|ifthar|foldable wardrobe|gift box|rain coat|wet wi)/i, ['plastic-products', 'eco-friendly-products']],
  [/\b(biodegradable|bio[ -]+degradable|bagasse)\b/i, ['clear-containers', 'plastic-products', 'plastic-roll-bags', 'black-base-containers']],
  [/\b(glass jar|packaging tape)\b/i, ['aluminium-products', 'clear-containers']],
];

export function auditCatalogue({ products, categories, source = [] }) {
  const findings = [];
  const held = [];
  const changes = [];
  const bySource = new Map(source.map((item) => [item.handle, item]));
  const handles = new Set(categories.map((category) => category.handle));
  const group = (key) => {
    const map = new Map();
    products.forEach((product) => {
      const value = key(product);
      if (value) map.set(value, [...(map.get(value) ?? []), product]);
    });
    return map;
  };
  const bySku = group((product) => text(product.sku).toUpperCase());
  const byImage = group((product) => (product.images?.[0] ?? product.image ?? '').split('?')[0]);
  const words = (product) => [...new Set(decodeEntities(product.title).toLowerCase().match(/[a-z0-9.]+/g) ?? [])].sort().join(' ');
  const byName = group(words);

  for (const product of products) {
    const title = decodeEntities(product.title ?? '');
    const channel = channelOf(product);
    const original = bySource.get(product.handle);
    // Where it should be sold: the original store's product type settles it.
    const trade = channel !== 'retail' || original?.type === WHOLESALE_TYPE;
    const add = (area, severity, code, message) => findings.push({ handle: product.handle, title, channel, area, severity, code, message });
    const hold = (field, message) => held.push({ handle: product.handle, title, field, message });
    const change = (kind, set, reason) => {
      const before = Object.fromEntries(Object.keys(set).map((field) => [field, field.split('.').reduce((value, key) => value?.[key], product) ?? null]));
      if (Object.keys(set).some((field) => !same(before[field], set[field]))) changes.push({ handle: product.handle, title, group: kind, before, after: set, reason });
    };

    // Names
    if (!text(title)) add('name', 'high', 'name-missing', 'The product has no name.');
    else if (title !== text(title) || /[,;|–-]\s*$/.test(title)) add('name', 'low', 'name-untidy', 'The name has double spaces, or ends with punctuation.');
    if (title.length > 150) add('name', 'low', 'name-long', `The name is ${title.length} characters long; search engines show about 60.`);
    const twins = byName.get(words(product)) ?? [];
    if (twins.length > 1) add('duplicates', 'medium', 'duplicate-name', `Same name as: ${twins.filter((item) => item !== product).map((item) => item.handle).join(', ')}.`);

    // Prices
    const price = channel === 'wholesale' ? (product.wholesale?.price ?? product.price) : product.price;
    if (!isValidPrice(price)) add('price', 'high', 'price-invalid', 'The product has no valid price, so it can’t be sold.');
    if (original) {
      const prices = original.variants.map((variant) => variant.price);
      if (!prices.includes(product.price)) add('price', 'high', 'price-differs', `The original store sells it for ${prices.map(formatAED).join(', ')}.`);
      const [first] = original.variants;
      if (original.variants.length === 1 && isValidPrice(first.compareAt) && !originalPrice(product)) {
        const was = originalPrice({ price: first.price, compare_at_price: first.compareAt });
        if (!was) add('original price', 'low', 'original-price-invalid', `The original store lists ${formatAED(first.compareAt)} as the original price, which isn’t above the selling price of ${formatAED(first.price)}. It is ignored.`);
        else if (trade) add('original price', 'low', 'original-price-wholesale', `The original store showed ${formatAED(was)} as the original price. Wholesale packs have no original price field, so it isn’t copied.`);
        else if ((was - first.price) / was > SUSPICIOUS_DISCOUNT) {
          add('original price', 'medium', 'original-price-check', `The original price ${formatAED(was)} is far above the selling price ${formatAED(first.price)}.`);
          hold('original price', `Is ${formatAED(was)} really the original price, with ${formatAED(first.price)} as the selling price?`);
        } else {
          add('original price', 'medium', 'original-price-missing', `The original price ${formatAED(was)} was lost in the import, so no discount is shown.`);
          change('original-price', { compare_at_price: was }, 'Original price in the original store');
        }
      }
    }

    // Options
    const wanted = sourceVariants(original);
    if (wanted.length && !variantsOf(product).length) {
      add('variants', 'high', 'variants-missing', `Sold in ${wanted.length} options in the original store (${wanted.map((item) => `${item.name} ${formatAED(item.price)}`).join(', ')}), but only at ${formatAED(product.price)} here.`);
      change('variants', { variants: wanted }, 'Options and prices in the original store');
      if (wanted.some((item) => /\d\s*m\s*\*\s*\d{3,}\s*m/i.test(item.name))) hold('variants', `Check this option’s size: ${wanted.map((item) => item.name).join(', ')}.`);
    }

    const named = specsOf(product).capacityMl;
    const offered = wanted.map((item) => specsOf({ title: '' }, item).capacityMl).filter(Boolean);
    if (named && offered.length && !offered.some((ml) => Math.abs(ml - named) < 1)) {
      add('size and capacity', 'medium', 'capacity-contradiction', `The name says ${specsOf(product).capacity}, but the options are ${wanted.map((item) => item.name).join(', ')}.`);
      hold('name', `The name says ${specsOf(product).capacity}, but the options in the original store are ${wanted.map((item) => item.name).join(', ')}. What should the name say?`);
    }

    // Pack quantity
    const mode = trade ? 'wholesale' : 'retail';
    const counts = packCounts(title);
    const pack = packOf(product, { mode });
    const stated = trade ? statedPack(original?.description) : null;
    if (counts.length > 1) add('pack quantity', 'high', 'pack-options', `The name offers several pack sizes (${packLabel(pack)}) with one price.`);
    if (stated && counts.length === 1 && stated !== counts[0]) {
      add('pack quantity', 'high', 'pack-contradiction', `The name says ${counts[0]} pieces, the original description says ${stated}.`);
      hold('pack quantity', `Is one pack ${counts[0]} pieces (name) or ${stated} (original description)?`);
    } else if (!pack.pieces && !pack.options.length && isPackQuantity(stated)) {
      add('pack quantity', 'medium', 'pack-missing', `The pack quantity (${stated}) was only in the original description.`);
      change('wholesale-pack', { 'wholesale.unitsPerCarton': stated }, 'Pack size in the original description');
    } else if (!pack.pieces && !pack.options.length) {
      add('pack quantity', trade ? 'medium' : 'low', 'pack-unknown', 'No pack quantity is given. The price per piece is hidden.');
      if (trade) hold('pack quantity', 'How many pieces are in one pack? The original store doesn’t say, or gives several sizes.');
    }

    // SKU
    if (!text(product.sku)) add('SKU', 'medium', 'sku-missing', 'The product has no SKU.');
    const shared = bySku.get(text(product.sku).toUpperCase()) ?? [];
    if (shared.length > 1) add('SKU', 'medium', 'sku-duplicate', `SKU ${product.sku} is used by ${shared.length} products. The import made it from the first letters of the name.`);

    // Category
    if (!handles.has(product.category)) add('category', 'high', 'category-invalid', `The category “${product.category}” doesn’t exist.`);
    if (CATEGORY_CHECKS.some(([pattern, list]) => pattern.test(title) && list.includes(product.category))) add('category', 'low', 'category-check', `The name doesn’t seem to fit the category “${categories.find((item) => item.handle === product.category)?.name ?? product.category}”.`);

    // Images
    const images = product.images?.length ? product.images : [product.image].filter(Boolean);
    if (!images.length) add('images', 'high', 'image-missing', 'The product has no image.');
    if (original && original.images > images.length) add('images', 'low', 'images-fewer', `The original store has ${original.images} images, this one ${images.length}.`);
    const sharers = byImage.get((images[0] ?? '').split('?')[0]) ?? [];
    if (sharers.length > 1) add('images', 'medium', 'image-shared', `Same main image as: ${sharers.filter((item) => item !== product).map((item) => item.handle).join(', ')}.`);

    // Description
    if (!text(product.description)) {
      add('description', 'medium', 'description-missing', 'The product has no description.');
      const own = original?.description ?? '';
      const claims = packCounts(own);
      const known = [...counts, ...wanted.map((item) => item.packQuantity).filter(Boolean)];
      const contradicts = (stated && counts.length === 1 && stated !== counts[0]) || (known.length > 0 && claims.length > 0 && !claims.some((count) => known.includes(count)));
      if (contradicts) hold('description', `The original description gives another pack size (${[...claims, stated].filter(Boolean).join(', ')}) than the name, so it isn’t copied.`);
      else if (/\b(fda|iso|certified|haccp)\b/i.test(own)) hold('description', 'The original description claims a certification (FDA, ISO or similar). It is only copied if you can prove it.');
      else if (own.length >= 40 && own.length <= 5000) change('description', { description: own }, 'Description in the original store, as plain text');
      else if (original) hold('description', 'The original description is empty or too short to use.');
    }

    // Stock
    if (product.stock == null) add('stock', 'low', 'stock-untracked', 'Stock isn’t tracked: the product can always be ordered.');
    else if (!Number.isInteger(product.stock) || product.stock < 0) add('stock', 'high', 'stock-invalid', `The stock value ${product.stock} isn’t valid.`);
    if (original && product.in_stock !== false && original.variants.every((variant) => !variant.available)) {
      add('stock', 'high', 'sold-out', 'Sold out in the original store, but can be ordered here.');
      change('sold-out', { stock: 0, in_stock: false }, 'Sold out in the original store');
    }

    // Retail or wholesale
    if (original?.type === WHOLESALE_TYPE && channel === 'retail') {
      add('classification', 'high', 'channel-wrong', 'A wholesale pack in the original store, but sold in the retail store here.');
      change('channel', { channel: 'wholesale' }, `Product type “${WHOLESALE_TYPE}” in the original store`);
    }
    if (original && original.type !== WHOLESALE_TYPE && channel === 'wholesale') add('classification', 'medium', 'channel-check', 'Sold as wholesale here, but not marked as wholesale in the original store.');
    if (channel !== 'retail' && !product.wholesale?.moq) add('classification', 'medium', 'moq-missing', 'No minimum order quantity.');

    // Whether the admin form could save the product as it is
    const problem = changeProblem(product, {}, categories);
    if (problem) add('validation', 'high', 'not-saveable', `The admin panel can’t save this product: ${problem}`);

    // Contradictions inside the record. Pack options and original prices are covered above.
    productWarnings(product).filter(({ code }) => !['pack-options', 'original-price'].includes(code)).forEach(({ code, message }) => add('consistency', 'medium', code, message));
  }
  return { findings, changes, held };
}

/** The record after a change, checked with the same rules as the admin form. Returns a message, or null when it is valid. */
export function changeProblem(product, after, categories) {
  const next = applyTo(product, after);
  const was = originalPrice(next);
  try {
    productInput({ ...next, regularPrice: was ?? next.price, salePrice: was ? next.price : null, wholesale: { ...next.wholesale, price: next.wholesale?.price ?? (next.channel === 'retail' ? null : next.price) } }, { categories });
    return null;
  } catch (error) {
    return error.message;
  }
}

/** A copy of the product with changes applied ("wholesale.unitsPerCarton" sets a nested field). */
export function applyTo(product, after) {
  const next = structuredClone(product);
  for (const [field, value] of Object.entries(after)) {
    const keys = field.split('.');
    const last = keys.pop();
    keys.reduce((target, key) => (target[key] ??= {}), next)[last] = value;
  }
  return next;
}

export const readRecords = (file) => {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  return data.map((item) => (item.data ? { handle: item.id, ...item.data } : item)).map((item) => ({ ...item, handle: item.handle ?? item._id ?? item.id }));
};

const count = (list, key) => Object.entries(list.reduce((sum, item) => ({ ...sum, [key(item)]: (sum[key(item)] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]);
const csv = (rows) => rows.map((row) => row.map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
const cell = (value) => String(value).replace(/\|/g, '\\|').replace(/\n+/g, ' ');

function writeReports(out, { products, findings, changes, held, createdAt }) {
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'audit.csv'), `\ufeff${csv([['Product', 'Slug', 'Channel', 'Area', 'Severity', 'Code', 'Finding'], ...findings.map((f) => [f.title, f.handle, f.channel, f.area, f.severity, f.code, f.message])])}`);
  fs.writeFileSync(path.join(out, 'migration-plan.json'), JSON.stringify({ project: 'idealpack-store', createdAt, status: 'DRY RUN. Nothing has been changed.', groups: Object.fromEntries(count(changes, (c) => c.group)), changes }, null, 2));
  const affected = new Set(findings.filter((f) => f.severity !== 'low').map((f) => f.handle)).size;
  const show = (value) => (value === null ? 'empty' : Array.isArray(value) ? value.map((v) => `${v.name} ${formatAED(v.price)}${v.packQuantity ? ` (${v.packQuantity} pcs)` : ''}${v.stock === 0 ? ' sold out' : ''}`).join('<br>') || 'none' : cell(value));
  const lines = [
    '# Product catalogue audit', '',
    `Created ${createdAt.slice(0, 10)} from ${products.length} live products (${products.filter((p) => channelOf(p) === 'retail').length} retail, ${products.filter((p) => channelOf(p) !== 'retail').length} wholesale). Dry run: no database record has been changed.`, '',
    `- Findings: ${findings.length} (${count(findings, (f) => f.severity).map(([name, n]) => `${n} ${name}`).join(', ')})`,
    `- Products with a high or medium finding: ${affected}`,
    `- Corrections proposed: ${changes.length} on ${new Set(changes.map((c) => c.handle)).size} products`,
    `- Questions only the owner can answer: ${held.length}`, '',
    'Every finding is in audit.csv. Every proposed change, with the value before and after, is in migration-plan.json.', '',
    '## Findings', '', '| Area | Code | Severity | Products |', '|---|---|---|---|',
    ...count(findings, (f) => `${f.area} | ${f.code} | ${f.severity}`).map(([name, n]) => `| ${name} | ${n} |`), '',
    '## Corrections waiting for approval', '', '| Group | Products |', '|---|---|', ...count(changes, (c) => c.group).map(([name, n]) => `| ${name} | ${n} |`), '',
    ...count(changes, (c) => c.group).filter(([name]) => name !== 'description').flatMap(([name]) => [
      `### ${name}`, '', '| Product | Field | Now | After |', '|---|---|---|---|',
      ...changes.filter((c) => c.group === name).flatMap((c) => Object.keys(c.after).map((field) => `| ${cell(c.title)} | ${field} | ${show(c.before[field])} | ${show(c.after[field])} |`)), '',
    ]),
    '## Questions for the owner', '', 'Nothing is changed for these until they are answered.', '', '| Product | About | Question |', '|---|---|---|',
    ...held.map((h) => `| ${cell(h.title)} | ${h.field} | ${cell(h.message)} |`), '',
  ];
  fs.writeFileSync(path.join(out, 'audit.md'), lines.join('\n'));
}

function main() {
  const args = process.argv.slice(2);
  const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
  const live = option('live');
  const categoriesFile = option('categories');
  if (!live || !categoriesFile) {
    console.error('Usage: node scripts/audit-catalogue.mjs --live <products.json> --categories <categories.json> [--source <source-catalogue.json>] [--out <folder>]');
    process.exit(1);
  }
  const products = readRecords(live);
  const categories = readRecords(categoriesFile);
  const source = option('source') ? JSON.parse(fs.readFileSync(option('source'), 'utf8')) : [];
  const result = auditCatalogue({ products, categories, source });
  const index = new Map(products.map((product) => [product.handle, product]));
  const invalid = result.changes.map((change) => [change.handle, changeProblem(index.get(change.handle), change.after, categories)]).filter(([, problem]) => problem);
  if (invalid.length) {
    console.error('These corrections would not pass validation:\n' + invalid.map((item) => item.join(': ')).join('\n'));
    process.exit(1);
  }
  const out = path.resolve(option('out', fileURLToPath(new URL('../../reports/product-data', import.meta.url))));
  writeReports(out, { products, ...result, createdAt: new Date().toISOString() });
  console.log(`Audited ${products.length} products: ${result.findings.length} findings, ${result.changes.length} proposed corrections, ${result.held.length} questions. Reports in ${out}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
