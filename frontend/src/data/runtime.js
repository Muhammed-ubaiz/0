// Live store content from Firestore: products, categories, banners, homepage sections and
// site settings that the admin dashboard edits. It is loaded once before the app starts
// (main.jsx). Each part is read on its own: a part that can't be read (not set up yet, or
// no connection in time) falls back to the last copy saved in this browser, and then to the
// catalogue bundled with the site, so the store always opens.
import { loadFirestore } from '../firebase';
import { withoutStock } from '../lib/wholesale';
import { configureDelivery, configureMinOrder, configureTax } from '../lib/pricing';
import { announcements, contact, siteInfo, social } from './site';

const CACHE_KEY = 'idealpack_storefront_v2';
const WAIT_MS = 2500;

let current = null;

/** The loaded storefront (null before it loads). Without a live catalogue it carries `bundled`. */
export const runtime = () => current;

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
  } catch {
    return null;
  }
}

const live = (banner, iso) => banner.active !== false && (!banner.startsAt || banner.startsAt <= iso) && (!banner.endsAt || banner.endsAt > iso);
const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);
const value = (result) => (result.status === 'fulfilled' ? result.value : null);

async function readFirestore() {
  const fs = await loadFirestore();
  if (!fs) return null;
  const { db } = fs;
  const docs = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const [products, categories, banners, site, homepage] = await Promise.allSettled([
    fs.getDocs(fs.query(fs.collection(db, 'products'), fs.where('status', '==', 'active'))).then(docs),
    fs.getDocs(fs.collection(db, 'categories')).then(docs),
    fs.getDocs(fs.collection(db, 'banners')).then(docs),
    fs.getDoc(fs.doc(db, 'settings', 'site')).then((d) => (d.exists() ? d.data() : null)),
    fs.getDoc(fs.doc(db, 'settings', 'homepage')).then((d) => (d.exists() ? d.data() : null)),
  ]);
  // Products or categories couldn't be read (offline, or the daily free quota is used up): report
  // nothing, so this browser's saved copy is kept instead of being overwritten with an empty one.
  if (products.status === 'rejected' || categories.status === 'rejected') return null;
  const iso = new Date().toISOString();
  const activeCategories = (value(categories) ?? []).filter((category) => category.active !== false);
  const open = new Set(activeCategories.map((category) => category.handle ?? category.id));
  const list = value(products) ?? [];
  const allBanners = value(banners) ?? [];
  return {
    // Empty until the catalogue is imported: then the bundled catalogue is used.
    products: list.length && activeCategories.length ? list.filter((product) => open.has(product.category)).map(withoutStock) : null,
    categories: activeCategories.length ? activeCategories.map((category) => ({ ...category, handle: category.handle ?? category.id })) : null,
    banners: {
      // At most two retail homepage slides; wholesale banners never reach the homepage list.
      home: allBanners.filter((banner) => banner.placement === 'home' && live(banner, iso)).sort(byOrder).slice(0, 2),
      wholesale: allBanners.filter((banner) => banner.placement === 'wholesale' && live(banner, iso)).sort(byOrder),
    },
    homepage: value(homepage),
    settings: value(site) ?? {},
  };
}

function save(data) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch {
    // Storage full or blocked: the data still applies for this visit.
  }
}

/**
 * Returning visitors get the copy saved on their last visit straight away (no waiting on
 * the network), refreshed in the background for next time. A first visit waits for
 * Firestore, at most WAIT_MS, then falls back to the bundled catalogue.
 */
export async function loadStorefront() {
  const cached = readCache();
  const fresh = readFirestore().then((data) => {
    if (data) save(data);
    return data;
  });
  if (cached) {
    fresh.catch(() => {});
    return cached;
  }
  let timer;
  try {
    return await Promise.race([fresh, new Promise((resolve) => (timer = setTimeout(() => resolve(null), WAIT_MS)))]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Adds the catalogue bundled with the site when the live one (or this browser's saved copy) has
 * no products or categories. It is a separate download, so normal visits never fetch it.
 */
export async function withBundled(data) {
  if (data?.products?.length && data?.categories?.length) return data;
  const [products, categories] = await Promise.all([import('./products.json'), import('./categories.json')]);
  return { ...(data ?? {}), bundled: { products: products.default, categories: categories.default } };
}

/**
 * Reads the store's content again now and saves it for the next page load. Used when the server
 * says prices changed: the page then reloads with them. Resolves false if it couldn't be read.
 */
export async function refreshStorefront() {
  try {
    const data = await readFirestore();
    if (!data) return false;
    save(data);
    return true;
  } catch {
    return false;
  }
}

const digits = (value) => String(value ?? '').replace(/[^\d]/g, '');

/** Applies settings that live in plain modules (contact details, delivery fee, announcements). */
export function applyStorefront(data) {
  current = data;
  if (!data) return;
  const settings = data.settings ?? {};
  configureDelivery(settings.delivery);
  configureTax(settings.tax);
  configureMinOrder(settings.minOrder);
  if (typeof settings.businessHours === 'string') contact.hours = settings.businessHours;
  if (settings.phone) Object.assign(contact, { phone: settings.phone, phoneHref: `tel:+${digits(settings.phone)}` });
  if (settings.whatsapp) Object.assign(contact, { whatsapp: settings.whatsapp, whatsappNumber: digits(settings.whatsapp) });
  if (settings.email) contact.email = settings.email;
  if (settings.address) contact.address = settings.address;
  if (settings.social) {
    const links = [
      ['Instagram', settings.social.instagram],
      ['Facebook', settings.social.facebook],
      ['YouTube', settings.social.youtube],
    ].filter(([, href]) => href);
    social.splice(0, social.length, ...links.map(([label, href]) => ({ label, href })));
  }
  Object.assign(siteInfo, {
    companyName: settings.companyName || siteInfo.companyName,
    logoUrl: settings.logoUrl || '',
    payments: { cashOnDelivery: settings.payments?.cashOnDelivery !== false, bankTransfer: settings.payments?.bankTransfer !== false },
    footerText: settings.footerText || siteInfo.footerText,
  });
  const lines = data.homepage?.announcements;
  if (Array.isArray(lines) && lines.length) announcements.splice(0, announcements.length, ...lines);
}
