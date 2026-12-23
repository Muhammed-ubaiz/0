// Copy of backend/lib/validate.js (browser version). Keep the two in step.
// Validation for everything the admin dashboard saves. The browser checks forms too,
// but only what passes here is stored. Each builder returns a clean record or throws
// InvalidRequest with a message the admin can act on.
import { InvalidRequest, isEmail } from './errors';
import { STATUSES } from './product';
import { CHANNELS, isInStock, MAX_PACK, originalPrice, roundAED, SKU, skuConflict, variantId } from '../../lib/productData';

const fail = (message) => {
  throw new InvalidRequest(message, 400);
};

export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const slugify = (text) =>
  String(text ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);

export function str(value, label, { min = 0, max = 200, multiline = false } = {}) {
  if (value == null) value = '';
  if (typeof value !== 'string') fail(`${label} must be text.`);
  const clean = multiline ? value.trim() : value.trim().replace(/\s+/g, ' ');
  if (clean.length < min) fail(min > 1 ? `${label} needs at least ${min} characters.` : `${label} is required.`);
  if (clean.length > max) fail(`${label} can be up to ${max} characters.`);
  return clean;
}

// A plain number typed into a form or a spreadsheet: no "1e3", no true/false, no thousands commas.
const readNumber = (value) => (typeof value === 'number' ? value : typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim()) ? Number(value) : NaN);
const isEmpty = (value) => value == null || (typeof value === 'string' && !value.trim());

export function money(value, label, { required = false, min = 0, max = 1_000_000 } = {}) {
  if (isEmpty(value)) {
    if (required) fail(`${label} is required.`);
    return null;
  }
  const number = readNumber(value);
  if (!Number.isFinite(number) || number < min || number > max) fail(`${label} must be a number from ${min} to ${max}, for example 12.50.`);
  return roundAED(number);
}

export function int(value, label, { required = false, min = 0, max = 10_000_000 } = {}) {
  if (isEmpty(value)) {
    if (required) fail(`${label} is required.`);
    return null;
  }
  const number = readNumber(value);
  if (!Number.isInteger(number) || number < min || number > max) fail(`${label} must be a whole number from ${min} to ${max}.`);
  return number;
}

const bool = (value) => value === true || value === 'true' || value === 1;

// Images are uploaded through the API (Firebase Storage, or local files in development) or
// are existing catalogue links. Only http(s) URLs are accepted.
export function imageList(value, label = 'Images', max = 12) {
  if (value == null) return [];
  if (!Array.isArray(value)) fail(`${label} must be a list.`);
  if (value.length > max) fail(`Up to ${max} images.`);
  return value.map((url) => imageUrlValue(url, label));
}

export function imageUrlValue(url, label = 'Image', { required = false } = {}) {
  if (url === '' || url == null) {
    if (required) fail(`${label} is required.`);
    return '';
  }
  if (typeof url !== 'string' || url.length > 1000 || !/^https?:\/\/[^\s]+$/i.test(url)) fail(`${label} must be an http(s) link.`);
  return url;
}

/** A store link (path on this site) or an https URL, for buttons and banners. */
export function link(value, label, { required = false } = {}) {
  const clean = str(value, label, { max: 300 });
  if (!clean) {
    if (required) fail(`${label} is required.`);
    return '';
  }
  if (!/^\/[^\s]*$/.test(clean) && !/^https:\/\/[^\s]+$/i.test(clean)) fail(`${label} must start with / (a page on this site) or https://.`);
  return clean;
}

function date(value, label) {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) fail(`${label} is not a valid date.`);
  return parsed.toISOString();
}

// ---- Products ---------------------------------------------------------------------

