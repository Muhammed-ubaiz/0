// The live catalogue and site content, read from the store and cached briefly.
// While the database has no products yet (before the one-time import), the bundled
// catalogue in backend/data is used, read-only, so the website keeps working.
import { normalizeCategory, normalizeProduct, publicProduct, sellsRetail } from './product.js';

export const DEFAULT_SETTINGS = {
  companyName: 'Ideal Pack',
  logoUrl: '',
  phone: '+971 6 564 2072',
  email: 'Info@idealpackstore.com',
  whatsapp: '+971 54 991 0027',
  address: 'Sharjah Industrial Area 12, Sharjah, UAE',
  social: {
    instagram: 'https://www.instagram.com/idealpack.uae/',
    facebook: 'https://www.facebook.com/profile.php?id=100092517775347',
    youtube: 'https://www.youtube.com/@idealpack2589',
  },
  currency: 'AED',
  delivery: { fee: 15, freeFrom: 200 },
  tax: { vatRate: 5, pricesInclude: true },
  minOrder: 0,
  businessHours: '',
  footerText: 'Food packaging, foil, paper, cleaning and storage supplies for businesses and homes across the UAE, from our base in Sharjah.',
  seo: { title: '', description: '' },
};

export const DEFAULT_HOMEPAGE = {
  announcements: ['Free UAE delivery on orders over AED 200', 'Cash on delivery available across all 7 emirates', 'Buying in bulk? Ask our team for wholesale pricing'],
  sections: ['categories', 'trending', 'offers', 'best', 'promo', 'new', 'food', 'eco', 'recommended', 'why'].map((key, order) => ({ key, visible: true, order, title: '', handles: [] })),
};

const TTL = 60_000;

export function createCatalog(store, bundled) {
  let cache = null;
  let loadedAt = 0;

  async function load() {
    if (cache && Date.now() - loadedAt < TTL) return cache;
    const [stored, storedCategories, site, homepage, banners] = await Promise.all([
      store.all('products'),
      store.all('categories'),
      store.get('settings', 'site'),
      store.get('settings', 'homepage'),
      store.all('banners'),
    ]);
    const products = (stored.length ? stored : bundled.products).map(normalizeProduct);
    const categories = (storedCategories.length ? storedCategories : bundled.categories).map(normalizeCategory).sort((a, b) => a.order - b.order);
    const index = new Map(products.map((product) => [product.handle, product]));
    cache = {
      inDatabase: stored.length > 0,
      products,
      categories,
      index,
      settings: { ...DEFAULT_SETTINGS, ...(site ?? {}), delivery: { ...DEFAULT_SETTINGS.delivery, ...(site?.delivery ?? {}) } },
      homepage: homepage ?? DEFAULT_HOMEPAGE,
      banners,
    };
    loadedAt = Date.now();
    return cache;
  }

  return {
    load,
    invalidate: () => {
      cache = null;
    },
    async find(handle) {
      return (await load()).index.get(handle) ?? null;
    },
    /** What the public website needs, in one response. */
    async storefront(now = new Date()) {
      const data = await load();
      const iso = now.toISOString();
      const activeCategories = new Set(data.categories.filter((category) => category.active).map((category) => category.handle));
      const live = (banner) => banner.active && (!banner.startsAt || banner.startsAt <= iso) && (!banner.endsAt || banner.endsAt > iso);
      const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);
      return {
        version: loadedAt,
        products: data.products.filter((product) => product.status === 'active' && activeCategories.has(product.category)).map(publicProduct),
        categories: data.categories.filter((category) => category.active),
        banners: {
          // At most two retail homepage slides; wholesale banners never reach the homepage list.
          home: data.banners.filter((banner) => banner.placement === 'home' && live(banner)).sort(byOrder).slice(0, 2),
          wholesale: data.banners.filter((banner) => banner.placement === 'wholesale' && live(banner)).sort(byOrder),
        },
        homepage: data.homepage,
        settings: data.settings,
      };
    },
    async isRetailHandle(handle) {
      const product = (await load()).index.get(handle);
      return Boolean(product && product.status === 'active' && sellsRetail(product));
    },
  };
}
