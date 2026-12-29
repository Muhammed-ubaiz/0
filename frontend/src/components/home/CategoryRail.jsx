import { Link } from 'react-router-dom';
import { LayoutGrid, Package } from 'lucide-react';
import { ICONS, TONES } from '../../data/categoryIcons';
import { categoriesBySize } from '../../lib/catalog';

const MAX = 9; // plus "View All"

/**
 * "Shop by category" as a row of round icons with short labels, ending in View All. Two rows of five on
 * phones and tablets (nothing cut off at the edge), and one line of ten on computers. featured: category handles chosen on the dashboard;
 * otherwise categories marked Featured; otherwise all, in display order.
 */
export default function CategoryRail({ title = 'Shop by Category', featured = [] }) {
  const chosen = featured.map((handle) => categoriesBySize.find((category) => category.handle === handle)).filter(Boolean);
  const marked = categoriesBySize.filter((category) => category.featured);
  const list = (chosen.length ? chosen : marked.length ? marked : categoriesBySize).slice(0, MAX);
  const circle = 'grid size-[52px] place-items-center rounded-full ring-1 ring-black/[0.04] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:shadow-[0_8px_18px_-10px_rgb(0_35_77/0.4)] sm:size-[68px] lg:size-[74px]';
  const label = 'mt-1.5 block text-center text-[10px] font-semibold leading-tight text-navy group-hover:text-brand min-[360px]:text-[10.5px] sm:mt-2 sm:text-[12.5px]';
  return (
    <section className="pb-2 pt-6 lg:pt-7" aria-labelledby="home-categories">
      <h2 id="home-categories" className="sr-only">{title}</h2>
      <div className="shell">
        <ul className="grid grid-cols-5 gap-x-0.5 gap-y-4 pb-2 min-[360px]:gap-x-1 sm:gap-x-3 sm:gap-y-5 md:gap-x-6 lg:grid-cols-10 lg:gap-x-2">
          {list.map((category, index) => {
            const Icon = ICONS[category.handle] ?? Package;
            return (
              <li key={category.handle} className="min-w-0">
                <Link to={`/category/${category.handle}`} className="group flex flex-col items-center">
                  <span className={`${circle} ${TONES[index % TONES.length]}`}>
                    <Icon size={26} strokeWidth={1.6} className="size-[22px] sm:size-[26px]" aria-hidden="true" />
                  </span>
                  <span className={label}>{category.name}</span>
                </Link>
              </li>
            );
          })}
          <li className="min-w-0">
            <Link to="/categories" className="group flex flex-col items-center">
              <span className={`${circle} bg-white text-navy ring-line`}>
                <LayoutGrid size={24} strokeWidth={1.6} className="size-[21px] sm:size-[24px]" aria-hidden="true" />
              </span>
              <span className={label}>View All</span>
            </Link>
          </li>
        </ul>
      </div>
    </section>
  );
}