function tiers(value) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > 10) fail('Up to 10 quantity price tiers.');
  const list = value
    .map((tier, index) => ({
      minQty: int(tier?.minQty, `Tier ${index + 1} minimum quantity`, { required: true, min: 2, max: 100000 }),
      price: money(tier?.price, `Tier ${index + 1} price`, { required: true, min: 0.01 }),
    }))
    .sort((a, b) => a.minQty - b.minQty);
  list.forEach((tier, index) => {
    if (index && tier.minQty === list[index - 1].minQty) fail('Each price tier needs a different minimum quantity.');
    if (index && tier.price >= list[index - 1].price) fail('Each larger quantity tier needs a lower price.');
  });
  return list;
}

function skuValue(value, label) {
  const sku = str(value, label, { max: 60 });
  if (sku && !SKU.test(sku)) fail(`${label} can use letters, numbers, dashes, dots, slashes and underscores only.`);
  return sku;
}

function variants(value) {
  if (value == null) return [];
  if (!Array.isArray(value)) fail('Variants must be a list, in the format the export uses.');
  if (value.length > 30) fail('Up to 30 variants.');
  const list = value.map((variant, index) => ({
    name: str(variant?.name, `Variant ${index + 1} name`, { min: 1, max: 80 }),
    sku: skuValue(variant?.sku, `Variant ${index + 1} SKU`),
    price: money(variant?.price, `Variant ${index + 1} price`, { min: 0.01 }),
    packQuantity: int(variant?.packQuantity, `Variant ${index + 1} pack quantity`, { min: 1, max: MAX_PACK }),
    stock: int(variant?.stock, `Variant ${index + 1} stock`),
  }));
  const ids = list.map((variant) => variantId(variant.name));
  if (ids.some((id) => !id)) fail('Variant names need at least one letter or number.');
  if (new Set(ids).size !== ids.length) fail('Each variant needs a different name.');
  const skus = list.map((variant) => variant.sku.toUpperCase()).filter(Boolean);
  if (new Set(skus).size !== skus.length) fail('Each variant needs a different SKU.');
  return list;
}

/**
 * A product from the admin form. Regular and sale price map onto the storefront's
 * price / compare_at_price, so existing product pages keep working unchanged.
 */
