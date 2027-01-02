import { Sparkles } from 'lucide-react';
import CategoryRail from '../components/home/CategoryRail';
import HeroOfferCards from '../components/home/HeroOfferCards';
import HeroSlider from '../components/home/HeroSlider';
import NewsletterBand from '../components/home/NewsletterBand';
import OfferPosters from '../components/home/OfferPosters';
import ProductRow from '../components/home/ProductRow';
import ServiceStrip from '../components/home/ServiceStrip';
import Testimonials from '../components/home/Testimonials';
import Deferred from '../components/ui/Deferred';
import Seo from '../components/ui/Seo';
import { runtime } from '../data/runtime';
import { bestSellers, featuredProducts, getProduct, hasBestSellerData, newArrivals, retailProducts } from '../lib/catalog';
import { deals } from '../lib/collections';
import { organizationLd, websiteLd } from '../lib/seo';

// The homepage is the retail store: every list here draws from retail products only
// (lib/catalog.js keeps wholesale packs out of newArrivals, bestSellers and the rest).

const PER_ROW = 12;

/** Picks up to `count` products no earlier section has shown, so the page doesn't repeat itself. */
function picker() {
  const used = new Set();
  return (list, count = PER_ROW) => {
    const seenPhoto = new Set();
    const distinct = list.filter((product) => !seenPhoto.has(product.image) && seenPhoto.add(product.image));
    const fresh = distinct.filter((product) => !used.has(product.handle));
    const chosen = [...fresh, ...distinct.filter((product) => used.has(product.handle))].slice(0, count);
    chosen.forEach((product) => used.add(product.handle));
    return chosen;
  };
}

// Homepage settings from the admin dashboard: visibility, titles and hand-picked products. Picks are
// kept only if they are retail products, so wholesale items never show here.
const config = new Map((runtime()?.homepage?.sections ?? []).map((section) => [section.key, section]));
const shown = (key) => config.get(key)?.visible !== false;
const retailSet = new Set(retailProducts);
const picked = (key, fallback) => {
  const chosen = (config.get(key)?.handles ?? []).map(getProduct).filter((product) => product && retailSet.has(product));
  return chosen.length ? chosen : fallback;
};
const titled = (key, fallback) => config.get(key)?.title || fallback;

// Built once: the catalogue is loaded before the app starts. Top picks are today's real offers,
// then the admin's picks or featured products.
const take = picker();
const offers = runtime()?.homepage?.saleHero?.enabled !== false ? deals(PER_ROW) : [];
const topPicks = take(offers.length >= 4 ? offers : picked('offers', featuredProducts()));
const best = take(picked('best', bestSellers()));
const fresh = take(picked('new', newArrivals(40)));

export default function Home() {
  return (
    <div className="bg-white">
      <Seo
        jsonLd={[organizationLd(), websiteLd()]}
        description={`${retailProducts.length} packaging products for homes and businesses: food containers, aluminium foil, kraft and paper packaging, cleaning and hygiene supplies. Delivered across all 7 emirates from Sharjah.`}
      />
      <HeroSlider />
      {shown('promo') && <HeroOfferCards />}
      {shown('categories') && <CategoryRail title={titled('categories', 'Shop by Category')} featured={config.get('categories')?.handles ?? []} />}
      {shown('offers') && (
        <ProductRow
          id="home-top-picks"
          title={titled('offers', 'Top Picks For You')}
          accent={<Sparkles size={17} className="text-[#f5a623]" aria-hidden="true" />}
          link={{ label: 'See All Deals', to: '/offers' }}
          products={topPicks}
        />
      )}
      {/* The rest renders when it comes near the screen. */}
      <Deferred minHeight={180}>{shown('promo') && <OfferPosters />}</Deferred>
      {shown('best') && (
        <Deferred minHeight={400}>
          <ProductRow
            id="home-best"
            title={titled('best', hasBestSellerData ? 'Best Selling Products' : 'Everyday Essentials')}
            link={{ label: 'View all', to: '/shop' }}
            products={best}
          />
        </Deferred>
      )}
      {shown('new') && (
        <Deferred minHeight={400}>
          <ProductRow id="home-new" title={titled('new', 'New Arrivals')} link={{ label: 'View all', to: '/new-arrivals' }} products={fresh} />
        </Deferred>
      )}
      <Deferred minHeight={500}>
        <Testimonials />
        <NewsletterBand />
        <ServiceStrip />
      </Deferred>
    </div>
  );
}
