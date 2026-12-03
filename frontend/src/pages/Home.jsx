import CategoryRail from '../components/home/CategoryRail';
import HeroSlider from '../components/home/HeroSlider';
import ProductShelf from '../components/home/ProductShelf';
import PromoBanners from '../components/home/PromoBanners';
import WhyChoose from '../components/home/WhyChoose';
import Seo from '../components/ui/Seo';
import { bestSellers, categoryName, featuredProducts, hasBestSellerData, inCategory, newArrivals, retailProducts } from '../lib/catalog';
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
const sections = {
  offers: single('offers', offers.title, take(offers.items()), '/offers', { highlightPrice: true }),
  best: single('best', 'Best sellers', take(bestSellers()), '/shop'),
  fresh: single('new', 'New arrivals', take(newArrivals(40)), '/new-arrivals', { badge: 'New' }),
  food: single('food', 'Food packaging', take(collections.food.items()), '/food-packaging'),
  eco: single('eco', 'Eco-friendly', take(collections.eco.items()), '/category/eco-friendly-products'),
  recommended: single('recommended', 'Recommended', take(retailProducts.filter((product) => product.images?.length > 1).slice(40)), '/shop'),
};

export default function Home() {
  return (
    <>
      <Seo
        jsonLd={organizationLd()}
        description={`${retailProducts.length} packaging products for homes and businesses: food containers, aluminium foil, kraft and paper packaging, cleaning and hygiene supplies. Delivered across all 7 emirates from Sharjah.`}
      />
      <HeroSlider />
      <CategoryRail />
      <ProductShelf id="home-trending" eyebrow="Popular right now" title="Trending Products" tabs={trending} tinted />
      <ProductShelf id="home-offers" eyebrow={offers.eyebrow} title={offers.title === 'Special offers' ? 'Special Offers' : 'Special Offers: Everyday Low Prices'} tabs={sections.offers} />
      <ProductShelf id="home-best" eyebrow={hasBestSellerData ? 'Customer favourites' : 'Everyday essentials'} title={hasBestSellerData ? 'Best Sellers' : 'Everyday Essentials'} tabs={sections.best} tinted />
      <PromoBanners />
      <ProductShelf id="home-new" eyebrow="Just added" title="New Arrivals" tabs={sections.fresh} tinted />
      <ProductShelf id="home-food" eyebrow="Takeaway and catering" title="Food Packaging Essentials" tabs={sections.food} />
      <ProductShelf id="home-eco" eyebrow="Lower-impact range" title="Eco-Friendly Packaging" tabs={sections.eco} tinted />
      <ProductShelf id="home-recommended" eyebrow="Picked for you" title="Recommended Products" tabs={sections.recommended} />
      <WhyChoose />
    </>
  );
}
