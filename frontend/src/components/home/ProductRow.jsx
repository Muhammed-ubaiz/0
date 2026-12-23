import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, ChevronLeft, ChevronRight, Heart, ShoppingCart } from 'lucide-react';
import { useCart, useWishlist } from '../../context/cart';
import fit from '../../data/image-fit.json';
import { discountPercent, formatAED, hostedName, imageUrl, specLine } from '../../lib/catalog';
import { isValidPrice, originalPrice } from '../../lib/productData';
import { hasVariants, retailPriceRange } from '../../lib/wholesale';

const srcSet = (url) => [240, 360, 480].map((width) => `${imageUrl(url, width)} ${width}w`).join(', ');

// Many product photos carry a wide white margin. On phones the photo is zoomed (and re-centred) by the
// amount measured for it in data/image-fit.json (scripts/image-fit.py), so the product fills most of the
// tile without being stretched or cropped. Photos not listed (already full, or not hosted) stay as they are.
// The white-background blend sits on the zoomed wrapper (a transform would cut the photo off from the tile).
const fitStyle = (url) => {
  const zoom = fit[hostedName(url)];
  return zoom ? { '--fit': `translate(${zoom[1]}%, ${zoom[2]}%) scale(${zoom[0]})` } : undefined;
};

/**
 * Compact homepage product card: photo on a soft tile, a red badge only for a real discount, name,
 * pack size, the retail price (with the regular price struck through when on sale), wishlist and a
 * round add-to-cart button. Products with options open their page to choose one. Retail only.
 */
