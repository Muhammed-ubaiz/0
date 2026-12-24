import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import ProductCard from './ProductCard';

/**
 * A row of product cards that scrolls sideways: 2 per view on phones, 3 on tablets,
 * 4 on laptops and 5 on large screens. Touch swipes on phones, arrow buttons on desktop.
 */
// Phones show the first few products as a plain 2-column grid; "View all" leads to the rest.
const PHONE_COUNT = 4;

export default function ProductCarousel({ products, badge, highlightPrice = false, label = 'Products', cardVariant = 'retail' }) {
  const track = useRef(null);
  const [edges, setEdges] = useState({ start: true, end: false });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    measure();
    const el = track.current;
    const observer = new ResizeObserver(measure);
    if (el) observer.observe(el);
    return () => observer.disconnect();
  }, [measure, products]);

  const page = (direction) => {
    const el = track.current;
    el?.scrollBy({ left: direction * el.clientWidth, behavior: 'smooth' });
  };

  const arrow = 'absolute top-[38%] z-10 hidden size-9 -translate-y-1/2 place-items-center rounded-full bg-white text-navy shadow-[0_4px_14px_rgb(0_35_77/0.18)] ring-1 ring-line transition hover:bg-navy hover:text-white disabled:pointer-events-none disabled:opacity-0 md:grid';

  return (
    <div className="relative" role="region" aria-roledescription="carousel" aria-label={label}>
      <ul
        ref={track}
        onScroll={measure}
        className="no-scrollbar grid grid-cols-2 gap-2 pb-2 pt-1 min-[360px]:gap-3 sm:-mx-1 sm:flex sm:snap-x sm:snap-mandatory sm:gap-4 sm:overflow-x-auto sm:px-1 sm:[--gap:16px] sm:[--n:2] md:[--n:3] lg:[--n:4] xl:[--n:5]"
      >
        {products.map((product, index) => (
          <li key={product.handle} className={`min-w-0 sm:shrink-0 sm:grow-0 sm:basis-[calc((100%-var(--gap)*(var(--n)-1))/var(--n))] sm:snap-start ${index >= PHONE_COUNT ? 'max-sm:hidden' : ''}`}>
            <ProductCard product={product} badge={badge} highlightPrice={highlightPrice} priority={index < 2} variant={cardVariant} />
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => page(-1)} disabled={edges.start} aria-label="Previous products" className={`${arrow} -left-3`}>
        <ChevronLeft size={20} />
      </button>
      <button type="button" onClick={() => page(1)} disabled={edges.end} aria-label="Next products" className={`${arrow} -right-3`}>
        <ChevronRight size={20} />
      </button>
    </div>
  );
}
