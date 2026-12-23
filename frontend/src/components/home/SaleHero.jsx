import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { runtime } from '../../data/runtime';
import { discountPercent, formatAED, imageUrl } from '../../lib/catalog';
import { originalPrice } from '../../lib/productData';
import { popularHeroPosters, saleHeroPosters } from '../../lib/collections';
import { priceText } from '../../lib/wholesale';
import HeroSlider from './HeroSlider';

// Poster colours an admin can choose per product (admin/shared/validate.js POSTER_BACKGROUNDS).
// All lighter than the hero, so the posters stand out from it.
const BACKGROUNDS = {
  blue: 'from-[#2a78d6] to-[#1458b5]',
  royal: 'from-[#3f63de] to-[#2443b0]',
  navy: 'from-[#1d4f96] to-[#123a78]',
  ocean: 'from-[#1690b3] to-[#0b6f92]',
};

const settings = {
  enabled: true,
  heading: 'GRAND PACKAGING SALE',
  subtitle: 'Big Deals. Better Packaging.',
  popularHeading: 'POPULAR PACKAGING PICKS',
  popularSubtitle: 'Quality packaging for every business.',
  ...runtime()?.homepage?.saleHero,
};
// Products on offer when there are any (with their discount); otherwise popular products at their normal price.
const offers = settings.enabled === false ? [] : saleHeroPosters();
const sale = offers.length > 0;
const posters = settings.enabled === false ? [] : sale ? offers : popularHeroPosters();
const heading = sale ? settings.heading : settings.popularHeading;
const subtitle = sale ? settings.subtitle : settings.popularSubtitle;

/**
 * "GRAND PACKAGING SALE" → a small gold first word between sparkles, a large middle word with a
 * soft 3D shadow, and the last word on a gold ribbon, like a festive sale stamp.
 */
function Heading({ text }) {
  const words = text.trim().split(/\s+/);
  const big = 'block text-[34px] font-black leading-[0.95] tracking-[-0.015em] text-white [text-shadow:0_3px_0_#0a2a6b,0_10px_24px_rgba(0,10,40,0.45)] sm:text-[48px] lg:text-[52px] [@media(min-width:1024px)_and_(min-height:800px)]:text-[60px]';
  if (words.length < 3) return <span className={big}>{text}</span>;
  return (
    <>
      <span className="flex items-center justify-center gap-2 text-[12px] font-extrabold tracking-[0.34em] text-[#ffcf4d] sm:text-[15px]">
        <span aria-hidden="true">✦</span>
        {words[0]}
        <span aria-hidden="true">✦</span>
      </span>
      <span className={`mt-1 ${big}`}>{words.slice(1, -1).join(' ')}</span>
      <span className="relative mx-auto mt-2 block w-fit">
        <span className="relative z-10 block rounded-[6px] bg-gradient-to-b from-[#ffd65c] to-[#f5ae1b] px-5 py-[3px] text-[12px] font-black tracking-[0.36em] text-[#0a2a6b] shadow-[0_4px_12px_rgba(0,0,0,0.25)] sm:px-6 sm:text-[14px]">
          {words.at(-1)}
        </span>
        {/* Ribbon tails. */}
        <span className="absolute -left-2.5 top-1.5 h-full w-4 -skew-y-12 rounded-l-[3px] bg-[#c98500]" aria-hidden="true" />
        <span className="absolute -right-2.5 top-1.5 h-full w-4 skew-y-12 rounded-r-[3px] bg-[#c98500]" aria-hidden="true" />
      </span>
    </>
  );
}

/** Light rays, a dotted texture, sparkles and (only while something is on offer) % stickers. Decorative only. */
function Decorations({ sale }) {
  const star = (className) => (
    <svg viewBox="0 0 24 24" className={`absolute fill-current ${className}`} aria-hidden="true">
      <path d="M12 0c.6 6.2 5.8 11.4 12 12-6.2.6-11.4 5.8-12 12-.6-6.2-5.8-11.4-12-12C6.2 11.4 11.4 6.2 12 0z" />
    </svg>
  );
  const tag = (className, colour) => (
    <span className={`absolute flex items-center justify-center rounded-[10px] text-[15px] font-black shadow-[0_6px_18px_rgba(0,0,0,0.3)] ${colour} ${className}`} aria-hidden="true">%</span>
  );
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {/* Sunburst behind the heading, fading out towards the edges. */}
      <div className="absolute inset-0 bg-[repeating-conic-gradient(from_0deg_at_50%_18%,rgba(255,255,255,0.055)_0deg_7deg,transparent_7deg_14deg)] [mask-image:radial-gradient(ellipse_70%_75%_at_50%_18%,black,transparent)]" />
      <div className="absolute left-1/2 top-[-120px] size-[560px] -translate-x-1/2 rounded-full bg-[#2b7bea]/40 blur-3xl" />
      <div className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.09)_1px,transparent_1.5px)] [background-size:18px_18px] [mask-image:linear-gradient(to_bottom,transparent,black_60%,transparent)]" />
      <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-[#001b45]/70 to-transparent" />
      {star('left-[9%] top-[20%] size-3.5 text-[#ffcf4d]/85')}
      {star('left-[23%] top-[8%] size-2 text-white/70')}
      {star('right-[21%] top-[13%] size-2.5 text-white/75')}
      {star('right-[8%] top-[30%] size-4 text-[#ffcf4d]/75')}
      {star('left-[31%] top-[30%] size-1.5 text-white/55 hidden md:block')}
      {star('right-[33%] top-[5%] size-2 text-[#ffcf4d]/65 hidden md:block')}
      {sale && tag('left-[4%] top-[12%] size-9 rotate-[-14deg] hidden sm:flex', 'bg-[#ffcf4d] text-[#0a2a6b]')}
      {sale && tag('right-[5%] top-[10%] size-10 rotate-[12deg] hidden sm:flex', 'bg-red text-white')}
    </div>
  );
}

