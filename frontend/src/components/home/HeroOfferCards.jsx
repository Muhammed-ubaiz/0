import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { runtime } from '../../data/runtime';
import { discountPercent, imageUrl, shortTitle } from '../../lib/catalog';
import { saleHeroPosters } from '../../lib/collections';

// Card colours: the admin's poster colour for the product when one is chosen, otherwise pastel blue and cream in turn.
const COLOURS = { ice: 'bg-[#e1edfc]', cream: 'bg-[#fbf0dc]', mint: 'bg-[#e0f3e9]', lavender: 'bg-[#ece7fb]', peach: 'bg-[#fde7dc]' };
const TURNS = ['ice', 'cream'];

// The same offers as the homepage posters: retail products in stock with a real sale price, in the admin's
// poster order, without the ones the admin switched off. None (or offers switched off): no cards.
const offersOn = runtime()?.homepage?.saleHero?.enabled !== false;
const cards = offersOn ? saleHeroPosters(2) : [];

/** Two mini offer posters under the phone hero banner; each opens its product page. Phones only. */
export default function HeroOfferCards() {
  if (!cards.length) return null;
  return (
    <section className="pt-2.5 md:hidden" aria-label="Today's offers">
      <ul className={`shell grid gap-2.5 px-3 ${cards.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {cards.map((product, index) => {
          const off = discountPercent(product);
          const name = product.promo?.title || shortTitle(product);
          const tone = COLOURS[product.promo?.background] ?? COLOURS[TURNS[index % TURNS.length]];
          return (
            <li key={product.handle} className="min-w-0">
              <Link
                to={`/product/${product.handle}`}
                aria-label={`${name}, ${off}% off. Shop now`}
                className={`group relative flex h-[clamp(112px,35vw,138px)] overflow-hidden rounded-[16px] p-3 ${tone}`}
              >
                <span aria-hidden="true" className="absolute -bottom-8 -right-8 size-[110px] rounded-full bg-white/60 min-[400px]:size-[124px]" />
                <img
                  src={imageUrl(product.image, 320)}
                  srcSet={`${imageUrl(product.image, 320)} 320w, ${imageUrl(product.image, 480)} 480w`}
                  sizes="80px"
                  alt=""
                  width="320"
                  height="320"
                  loading="lazy"
                  decoding="async"
                  className="absolute bottom-1.5 right-1.5 size-[44%] object-contain mix-blend-multiply transition-transform duration-300 group-hover:scale-105"
                />
                <span className="relative z-10 flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[8.5px] font-bold uppercase tracking-[0.06em] text-blue min-[375px]:text-[9.5px] min-[375px]:tracking-[0.12em]">Special offer</span>
                  <span className="mt-0.5 flex items-baseline gap-0.5 leading-none text-red">
                    <span className="text-[22px] font-extrabold tracking-[-0.02em] min-[375px]:text-[24px]">{off}%</span>
                    <span className="text-[10px] font-extrabold uppercase">off</span>
                  </span>
                  <span className="mt-1 line-clamp-2 max-w-[60%] text-[11px] font-semibold leading-tight text-navy min-[375px]:text-[11.5px]">{name}</span>
                  <span className="mt-auto inline-flex items-center gap-1 text-[11px] font-bold text-navy group-hover:text-brand">
                    Shop Now <ArrowRight size={12} aria-hidden="true" />
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
