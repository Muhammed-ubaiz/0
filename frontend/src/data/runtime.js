// Live store content from the backend (GET /api/storefront): products, categories,
// banners, homepage sections and site settings that the admin dashboard edits.
// It is loaded once before the app starts (main.jsx). When the API isn't configured or
// doesn't answer in time, the last copy saved in this browser is used, and failing that
// the catalogue bundled with the site, so the store always opens.
import { API_BASE, isApiConfigured } from '../lib/api';
import { configureDelivery } from '../lib/pricing';
import { announcements, contact, siteInfo, social } from './site';

const CACHE_KEY = 'idealpack_storefront_v1';
const WAIT_MS = 2500;

let current = null;

/** The loaded storefront, or null when the bundled catalogue is in use. */
export const runtime = () => current;

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null');
  } catch {
    return null;
  }
}

function valid(data) {
  return data && Array.isArray(data.products) && data.products.length > 0 && Array.isArray(data.categories);
}

export async function loadStorefront() {
  if (!isApiConfigured) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WAIT_MS);
  try {
    const response = await fetch(`${API_BASE}/api/storefront`, { signal: controller.signal });
    const data = response.ok ? await response.json() : null;
    if (!valid(data)) throw new Error('No storefront data');
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(data));
    } catch {
      // Storage full or blocked: the data still applies for this visit.
    }
    return data;
  } catch {
    const cached = readCache();
    return valid(cached) ? cached : null;
  } finally {
    clearTimeout(timer);
  }
}

const digits = (value) => String(value ?? '').replace(/[^\d]/g, '');

/** Applies settings that live in plain modules (contact details, delivery fee, announcements). */
export function applyStorefront(data) {
  current = data;
  if (!data) return;
  const settings = data.settings ?? {};
  configureDelivery(settings.delivery);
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
    footerText: settings.footerText || siteInfo.footerText,
  });
  const lines = data.homepage?.announcements;
  if (Array.isArray(lines) && lines.length) announcements.splice(0, announcements.length, ...lines);
}
