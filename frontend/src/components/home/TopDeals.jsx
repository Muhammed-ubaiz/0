import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { discountPercent, formatAED, imageUrl } from '../../lib/catalog';
import { deals as dealList } from '../../lib/collections';
import { originalPrice } from '../../lib/productData';

const deals = dealList();

function DealCard({ product }) {
  const link = `/product/${product.handle}`;
  const off = discountPercent(product);
  return (
    <li className="w-[calc((100%-0.75rem)/2)] shrink-0 snap-start sm:w-[calc((100%-1.5rem)/3)] md:w-[calc((100%-2.25rem)/4)] lg:w-[calc((100%-3rem)/5)] xl:w-[calc((100%-3.75rem)/6)]">
      <article className="group relative flex h-full flex-col overflow-hidden rounded-lg border border-line bg-white transition-shadow hover:shadow-[0_4px_14px_rgba(0,35,77,0.10)]">
        <div className="relative aspect-square bg-white">
          {/* Same link as the name: clickable, but skipped by keyboard and screen readers so it isn't announced twice. */}
          <Link to={link} tabIndex={-1} aria-hidden="true" className="absolute inset-0 p-2.5">
            <img
              src={imageUrl(product.image, 320)}
              srcSet={`${imageUrl(product.image, 320)} 320w, ${imageUrl(product.image, 480)} 480w`}
              sizes="(min-width: 1280px) 200px, (min-width: 1024px) 190px, (min-width: 640px) 30vw, 46vw"
              alt=""
              width="320"
              height="320"
              loading="lazy"
              decoding="async"
              className="size-full object-contain photo-clean transition-transform duration-300 group-hover:scale-[1.03]"
            />
          </Link>
          <span className="absolute left-2 top-2 rounded bg-red px-1.5 py-0.5 text-[11.5px] font-bold leading-tight text-white">{off}% off</span>
        </div>
        <div className="flex flex-1 flex-col border-t border-line/70 px-2.5 pb-2.5 pt-2">
          <Link to={link} className="line-clamp-2 min-h-[2.6em] text-[13px] font-semibold leading-[1.3] text-ink hover:text-blue">
            {product.title}
          </Link>
          <p className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5">
            <span className="text-[15px] font-extrabold text-ink">{formatAED(product.price)}</span>
            <span className="text-[12px] text-ink/65 line-through">
              <span className="sr-only">was </span>
              {formatAED(originalPrice(product))}
            </span>
          </p>
          <Link
            to={link}
            aria-label={`Shop now: ${product.title}`}
            className="mt-2 flex h-8 items-center justify-center rounded-md bg-blue text-[12.5px] font-bold text-white transition-colors hover:bg-brand"
          >
            Shop Now
          </Link>
        </div>
      </article>
    </li>
  );
}

/** Compact deal cards under the hero. Renders nothing when no product is on offer. */
export default function TopDeals() {
  const track = useRef(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 });
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure]);

  if (!deals.length) return null;

  const scroll = (direction) => {
    const el = track.current;
    el?.scrollBy({ left: direction * el.clientWidth * 0.9, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  const arrow = 'absolute top-[38%] z-10 hidden size-9 -translate-y-1/2 items-center justify-center rounded-full border border-line bg-white text-ink shadow-[0_2px_8px_rgba(0,35,77,0.12)] transition hover:border-blue hover:text-blue disabled:pointer-events-none disabled:opacity-0 sm:flex';

  return (
    <section className="bg-mist py-6 lg:py-8" aria-labelledby="home-deals">
      <div className="shell">
        <div className="mb-3 flex items-end justify-between gap-4">
          <h2 id="home-deals" className="text-[19px] font-extrabold leading-tight tracking-[-0.01em] sm:text-[22px]">
            Today’s Best Offers
          </h2>
          <Link to="/offers" className="shrink-0 text-[13.5px] font-bold text-blue hover:text-brand hover:underline">
            View All Deals
          </Link>
        </div>
        <div className="relative">
          <button type="button" onClick={() => scroll(-1)} disabled={edges.start} aria-label="Previous deals" className={`${arrow} -left-3`}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <ul ref={track} onScroll={measure} className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain scroll-smooth pb-1">
            {deals.map((product) => (
              <DealCard key={product.handle} product={product} />
            ))}
          </ul>
          <button type="button" onClick={() => scroll(1)} disabled={edges.end} aria-label="Next deals" className={`${arrow} -right-3`}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