export function productInput(body, { categories }) {
  if (!body || typeof body !== 'object') fail('Missing product details.');
  const title = str(body.title, 'Product name', { min: 2, max: 200 });
  const handle = str(body.handle || slugify(title), 'Product slug', { min: 2, max: 250 });
  if (!SLUG.test(handle)) fail('The slug can use lowercase letters, numbers and single dashes only.');
  const channel = CHANNELS.includes(body.channel) ? body.channel : fail('Choose retail, wholesale or both.');
  const status = STATUSES.includes(body.status) ? body.status : 'active';
  const category = str(body.category, 'Category', { min: 1, max: 120 });
  if (!categories.some((item) => item.handle === category)) fail('Choose an existing category.');
  const subcategory = str(body.subcategory, 'Subcategory', { max: 120 }) || null;
  if (subcategory && !categories.some((item) => item.handle === subcategory && item.parent === category)) fail('The subcategory must belong to the chosen category.');

  const regular = money(body.regularPrice, 'Regular price', { required: channel !== 'wholesale', min: 0.01 });
  const sale = money(body.salePrice, 'Sale price', { min: 0.01 });
  if (sale != null && regular == null && channel !== 'wholesale') fail('Enter the regular price as well as the sale price.');
  if (sale != null && regular != null && sale >= regular) fail('The sale price must be lower than the regular price.');

  const w = body.wholesale ?? {};
  const wholesalePrice = money(w.price, 'Wholesale price', { required: channel !== 'retail', min: 0.01 });
  const images = imageList(body.images);
  const priceTiers = tiers(w.tiers);
  if (priceTiers.length && wholesalePrice != null && priceTiers[0].price >= wholesalePrice) fail('Quantity tiers must be priced below the base wholesale price.');

  const stock = int(body.stock, 'Stock quantity');
  const options = variants(body.variants);

  return {
    handle,
    title,
    sku: skuValue(body.sku, 'SKU'),
    category,
    subcategory,
    description: str(body.description, 'Description', { max: 5000, multiline: true }),
    shortDescription: str(body.shortDescription, 'Short description', { max: 300 }),
    images,
    image: images[0] ?? '',
    channel,
    status,
    // Wholesale-only products have no retail price; the wholesale price stands in for old code paths.
    price: sale ?? regular ?? wholesalePrice,
    compare_at_price: sale != null ? regular : null,
    stock,
    // Stock that isn't tracked is available; otherwise it follows the numbers.
    in_stock: isInStock({ stock, variants: options }),
    lowStockThreshold: int(body.lowStockThreshold, 'Low stock threshold') ?? 10,
    size: str(body.size, 'Size', { max: 80 }),
    material: str(body.material, 'Material', { max: 80 }),
    color: str(body.color, 'Colour', { max: 80 }),
    packQuantity: int(body.packQuantity, 'Pack quantity', { min: 1, max: MAX_PACK }),
    variants: options,
    flags: { featured: bool(body.flags?.featured), bestSeller: bool(body.flags?.bestSeller), newArrival: bool(body.flags?.newArrival) },
    promo: promoInput(body.promo),
    seo: { title: str(body.seo?.title, 'SEO title', { max: 70 }), description: str(body.seo?.description, 'Meta description', { max: 160 }) },
    vendor: str(body.vendor || 'Ideal Pack', 'Brand', { max: 80 }),
    wholesale: {
      price: wholesalePrice,
      moq: int(w.moq, 'Minimum order quantity', { min: 1 }) ?? 1,
      cartonQty: int(w.cartonQty, 'Carton quantity', { min: 1 }),
      unitsPerCarton: int(w.unitsPerCarton, 'Units per pack', { min: 1, max: MAX_PACK }),
      bulkStock: int(w.bulkStock, 'Bulk stock quantity'),
      tiers: priceTiers,
      quote: w.quote !== false && w.quote !== 'false',
      available: w.available !== false && w.available !== 'false',
      enquiryNote: str(w.enquiryNote, 'Bulk enquiry note', { max: 300 }),
    },
  };
}

// ---- Homepage sale poster ----------------------------------------------------------

// Card colours for the sale hero's posters (the classes live in components/home/SaleHero.jsx).
export const POSTER_BACKGROUNDS = ['blue', 'royal', 'navy', 'ocean'];
const HERO_MODES = ['auto', 'show', 'hide'];

/**
 * How a product appears in the homepage sale hero while it is on sale (a sale price, in stock):
 * hero 'auto' (shown with the other offers), 'show' (featured: once any product is featured,
 * only featured ones show) or 'hide' (never). The title replaces the product name on the poster.
 */
export function promoInput(value) {
  const promo = value && typeof value === 'object' ? value : {};
  const priority = promo.priority === '' || promo.priority == null ? null : Number(promo.priority);
  if (priority != null && (!Number.isInteger(priority) || priority < 1 || priority > 99)) fail('Poster priority must be a whole number from 1 to 99.');
  return {
    hero: HERO_MODES.includes(promo.hero) ? promo.hero : 'auto',
    title: str(promo.title, 'Poster title', { max: 40 }),
    priority,
    background: POSTER_BACKGROUNDS.includes(promo.background) ? promo.background : 'blue',
  };
}

// ---- Categories -------------------------------------------------------------------

/** A saved product the way the form and the CSV file send it, so a partial update can start from it. */
const asInput = (product) => {
  const was = originalPrice(product);
  return {
    ...product,
    regularPrice: product.channel === 'wholesale' ? null : (was ?? product.price),
    salePrice: was ? product.price : null,
    wholesale: { ...product.wholesale, price: product.wholesale?.price ?? (product.channel === 'retail' ? null : product.price) },
  };
};

const given = (values) => Object.fromEntries(Object.entries(values ?? {}).filter(([, value]) => value !== undefined));

