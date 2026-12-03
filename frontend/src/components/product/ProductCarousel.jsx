import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import ProductCard from './ProductCard';

/**
 * A row of product cards that scrolls sideways: 2 per view on phones, 3 on tablets,
 * 4 on laptops and 5 on large screens. Touch swipes on phones, arrow buttons on desktop.
 */
export default function ProductCarousel({ products, badge, highlightPrice = false, label = 'Products' }) {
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

  const arrow = 'absolute top-[38%] z-10 hidden size-10 -translate-y-1/2 place-items-center rounded-full border border-line bg-white text-navy shadow-lift transition-[opacity,color] hover:text-blue disabled:pointer-events-none disabled:opacity-0 lg:grid';

  return (
    <div className="relative" role="region" aria-roledescription="carousel" aria-label={label}>
      <ul
        ref={track}
        onScroll={measure}
        className="no-scrollbar -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 pt-1 [--gap:12px] [--n:2] sm:gap-4 sm:[--gap:16px] md:[--n:3] lg:[--n:4] xl:[--n:5]"
      >
        {products.map((product, index) => (
          <li key={product.handle} className="shrink-0 grow-0 basis-[calc((100%-var(--gap)*(var(--n)-1))/var(--n))] snap-start">
            <ProductCard product={product} badge={badge} highlightPrice={highlightPrice} priority={index < 2} />
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => page(-1)} disabled={edges.start} aria-label="Previous products" className={`${arrow} -left-4`}>
        <ChevronLeft size={20} />
      </button>
      <button type="button" onClick={() => page(1)} disabled={edges.end} aria-label="Next products" className={`${arrow} -right-4`}>
        <ChevronRight size={20} />
      </button>
    </div>
  );
}
