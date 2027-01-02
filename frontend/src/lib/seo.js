// schema.org structured data for search results (JSON-LD).
import { contact, SITE_URL } from '../data/site';
import { categoryName, imageUrl } from './catalog';
import { deliveryFor } from './pricing';
import { isValidPrice, packOf } from './productData';
import { retailPriceRange } from './wholesale';

export const organizationLd = () => ({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'Ideal Pack',
  url: SITE_URL,
  logo: `${SITE_URL}/logo.png`,
  email: contact.email,
  telephone: contact.phone,
  address: {
    '@type': 'PostalAddress',
    streetAddress: 'Industrial Area 12',
    addressLocality: 'Sharjah',
    addressCountry: 'AE',
  },
});

export const websiteLd = () => ({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'Ideal Pack',
  url: SITE_URL,
});

export const breadcrumbLd = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((item, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    name: item.label,
    item: `${SITE_URL}${item.to}`,
  })),
});

/**
 * The retail price customers see: one offer, or a range when the options differ. Left out without a
 * valid price, and always for wholesale: those prices are only for approved accounts, never search engines.
 */
function offerLd(product, mode) {
  if (mode === 'wholesale') return undefined;
  const { from, to, varies } = retailPriceRange(product);
  if (!isValidPrice(from)) return undefined;
  return {
    ...(varies ? { '@type': 'AggregateOffer', lowPrice: from.toFixed(2), highPrice: to.toFixed(2), offerCount: product.variants.length } : { '@type': 'Offer', price: from.toFixed(2) }),
    url: `${SITE_URL}/product/${product.handle}`,
    priceCurrency: 'AED',
    availability: product.in_stock === false ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
    itemCondition: 'https://schema.org/NewCondition',
    seller: { '@type': 'Organization', name: 'Ideal Pack' },
    // Delivery within the UAE, from the store's delivery settings (free above the threshold).
    shippingDetails: {
      '@type': 'OfferShippingDetails',
      shippingRate: { '@type': 'MonetaryAmount', value: deliveryFor(from).toFixed(2), currency: 'AED' },
      shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'AE' },
    },
  };
}

// Structured data needs full URLs; self-hosted photos and the placeholder are paths on this site.
const absolute = (url) => (url.startsWith('/') ? `${SITE_URL}${url}` : url);

export function productLd(product, mode = 'retail') {
  const { pieces } = packOf(product, { mode });
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    sku: product.sku || undefined,
    description: product.description,
    category: categoryName(product.category),
    image: (product.images?.length ? product.images : [product.image]).slice(0, 4).map((src) => absolute(imageUrl(src, 1200))),
    brand: { '@type': 'Brand', name: product.vendor || 'Ideal Pack' },
    ...(pieces > 1 ? { additionalProperty: { '@type': 'PropertyValue', name: 'Pack quantity', value: pieces } } : {}),
    offers: offerLd(product, mode),
  };
}

export const itemListLd = (items) => ({
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  itemListElement: items.map((product, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    url: `${SITE_URL}/product/${product.handle}`,
    name: product.title,
  })),
});