/**
 * Checks the rows of an import file. Nothing is saved here. Columns that aren't in the file keep
 * what the product has now, so a file with only slugs and prices can't empty descriptions or variants.
 * Returns { clean, summary }; `summary.errors` has a message for each row that needs fixing.
 */
export function importInput(rows, { categories, products }) {
  if (!Array.isArray(rows) || !rows.length) fail('No rows to import.');
  if (rows.length > 2000) fail('Import up to 2000 rows at a time.');
  const index = new Map(products.map((product) => [product.handle, product]));
  const errors = [];
  const passed = new Map();
  rows.forEach((row, i) => {
    try {
      const before = index.get(String(row?.handle ?? '').trim());
      const base = before ? asInput(before) : { channel: 'retail', status: 'active' };
      const product = productInput(
        { ...base, ...given(row), ...Object.fromEntries(['flags', 'seo', 'wholesale'].map((key) => [key, { ...base[key], ...given(row?.[key]) }])) },
        { categories },
      );
      if (passed.has(product.handle)) fail(`Slug ${product.handle} appears twice in the file.`);
      passed.set(product.handle, { product, row: i + 2 });
    } catch (error) {
      if (!(error instanceof InvalidRequest)) throw error;
      errors.push({ row: i + 2, error: error.message });
    }
  });
  // SKUs are compared with the catalogue as it would be after the import, other rows included.
  const after = [...products.filter((product) => !passed.has(product.handle)), ...[...passed.values()].map(({ product }) => product)];
  for (const [handle, { product, row }] of passed) {
    const clash = skuConflict(product, after, index.get(handle));
    if (clash) errors.push({ row, error: clash });
  }
  errors.sort((a, b) => a.row - b.row);
  const clean = [...passed.values()].map(({ product }) => product);
  const updates = clean.filter((product) => index.has(product.handle)).length;
  return { clean, summary: { total: rows.length, valid: rows.length - errors.length, creates: clean.length - updates, updates, errors } };
}

export function categoryInput(body, { categories, editing }) {
  if (!body || typeof body !== 'object') fail('Missing category details.');
  const name = str(body.name, 'Category name', { min: 2, max: 80 });
  const handle = str(body.handle || slugify(name), 'Category slug', { min: 2, max: 120 });
  if (!SLUG.test(handle)) fail('The slug can use lowercase letters, numbers and single dashes only.');
  const parent = str(body.parent, 'Parent category', { max: 120 }) || null;
  if (parent) {
    const parentCategory = categories.find((item) => item.handle === parent);
    if (!parentCategory) fail('The parent category does not exist.');
    if (parentCategory.parent) fail('Subcategories can only be one level deep.');
    if (parent === handle || parent === editing) fail('A category cannot be its own parent.');
  }
  return {
    handle,
    name,
    description: str(body.description, 'Description', { max: 500 }),
    image: imageUrlValue(body.image, 'Category image'),
    parent,
    order: int(body.order, 'Display order') ?? 0,
    active: body.active !== false,
    visibility: { retail: body.visibility?.retail !== false, wholesale: body.visibility?.wholesale !== false },
    featured: bool(body.featured),
  };
}

// ---- Banners ----------------------------------------------------------------------

export const PLACEMENTS = ['home', 'wholesale'];

export function bannerInput(body) {
  if (!body || typeof body !== 'object') fail('Missing banner details.');
  const placement = PLACEMENTS.includes(body.placement) ? body.placement : fail('Choose where the banner shows.');
  const startsAt = date(body.startsAt, 'Start date');
  const endsAt = date(body.endsAt, 'End date');
  if (startsAt && endsAt && endsAt <= startsAt) fail('The end date must be after the start date.');
  return {
    placement,
    eyebrow: str(body.eyebrow, 'Label', { max: 60 }),
    heading: str(body.heading, 'Heading', { min: 2, max: 90 }),
    subheading: str(body.subheading, 'Subheading', { max: 200 }),
    buttonText: str(body.buttonText, 'Button text', { max: 40 }),
    buttonLink: link(body.buttonLink, 'Button link'),
    desktopImage: imageUrlValue(body.desktopImage, 'Desktop image', { required: true }),
    mobileImage: imageUrlValue(body.mobileImage, 'Mobile image'),
    theme: body.theme === 'light' ? 'light' : 'dark',
    order: int(body.order, 'Display order') ?? 0,
    active: body.active !== false,
    startsAt,
    endsAt,
  };
}

