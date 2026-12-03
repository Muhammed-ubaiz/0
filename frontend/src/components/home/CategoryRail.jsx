import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { categoriesBySize, imageUrl } from '../../lib/catalog';

/** "Shop by category": photo tiles, 8 per row on large screens, swipeable on phones. */
export default function CategoryRail() {
  const track = useRef(null);
  const page = (direction) => track.current?.scrollBy({ left: direction * track.current.clientWidth * 0.8, behavior: 'smooth' });

  return (
    <section className="bg-white py-8 lg:py-12" aria-labelledby="home-categories">
      <div className="shell">
        <div className="mb-5 flex items-end justify-between gap-4">
          <h2 id="home-categories" className="text-[22px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[28px]">Shop by Category</h2>
          <div className="flex items-center gap-2">
            <Link to="/categories" className="group mr-1 inline-flex items-center gap-1 text-[13.5px] font-bold text-brand hover:text-navy">
              All categories <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
            {[-1, 1].map((direction) => (
              <button
                key={direction}
                type="button"
                onClick={() => page(direction)}
                aria-label={direction < 0 ? 'Previous categories' : 'More categories'}
                className="hidden size-9 place-items-center rounded-full border border-line text-navy transition-colors hover:border-brand hover:text-brand md:grid"
              >
                {direction < 0 ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
              </button>
            ))}
          </div>
        </div>
        <ul ref={track} className="no-scrollbar -mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-1 [--gap:12px] [--n:3.3] sm:[--n:4.3] md:[--n:5.5] lg:gap-4 lg:[--gap:16px] lg:[--n:7] xl:[--n:8]">
          {categoriesBySize.map((category, index) => (
            <li key={category.handle} className="shrink-0 basis-[calc((100%-var(--gap)*(var(--n)-1))/var(--n))] snap-start">
              <Link to={`/category/${category.handle}`} className="group block text-center">
                <span className="block aspect-square overflow-hidden rounded-md border border-line bg-mist p-3 transition-[border-color,background-color] duration-200 group-hover:border-blue/40 group-hover:bg-sky sm:p-4">
                  <img
                    src={imageUrl(category.image, 240)}
                    alt=""
                    width="200"
                    height="200"
                    loading={index < 8 ? 'eager' : 'lazy'}
                    decoding="async"
                    className="size-full object-contain photo-clean transition-transform duration-300 group-hover:scale-[1.06]"
                  />
                </span>
                <span className="mt-2 block text-[12.5px] font-bold leading-snug text-navy group-hover:text-blue sm:text-[13.5px]">{category.name}</span>
                <span className="block text-[11.5px] text-ink/60">{category.retail_count} items</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