/** Soft edges on the poster row where more posters are hidden, so the row doesn't end in a hard cut. */
const fade = ({ start, end }) => `linear-gradient(to right, ${start ? '#000' : 'transparent'}, #000 36px, #000 calc(100% - 36px), ${end ? '#000' : 'transparent'})`;

function Poster({ product, eager, sale }) {
  const link = `/product/${product.handle}`;
  const title = product.promo?.title || product.title;
  const off = sale ? discountPercent(product) : 0;
  const price = off ? '' : priceText(product);
  // "From AED 1,234.00" → "From", "AED" small and the amount large.
  const [, from, amount] = /^(From )?AED (.+)$/.exec(price) ?? [null, '', price];
  const was = off ? originalPrice(product) : null;
  return (
    <li className="w-[clamp(124px,36vw,164px)] shrink-0 snap-start sm:w-[172px] lg:w-[188px] [@media(min-width:1024px)_and_(min-height:800px)]:w-[204px]">
      <article
        className={`group relative flex h-[214px] flex-col overflow-hidden rounded-t-[24px] rounded-b-[16px] bg-gradient-to-b shadow-[0_12px_26px_rgba(0,16,48,0.45)] ring-1 ring-white/20 transition duration-200 hover:-translate-y-1 hover:shadow-[0_18px_34px_rgba(0,16,48,0.55)] hover:ring-[#ffcf4d]/70 sm:h-[232px] lg:h-[236px] [@media(min-width:1024px)_and_(min-height:800px)]:h-[262px] ${BACKGROUNDS[product.promo?.background] ?? BACKGROUNDS.blue}`}
      >
        {/* A soft shine across the top of the card. */}
        <span className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-white/20 to-transparent" aria-hidden="true" />
        <Link to={link} className="relative line-clamp-2 min-h-[2.6em] px-2.5 pt-2.5 text-center text-[12px] font-extrabold leading-[1.3] text-white transition-colors [text-shadow:0_1px_2px_rgba(0,0,0,0.25)] hover:text-[#ffe08a] sm:px-3 sm:text-[13px]">
          {title}
        </Link>
        {/* Same link as the name: clickable, but skipped by keyboard and screen readers so it isn't announced twice. */}
        <Link to={link} tabIndex={-1} aria-hidden="true" className="relative mx-2 mb-2 mt-1.5 flex flex-1 items-center justify-center overflow-hidden rounded-[14px] bg-[radial-gradient(circle_at_50%_42%,#ffffff_55%,#edf3ff)] shadow-[0_4px_12px_rgba(0,16,48,0.25)]">
          <img
            src={imageUrl(product.image, 320)}
            alt=""
            width="320"
            height="320"
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
            className="absolute inset-0 size-full object-contain p-1.5 mix-blend-multiply transition-transform duration-300 group-hover:scale-[1.08]"
          />
          {/* The real sale price and the regular price, the same as on the product page. */}
          {was && (
            <span className="absolute bottom-1.5 left-1/2 flex -translate-x-1/2 items-baseline gap-1 whitespace-nowrap rounded-full bg-white/95 px-2 py-[2px] text-[10.5px] font-extrabold text-[#0a2a6b] shadow-[0_2px_6px_rgba(10,42,107,0.18)] ring-1 ring-[#0a2a6b]/10 sm:text-[11px]">
              {formatAED(product.price)}
              <s className="text-[9.5px] font-semibold text-ink/55 sm:text-[10px]">{was.toFixed(2)}</s>
            </span>
          )}
        </Link>
        {/* Coupon-style strip: a dashed tear line, the discount (or the real price) and the button. */}
        <div className="relative border-t-2 border-dashed border-[#b77900]/35 bg-gradient-to-b from-[#ffd65c] to-[#f5ae1b] px-2 pb-2 pt-1.5 text-center text-[#0a2a6b]">
          {off ? (
            <span className="flex items-baseline justify-center gap-1 leading-none">
              <span className="text-[22px] font-black tracking-[-0.03em] sm:text-[25px]">{off}%</span>
              <span className="text-[12px] font-black tracking-[0.06em] sm:text-[13px]">OFF</span>
            </span>
          ) : (
            <span className="flex items-baseline justify-center gap-1 whitespace-nowrap leading-none">
              {from && <span className="text-[10px] font-bold sm:text-[11px]">From</span>}
              <span className="text-[11px] font-black sm:text-[12px]">AED</span>
              <span className="text-[20px] font-black tracking-[-0.02em] sm:text-[23px]">{amount}</span>
            </span>
          )}
          <Link
            to={link}
            aria-label={`Shop now: ${title}, ${off ? `${off}% off` : price}`}
            className="mt-1 inline-flex items-center gap-0.5 rounded-full bg-[#0a2a6b] px-2.5 py-[3px] text-[10.5px] font-bold text-white transition-colors hover:bg-red sm:text-[11px]"
          >
            Shop Now <ChevronRight size={11} aria-hidden="true" />
          </Link>
        </div>
      </article>
    </li>
  );
}