// ---- Coupons ----------------------------------------------------------------------

export function couponInput(body) {
  if (!body || typeof body !== 'object') fail('Missing offer details.');
  const code = str(body.code, 'Coupon code', { min: 3, max: 30 }).toUpperCase();
  if (!/^[A-Z0-9_-]+$/.test(code)) fail('Coupon codes can use letters, numbers, dashes and underscores.');
  const type = body.type === 'fixed' ? 'fixed' : body.type === 'percent' ? 'percent' : fail('Choose a percentage or fixed discount.');
  const value = money(body.value, 'Discount value', { required: true, min: 0.01, max: type === 'percent' ? 100 : 100000 });
  const startsAt = date(body.startsAt, 'Start date');
  const endsAt = date(body.endsAt, 'Expiry date');
  if (startsAt && endsAt && endsAt <= startsAt) fail('The expiry date must be after the start date.');
  const list = (value, label) => {
    if (value == null) return [];
    if (!Array.isArray(value) || value.length > 500) fail(`${label} must be a list.`);
    return value.map((item) => str(item, label, { min: 1, max: 250 }));
  };
  return {
    code,
    title: str(body.title, 'Offer name', { max: 80 }),
    type,
    value,
    minOrder: money(body.minOrder, 'Minimum order value') ?? 0,
    maxDiscount: money(body.maxDiscount, 'Maximum discount'),
    usageLimit: int(body.usageLimit, 'Usage limit', { min: 1 }),
    // How many times one customer (account or email) may use it; empty = no limit.
    perCustomerLimit: int(body.perCustomerLimit, 'Uses per customer', { min: 1 }),
    startsAt,
    endsAt,
    products: list(body.products, 'Products'),
    categories: list(body.categories, 'Categories'),
    channel: ['retail', 'wholesale', 'both'].includes(body.channel) ? body.channel : 'retail',
    active: body.active !== false,
  };
}

// ---- Homepage and settings ---------------------------------------------------------

export const HOME_SECTIONS = ['categories', 'trending', 'offers', 'best', 'promo', 'new', 'food', 'eco', 'recommended', 'why'];

export function homepageInput(body, { isRetailHandle }) {
  if (!body || typeof body !== 'object') fail('Missing homepage settings.');
  const sections = Array.isArray(body.sections) ? body.sections : [];
  const seen = new Set();
  const clean = sections.map((section, index) => {
    if (!HOME_SECTIONS.includes(section?.key) || seen.has(section.key)) fail('Unknown or repeated homepage section.');
    seen.add(section.key);
    const handles = Array.isArray(section.handles) ? section.handles.slice(0, 24) : [];
    handles.forEach((handle) => {
      if (section.key === 'categories') return;
      if (!isRetailHandle(handle)) fail(`“${handle}” is not an active retail product, so it can't appear on the retail homepage.`);
    });
    return {
      key: section.key,
      visible: section.visible !== false,
      order: index,
      title: str(section.title, 'Section title', { max: 60 }),
      handles: handles.map((handle) => str(handle, 'Product', { min: 1, max: 250 })),
    };
  });
  const announcements = (Array.isArray(body.announcements) ? body.announcements : []).slice(0, 6).map((text) => str(text, 'Announcement', { min: 3, max: 120 }));
  const hero = body.saleHero && typeof body.saleHero === 'object' ? body.saleHero : {};
  const saleHero = {
    enabled: hero.enabled !== false && hero.enabled !== 'false',
    heading: str(hero.heading, 'Sale heading', { max: 40 }) || 'GRAND PACKAGING SALE',
    subtitle: str(hero.subtitle, 'Sale subtitle', { max: 60 }) || 'Big Deals. Better Packaging.',
    popularHeading: str(hero.popularHeading, 'Heading without offers', { max: 40 }) || 'POPULAR PACKAGING PICKS',
    popularSubtitle: str(hero.popularSubtitle, 'Subtitle without offers', { max: 60 }) || 'Quality packaging for every business.',
  };
  return { sections: clean, announcements, saleHero };
}

