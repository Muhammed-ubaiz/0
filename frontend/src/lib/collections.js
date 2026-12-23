// Retail collections behind the navigation links (Retail, New arrivals, Special offers,
// Food packaging). Built from real catalogue data and retail products only:
// wholesale packs have their own page at /wholesale.
import { bestSellers, discountPercent, featuredProducts, inCategory, newArrivals, retailProducts } from './catalog';
import { dealProducts, heroPosters, popularPosters } from './deals.js';

const reduced = retailProducts.filter((product) => discountPercent(product) > 0);
const valueThreshold = 10; // AED

export const FOOD_CATEGORIES = ['aluminium-products', 'black-base-containers', 'clear-containers', 'kraft-products', 'paper-products', 'foam-products'];

export const collections = {
  retail: {
    title: 'Retail packaging',
    eyebrow: 'For homes and small orders',
    intro: 'Everyday packaging in retail pack sizes, ready to order in any quantity.',
    items: () => retailProducts,
  },
  'new-arrivals': {
    title: 'New arrivals',
    eyebrow: 'Recently added',
    intro: 'The latest products added to the store, newest first.',
    items: () => newArrivals(60),
    keepOrder: true,
  },
  offers: reduced.length
    ? {
        title: 'Special offers',
        eyebrow: 'Reduced prices',
        intro: 'Products currently sold below their regular price.',
        items: () => [...reduced].sort((a, b) => discountPercent(b) - discountPercent(a)),
        keepOrder: true,
      }
    : {
        // No product has a reduced price today, so this page shows genuine low prices instead of made-up discounts.
        title: 'Everyday low prices',
        eyebrow: 'Special offers',
        intro: `Everyday essentials under AED ${valueThreshold}, lowest price first.`,
        items: () => retailProducts.filter((product) => product.price < valueThreshold).sort((a, b) => a.price - b.price),
        keepOrder: true,
      },
  food: {
    title: 'Food packaging essentials',
    eyebrow: 'Takeaway and catering',
    intro: 'Containers, trays, cups and boxes for kitchens, cafés and catering.',
    items: () => FOOD_CATEGORIES.flatMap(inCategory),
  },
  eco: {
    title: 'Eco-friendly packaging',
    eyebrow: 'Lower-impact range',
    intro: 'Kraft, paper and biodegradable packaging.',
    items: () => inCategory('eco-friendly-products'),
  },
};

export const getCollection = (slug) => collections[slug];


/** Products on offer today for the homepage deals row (rules in lib/deals.js). */
export const deals = (max = 18) => dealProducts(retailProducts, max);

/** Posters for the homepage sale hero (rules in lib/deals.js). */
export const saleHeroPosters = (max = 12) => heroPosters(retailProducts, max);

/** Posters for the homepage hero when nothing is on offer: popular products at their normal price. */
export const popularHeroPosters = (max = 12) => popularPosters(retailProducts, [...featuredProducts(), ...bestSellers()], max);
