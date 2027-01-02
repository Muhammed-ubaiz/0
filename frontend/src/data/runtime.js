// Live store content from the backend API (GET /api/storefront): products, categories, banners,
// homepage sections and site settings that the admin dashboard edits. It is loaded once before the app starts
// (main.jsx). Each part is read on its own: a part that can't be read (not set up yet, or
// no connection in time) falls back to the last copy saved in this browser, and then to the
// catalogue bundled with the site, so the store always opens.
import { api, isApiConfigured } from '../lib/api';
import { withoutStock } from '../lib/wholesale';
import { splitWholesalePrices } from '../lib/productData.js';
import { configureDelivery, configureMinOrder, configureTax } from '../lib/pricing';
import { announcements, contact, siteInfo, social } from './site';

// v3: copies saved before wholesale prices became private (v2) may hold them, so they are dropped.
const CACHE_KEY = 'idealpack_storefront_v3';
const OLD_CACHE_KEYS = ['idealpack_storefront_v2'];
const WAIT_MS = 2500;

let current = null;

/** The loaded storefront (null before it loads). Without a live catalogue it carries `bundled`. */
export const runtime = () => current;

function readCache() {
  try {
    OLD_CACHE_KEYS.forEach((key) => localStorage.removeItem(key));
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
  } catch {
    return null;
  }
}

/** The storefront from the order server, or null when it can't be read (not set up, offline). */
async function readLive() {
  if (!isApiConfigured) return null;
  const data = await api('/api/storefront', { timeout: WAIT_MS * 2 }).catch(() => null);
  if (!data || !Array.isArray(data.products) || !Array.isArray(data.categories)) return null;
  const categories = data.categories.filter((category) => category.active !== false).map((category) => ({ ...category, handle: category.handle ?? category.id }));
  const open = new Set(categories.map((category) => category.handle));
  return {
    // Empty: the bundled catalogue is used. The server already leaves out wholesale prices; they are
    // stripped again here so no copy saved in this browser can ever hold them.
    products: data.products.length && categories.length ? data.products.filter((product) => open.has(product.category)).map((product) => withoutStock(splitWholesalePrices(product).public)) : null,
    categories: categories.length ? categories : null,
    // At most two retail homepage slides (the server sorts and filters them by date already).
    banners: { home: (data.banners?.home ?? []).slice(0, 2), wholesale: data.banners?.wholesale ?? [] },
    homepage: data.homepage ?? null,
    settings: data.settings ?? {},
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
 * the server, at most WAIT_MS, then falls back to the bundled catalogue.
 */
export async function loadStorefront() {
  const cached = readCache();
  const fresh = readLive().then((data) => {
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
    const data = await readLive();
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
    payments: { cashOnDelivery: settings.payments?.cashOnDelivery !== false, bankTransfer: settings.payments?.bankTransfer !== false, card: settings.payments?.card === true },
    footerText: settings.footerText || siteInfo.footerText,
  });
  const lines = data.homepage?.announcements;
  if (Array.isArray(lines) && lines.length) announcements.splice(0, announcements.length, ...lines);
}
