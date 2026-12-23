import CategoryRail from '../components/home/CategoryRail';
import ProductShelf from '../components/home/ProductShelf';
import PromoBanners from '../components/home/PromoBanners';
import SaleHero from '../components/home/SaleHero';
import ServiceStrip from '../components/home/ServiceStrip';
import WholesaleBanner from '../components/home/WholesaleBanner';
import WhyChoose from '../components/home/WhyChoose';
import Deferred from '../components/ui/Deferred';
import Seo from '../components/ui/Seo';
import { runtime } from '../data/runtime';
import { bestSellers, categoryName, featuredProducts, getProduct, hasBestSellerData, inCategory, newArrivals, retailProducts } from '../lib/catalog';
import { collections } from '../lib/collections';
import { organizationLd } from '../lib/seo';

// The homepage is the retail store: every list here draws from retail products only
// (lib/catalog.js keeps wholesale packs out of inCategory, newArrivals and the rest).

const PER_SHELF = 12;

/**
 * Picks up to `count` products, preferring ones no earlier section has shown, so the
 * page doesn't repeat itself. Falls back to repeats only when a range is too small.
 */
function picker() {
  const used = new Set();
  return (list, count = PER_SHELF) => {
    const seenPhoto = new Set();
    const distinct = list.filter((product) => !seenPhoto.has(product.image) && seenPhoto.add(product.image));
    const fresh = distinct.filter((product) => !used.has(product.handle));
    const chosen = [...fresh, ...distinct.filter((product) => used.has(product.handle))].slice(0, count);
    chosen.forEach((product) => used.add(product.handle));
    return chosen;
  };
}

const TRENDING_CATEGORIES = ['plastic-products', 'aluminium-products', 'clear-containers', 'black-base-containers', 'paper-products', 'cleaning-tools'];
const single = (key, label, items, linkTo, extra = {}) => [{ key, label, items, linkTo, ...extra }];

// Built once: the catalogue is static, so the sections never change between renders.
const take = picker();
const trending = [
  { key: 'all', label: 'All', items: take(featuredProducts()), linkTo: '/shop' },
  ...TRENDING_CATEGORIES.map((handle) => ({ key: handle, label: categoryName(handle), items: take(inCategory(handle), 10), linkTo: `/category/${handle}` })),
];
const offers = collections.offers;

// Homepage settings from the admin dashboard: order, visibility, titles and hand-picked
// products. Picks are kept only if they are retail products, so wholesale items never show here.
const config = new Map((runtime()?.homepage?.sections ?? []).map((section) => [section.key, section]));
const retailSet = new Set(retailProducts);
const picked = (key, fallback) => {
  const handles = config.get(key)?.handles ?? [];
  const chosen = handles.map(getProduct).filter((product) => product && retailSet.has(product));
  return chosen.length ? chosen : fallback;
};
const titled = (key, fallback) => config.get(key)?.title || fallback;

const sections = {
  offers: single('offers', offers.title, take(picked('offers', offers.items())), '/offers', { highlightPrice: true }),
  best: single('best', 'Best sellers', take(picked('best', bestSellers())), '/shop'),
  fresh: single('new', 'New arrivals', take(picked('new', newArrivals(40))), '/new-arrivals', { badge: 'New' }),
  food: single('food', 'Food packaging', take(picked('food', collections.food.items())), '/food-packaging'),
  eco: single('eco', 'Eco-friendly', take(picked('eco', collections.eco.items())), '/category/eco-friendly-products'),
  recommended: single('recommended', 'Recommended', take(picked('recommended', retailProducts.filter((product) => product.images?.length > 1).slice(40))), '/shop'),
};
const trendingPicks = picked('trending', null);
if (trendingPicks) trending.unshift({ key: 'picked', label: 'Top picks', items: take(trendingPicks), linkTo: '/shop' });

const DEFAULT_ORDER = ['categories', 'best', 'trending', 'new', 'promo', 'offers', 'food', 'eco', 'recommended', 'why'];
const order = config.size ? [...config.values()].sort((a, b) => a.order - b.order).filter((section) => section.visible !== false).map((section) => section.key) : DEFAULT_ORDER;

const RENDER = {
  categories: () => <CategoryRail key="categories" title={titled('categories', 'Shop by Category')} featured={config.get('categories')?.handles ?? []} />,
  trending: () => <ProductShelf key="trending" id="home-trending" eyebrow="Across our range" title={titled('trending', 'Featured Products')} tabs={trending} />,
  offers: () => <ProductShelf key="offers" id="home-offers" eyebrow={offers.eyebrow} title={titled('offers', offers.title === 'Special offers' ? 'Special Offers' : 'Special Offers: Everyday Low Prices')} tabs={sections.offers} />,
  best: () => <ProductShelf key="best" id="home-best" eyebrow={hasBestSellerData ? 'Customer favourites' : 'Everyday essentials'} title={titled('best', hasBestSellerData ? 'Best Sellers' : 'Everyday Essentials')} tabs={sections.best} />,
  promo: () => <PromoBanners key="promo" />,
  new: () => <ProductShelf key="new" id="home-new" eyebrow="Just added" title={titled('new', 'New Arrivals')} tabs={sections.fresh} />,
  food: () => <ProductShelf key="food" id="home-food" eyebrow="Takeaway and catering" title={titled('food', 'Food Packaging Essentials')} tabs={sections.food} />,
  eco: () => <ProductShelf key="eco" id="home-eco" eyebrow="Lower-impact range" title={titled('eco', 'Eco-Friendly Packaging')} tabs={sections.eco} />,
  recommended: () => <ProductShelf key="recommended" id="home-recommended" eyebrow="Picked for you" title={titled('recommended', 'Recommended Products')} tabs={sections.recommended} />,
  why: () => <WhyChoose key="why" />,
};

export default function Home() {
  return (
    <>
      <Seo
        jsonLd={organizationLd()}
        description={`${retailProducts.length} packaging products for homes and businesses: food containers, aluminium foil, kraft and paper packaging, cleaning and hygiene supplies. Delivered across all 7 emirates from Sharjah.`}
      />
      {/* The sale campaign with posters for products on offer; the homepage slides when nothing is on offer. */}
      <SaleHero />
      <ServiceStrip />
      {/* The first two sections render at once; the rest when they come near the screen. */}
      {order.filter((key) => key !== 'why').map((key, index) => (index < 2 ? RENDER[key]?.() : RENDER[key] && <Deferred key={key} minHeight={520}>{RENDER[key]()}</Deferred>))}
      {/* Always last: the way to the separate wholesale page, then the reasons to choose the store. */}
      <Deferred minHeight={300}>
        <WholesaleBanner />
        {order.includes('why') && RENDER.why()}
      </Deferred>
    </>
  );
}