/**
 * The homepage hero: posters for products on offer with their discount (lib/deals.js heroPosters,
 * set up per product in the admin). With nothing on offer it shows popular products at their
 * normal price under a non-sale heading, so a discount is never made up. Switched off under
 * Banners & homepage, the homepage slides show instead.
 */
export default function SaleHero() {
  const track = useRef(null);
  const section = useRef(null);
  const [height, setHeight] = useState();

  // On computers (1024px and wider) the hero fills the screen below the header (and announcement bar),
  // at most 1000px tall; on phones and tablets it keeps its natural height so the next sections stay close.
  useLayoutEffect(() => {
    const fit = () => {
      const el = section.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setHeight(window.matchMedia('(min-width: 1024px)').matches ? Math.min(1000, Math.max(0, window.innerHeight - top)) : undefined);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  const [scroll, setScroll] = useState({ can: false, start: true, end: true });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    setScroll({ can: el.scrollWidth > el.clientWidth + 2, start: el.scrollLeft <= 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 });
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure]);

  if (!posters.length) return <HeroSlider />;

  const move = (direction) => {
    const el = track.current;
    el?.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const arrow = 'absolute top-1/2 z-10 hidden size-9 -translate-y-1/2 items-center justify-center rounded-full bg-white text-brand shadow-[0_4px_12px_rgba(0,20,50,0.35)] transition hover:bg-[#ffc94a] hover:text-navy disabled:pointer-events-none disabled:opacity-0 md:flex';

  return (
    <section ref={section} style={height ? { minHeight: height } : undefined} className="relative flex flex-col justify-center overflow-hidden bg-[radial-gradient(ellipse_at_top,#0b4fb0_0%,#063c8f_45%,#032b6d_100%)] pb-5 pt-5 sm:pb-6 sm:pt-6 lg:pb-5 lg:pt-4" aria-labelledby="sale-hero-heading">
      <h1 className="sr-only">Ideal Pack: wholesale and retail packaging supplies across the UAE</h1>
      <Decorations sale={sale} />
      <div className="shell relative flex w-full flex-col justify-center gap-4 sm:gap-5 lg:gap-[clamp(20px,4.5vh,48px)]">
        <div className="mx-auto w-fit max-w-full px-2 pt-1 text-center">
          <h2 id="sale-hero-heading" className="uppercase">
            <Heading text={heading} />
          </h2>
          {subtitle && <p className="mt-2.5 text-[13px] font-semibold tracking-[0.01em] text-[#d6e6ff] sm:text-[15px]">{subtitle}</p>}
        </div>

        <div className="relative">
          {scroll.can && (
            <button type="button" onClick={() => move(-1)} disabled={scroll.start} aria-label="Previous offers" className={`${arrow} -left-2 lg:-left-4`}>
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
          )}
          <ul
            ref={track}
            onScroll={measure}
            style={scroll.can ? { maskImage: fade(scroll), WebkitMaskImage: fade(scroll) } : undefined}
            className="no-scrollbar mx-auto flex w-max max-w-full snap-x snap-mandatory scroll-px-1 gap-3 overflow-x-auto overscroll-x-contain scroll-smooth -mb-6 -mt-2 px-1 pb-8 pt-3 sm:gap-4"
          >
            {posters.map((product, index) => (
              <Poster key={product.handle} product={product} eager={index < 6} sale={sale} />
            ))}
          </ul>
          {scroll.can && (
            <button type="button" onClick={() => move(1)} disabled={scroll.end} aria-label="Next offers" className={`${arrow} -right-2 lg:-right-4`}>
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