export function MiniProductCard({ product, priority = false }) {
  const { addToCart } = useCart();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const [added, setAdded] = useState(false);
  const off = discountPercent(product);
  const was = off ? originalPrice(product) : null;
  const range = retailPriceRange(product);
  const options = hasVariants(product);
  const canBuy = product.in_stock !== false && isValidPrice(range.from);
  const saved = isInWishlist(product.handle);
  const link = `/product/${product.handle}`;
  const spec = specLine(product, 'retail');

  const add = () => {
    if (!addToCart(product, 1, 'retail')) return;
    setAdded(true);
    setTimeout(() => setAdded(false), 1400);
  };
  const round = 'grid size-8 shrink-0 place-items-center rounded-full transition-colors sm:size-9';

  return (
    <article className="group relative flex h-full flex-col rounded-[16px] bg-white p-2 ring-1 ring-line transition-shadow duration-200 hover:shadow-[0_12px_28px_-16px_rgb(0_35_77/0.35)] sm:p-2.5">
      <div className="relative aspect-square overflow-hidden rounded-[12px] bg-mist">
        {/* Same link as the name: clickable, but skipped by keyboard and screen readers so it isn't announced twice. */}
        <Link to={link} tabIndex={-1} aria-hidden="true" className="absolute inset-0 p-[4%] md:p-4">
          <div style={fitStyle(product.image)} className="size-full mix-blend-multiply max-md:[transform:var(--fit,none)]">
            <img
              src={imageUrl(product.image, 360)}
              srcSet={srcSet(product.image)}
              sizes="(min-width: 1024px) 15vw, (min-width: 640px) 28vw, 44vw"
              width="360"
              height="360"
              alt=""
              loading={priority ? 'eager' : 'lazy'}
              decoding="async"
              className="size-full object-contain transition-transform duration-300 group-hover:scale-[1.06]"
            />
          </div>
        </Link>
        {off > 0 && <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-red px-2 py-[3px] text-[10.5px] font-bold text-white">−{off}%</span>}
        {product.in_stock === false && <span className="pointer-events-none absolute bottom-2 left-2 rounded-full bg-white px-2 py-[3px] text-[10.5px] font-bold text-red ring-1 ring-red/20">Out of stock</span>}
        <button
          type="button"
          onClick={() => toggleWishlist(product)}
          aria-label={`${saved ? 'Remove from wishlist' : 'Add to wishlist'}: ${product.title}`}
          aria-pressed={saved}
          className="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-white/90 text-navy shadow-card transition-colors hover:text-red"
        >
          <Heart size={15} className={saved ? 'fill-red text-red' : ''} />
        </button>
      </div>

      <h3 className="mt-2.5 px-0.5 text-[12.5px] font-semibold leading-[1.35] sm:text-[13px]">
        <Link to={link} className="line-clamp-2 min-h-[2.7em] text-ink hover:text-blue">{product.title}</Link>
      </h3>
      <p className="mt-0.5 h-[17px] truncate px-0.5 text-[11.5px] text-ink/60">{spec}</p>

      <div className="mt-auto flex items-end justify-between gap-1.5 px-0.5 pt-2">
        <p className="min-w-0 leading-tight">
          <span className={`block whitespace-nowrap text-[13px] font-extrabold min-[360px]:text-[14px] sm:text-[15px] ${off ? 'text-red' : 'text-navy'}`}>
            {range.varies && <span className="text-[11px] font-semibold text-ink/60">From </span>}
            {formatAED(range.from)}
          </span>
          <span className="block h-4 whitespace-nowrap text-[11.5px] text-ink/50">{was && <s>{formatAED(was)}</s>}</span>
        </p>
        {options ? (
          <Link to={link} aria-label={`Choose options for ${product.title}`} className={`${round} bg-navy text-white hover:bg-blue`}>
            <ShoppingCart size={15} aria-hidden="true" />
          </Link>
        ) : (
          <button
            type="button"
            onClick={add}
            disabled={!canBuy}
            aria-label={canBuy ? `Add to cart: ${product.title}` : `Out of stock: ${product.title}`}
            className={`${round} ${added ? 'bg-success text-white' : 'bg-navy text-white hover:bg-blue'} disabled:cursor-not-allowed disabled:bg-line disabled:text-ink/40`}
          >
            {added ? <Check size={15} aria-hidden="true" /> : <ShoppingCart size={15} aria-hidden="true" />}
          </button>
        )}
      </div>
    </article>
  );
}

/**
 * A homepage product section on a white panel: heading, a link on the right and a sideways row of
 * compact cards (about six on computers, a 2 x 2 grid on phones) with arrows when it scrolls.
 */
// Phones show the first four as a 2 x 2 grid (the heading link leads to the rest); larger screens scroll a row.
const PHONE_COUNT = 4;

export default function ProductRow({ id, title, accent, link, products }) {
  const track = useRef(null);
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

  if (!products.length) return null;
  const move = (direction) => {
    const el = track.current;
    el?.scrollBy({ left: direction * el.clientWidth * 0.85, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const arrow = 'absolute top-[38%] z-10 hidden size-9 -translate-y-1/2 place-items-center rounded-full bg-white text-navy shadow-[0_4px_14px_rgb(0_35_77/0.18)] ring-1 ring-line transition hover:bg-navy hover:text-white disabled:pointer-events-none disabled:opacity-0 md:grid';

  return (
    <section className="py-3 sm:py-4" aria-labelledby={id}>
      <div className="shell">
        <div className="rounded-[20px] bg-white p-3 shadow-card ring-1 ring-line/60 min-[360px]:p-4 sm:p-5 lg:p-6">
          <div className="mb-3.5 flex items-center justify-between gap-3 sm:mb-4">
            <h2 id={id} className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[16px] font-extrabold tracking-[-0.02em] text-navy min-[360px]:text-[18px] sm:text-[21px]">
              {title}
              {accent}
            </h2>
            <Link to={link.to} className="group inline-flex shrink-0 items-center gap-1 text-[12px] font-bold text-brand hover:text-navy min-[360px]:text-[13px]">
              {link.label} <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          </div>
          <div className="relative">
            {scroll.can && (
              <button type="button" onClick={() => move(-1)} disabled={scroll.start} aria-label={`Previous: ${title}`} className={`${arrow} -left-3`}>
                <ChevronLeft size={18} />
              </button>
            )}
            <ul ref={track} onScroll={measure} className="no-scrollbar -my-1 grid grid-cols-2 gap-2 py-1 min-[360px]:gap-3 sm:flex sm:snap-x sm:snap-mandatory sm:gap-4 sm:overflow-x-auto sm:scroll-smooth">
              {products.map((product, index) => (
                <li key={product.handle} className={`min-w-0 sm:w-[calc((100%-2*16px)/3.2)] sm:shrink-0 sm:snap-start ${index >= PHONE_COUNT ? 'max-sm:hidden' : ''} md:w-[calc((100%-3*16px)/4.2)] lg:w-[calc((100%-5*16px)/6)]`}>
                  <MiniProductCard product={product} priority={index < 2 && id === 'home-top-picks'} />
                </li>
              ))}
            </ul>
            {scroll.can && (
              <button type="button" onClick={() => move(1)} disabled={scroll.end} aria-label={`Next: ${title}`} className={`${arrow} -right-3`}>
                <ChevronRight size={18} />
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