// A calendar date (YYYY-MM-DD), or '' when not set.
const calendarDay = (value, label) => {
  if (value == null || value === '') return '';
  const text = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(`${text}T00:00:00Z`))) fail(`${label} must be a date.`);
  return text;
};

// Payment methods offered at checkout, and the bank details sent for transfers.
const paymentsValue = (payments) => {
  const p = payments ?? {};
  const value = { cashOnDelivery: p.cashOnDelivery !== false, bankTransfer: p.bankTransfer !== false, bankDetails: str(p.bankDetails, 'Bank details', { max: 500, multiline: true }) };
  if (!value.cashOnDelivery && !value.bankTransfer) fail('Keep at least one payment method switched on.');
  return value;
};

export function settingsInput(body) {
  if (!body || typeof body !== 'object') fail('Missing settings.');
  const social = body.social ?? {};
  const delivery = body.delivery ?? {};
  const tax = body.tax ?? {};
  const url = (value, label) => (value ? link(value, label) : '');
  return {
    companyName: str(body.companyName, 'Company name', { min: 2, max: 80 }),
    logoUrl: imageUrlValue(body.logoUrl, 'Logo'),
    phone: str(body.phone, 'Contact number', { min: 6, max: 30 }),
    email: isEmail(body.email) ? String(body.email).trim() : fail('Enter a valid email address.'),
    whatsapp: str(body.whatsapp, 'WhatsApp number', { max: 30 }),
    address: str(body.address, 'Company address', { max: 200 }),
    social: {
      instagram: url(social.instagram, 'Instagram link'),
      facebook: url(social.facebook, 'Facebook link'),
      youtube: url(social.youtube, 'YouTube link'),
    },
    currency: 'AED',
    delivery: {
      fee: money(delivery.fee, 'Delivery fee', { required: true, max: 1000 }),
      freeFrom: money(delivery.freeFrom, 'Free delivery threshold', { required: true, max: 100000 }),
    },
    tax: { vatRate: money(tax.vatRate, 'VAT rate', { required: true, max: 50 }), pricesInclude: tax.pricesInclude !== false },
    payments: paymentsValue(body.payments),
    footerText: str(body.footerText, 'Footer text', { max: 300 }),
    // Goods total (before coupons and delivery) an order must reach; 0 = no minimum.
    minOrder: money(body.minOrder, 'Minimum order value', { max: 100000 }) ?? 0,
    businessHours: str(body.businessHours, 'Business hours', { max: 120 }),
    // Orders before this day (for example test orders) are left out of dashboard and report figures.
    salesStartDate: calendarDay(body.salesStartDate, 'Sales launch date'),
    seo: { title: str(body.seo?.title, 'Default SEO title', { max: 70 }), description: str(body.seo?.description, 'Default meta description', { max: 160 }) },
  };
}

/** A bulk price change: a percentage (−90 to +500, not zero) applied to retail or wholesale prices. */
export function bulkPriceInput(body) {
  const percent = Number(body?.percent);
  if (!Number.isFinite(percent) || percent === 0) fail('Enter a percentage to change prices by, for example 10 or -5.');
  if (percent < -90 || percent > 500) fail('Prices can change by between −90% and +500% at a time.');
  const target = body?.target === 'wholesale' ? 'wholesale' : body?.target === 'retail' ? 'retail' : fail('Choose retail or wholesale prices.');
  return { percent: Math.round(percent * 100) / 100, target };
}
