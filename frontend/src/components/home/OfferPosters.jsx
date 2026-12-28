import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { runtime } from '../../data/runtime';
import { categoryName, discountPercent, imageUrl, inCategory, shortTitle } from '../../lib/catalog';
import { collections, saleHeroPosters } from '../../lib/collections';

// Poster colours (the admin's per-product choice, admin/shared/validate.js POSTER_BACKGROUNDS); 'auto' takes turns.
const COLOURS = { ice: 'bg-[#e1edfc]', cream: 'bg-[#fbf0dc]', mint: 'bg-[#e0f3e9]', lavender: 'bg-[#ece7fb]', peach: 'bg-[#fde7dc]' };
const TURNS = ['ice', 'cream', 'lavender'];
const colour = (choice, index) => COLOURS[choice] ?? COLOURS[TURNS[index % TURNS.length]];

// Without offers: three category campaigns with real product counts and photos, no discounts.
const CAMPAIGNS = [
  { key: 'paper', items: () => inCategory('paper-products'), title: () => categoryName('paper-products'), to: '/category/paper-products' },
  { key: 'food', items: () => collections.food.items(), title: () => 'Food Packaging', to: '/food-packaging' },
  { key: 'aluminium', items: () => inCategory('aluminium-products'), title: () => categoryName('aluminium-products'), to: '/category/aluminium-products' },
];
const LONG = /handle|stick|broom|mop|brush|squeegee|roll/i;
const photoFrom = (list) => list.find((product) => product.in_stock !== false && product.image && !LONG.test(product.title))?.image;

const offersOn = runtime()?.homepage?.saleHero?.enabled !== false;
const offers = offersOn ? saleHeroPosters(3) : [];
const posters = offers.length
  ? offers.map((product, index) => ({
      key: product.handle,
      eyebrow: categoryName(product.category),
      title: product.promo?.title || shortTitle(product),
      off: discountPercent(product),
      image: product.image,
      to: `/product/${product.handle}`,
      tone: colour(product.promo?.background, index),
    }))
  : CAMPAIGNS.map((campaign, index) => {
      const items = campaign.items();
      return { key: campaign.key, eyebrow: `${items.length} products`, title: campaign.title(), image: photoFrom(items), to: campaign.to, tone: colour(null, index), count: items.length };
    }).filter((poster) => poster.count && poster.image);

/**
 * Three small advertisement posters under Top Picks: products on offer (their real discount, set up per
 * product in the admin), or category campaigns when nothing is on offer. Side by side on computers, a
 * swipeable row on tablets, and on phones one wide poster with two taller ones side by side underneath.
 */
export default function OfferPosters() {
  if (!posters.length) return null;
  return (
    // On phones the offers are already on the cards under the hero banner (HeroOfferCards), so only the
    // category ranges (no offers) show here.
    <section className={`py-3 sm:py-4 ${offers.length ? 'max-md:hidden' : ''}`} aria-label={offers.length ? 'Offers' : 'Featured ranges'}>
      <ul className="shell grid grid-cols-2 gap-3 sm:no-scrollbar sm:flex sm:snap-x sm:snap-mandatory sm:gap-4 sm:overflow-x-auto md:grid md:grid-cols-3 md:gap-3 md:overflow-visible lg:gap-4">
        {posters.map((poster, index) => {
          // On phones every poster after the first is half width: text on top, photo in the bottom corner.
          const half = index > 0;
          return (
            <li key={poster.key} className={`min-w-0 sm:w-[58%] sm:shrink-0 sm:snap-start md:w-auto ${half ? '' : 'max-sm:col-span-2'}`}>
              <Link
                to={poster.to}
                className={`group relative flex overflow-hidden rounded-[18px] sm:h-[168px] sm:flex-row sm:items-center sm:pl-6 sm:pr-0 sm:pt-0 md:h-[150px] md:pl-4 lg:h-[168px] lg:pl-5 xl:pl-6 ${
                  half ? 'h-[200px] flex-col items-start px-3.5 pt-4' : 'h-[150px] items-center pl-5'
                } ${poster.tone}`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute rounded-full bg-white/55 sm:-right-10 sm:top-1/2 sm:bottom-auto sm:size-[210px] sm:-translate-y-1/2 ${
                    half ? '-bottom-12 -right-12 size-[160px]' : '-right-10 top-1/2 size-[190px] -translate-y-1/2'
                  }`}
                />
                <span className={`relative z-10 min-w-0 sm:max-w-[58%] md:max-w-[62%] xl:max-w-[58%] ${half ? 'max-w-full' : 'max-w-[54%] min-[360px]:max-w-[58%]'}`}>
                  <span className={`block truncate font-bold uppercase tracking-[0.1em] text-blue sm:text-[11.5px] ${half ? 'text-[10.5px]' : 'text-[11.5px]'}`}>{poster.eyebrow}</span>
                  <span className={`mt-1 line-clamp-2 font-serif font-semibold leading-[1.15] text-navy sm:text-[21px] md:text-[17px] lg:text-[19px] xl:text-[21px] ${half ? 'text-[17px]' : 'text-[20px]'}`}>{poster.title}</span>
                  {poster.off ? (
                    <span className="mt-1.5 inline-block rounded-full bg-red px-2 py-[2px] text-[11px] font-extrabold text-white">Save {poster.off}%</span>
                  ) : null}
                  <span className={`mt-2 items-center gap-1 text-[12.5px] font-bold text-navy group-hover:text-brand sm:flex ${half ? 'hidden' : 'flex'}`}>
                    Shop Now <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </span>
                </span>
                <img
                  src={imageUrl(poster.image, 320)}
                  srcSet={`${imageUrl(poster.image, 320)} 320w, ${imageUrl(poster.image, 480)} 480w`}
                  sizes="132px"
                  alt=""
                  width="320"
                  height="320"
                  loading="lazy"
                  decoding="async"
                  className={`absolute z-10 object-contain mix-blend-multiply transition-transform duration-300 group-hover:scale-105 sm:bottom-3 sm:right-3 sm:size-[132px] md:size-[84px] lg:size-[108px] xl:size-[132px] ${
                    half ? 'bottom-2 right-2 size-[98px]' : 'bottom-3 right-3 size-[104px] min-[360px]:size-[122px]'
                  }`}
                />
                {half && (
                  <span aria-hidden="true" className="absolute bottom-3.5 left-3.5 z-10 grid size-8 place-items-center rounded-full bg-navy text-white sm:hidden">
                    <ArrowRight size={15} />
                  </span>
                )}
                <span className="sr-only">{index + 1} of {posters.length}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
