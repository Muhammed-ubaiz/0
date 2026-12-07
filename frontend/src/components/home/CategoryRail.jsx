import { Link } from 'react-router-dom';
import {
  ArrowRight, Box, Coffee, CookingPot, Disc, GlassWater, HandHeart, Layers, Leaf, Package, ShoppingBag, SprayCan, Trash2,
} from 'lucide-react';
import { categoriesBySize } from '../../lib/catalog';

// One icon per category; a new category falls back to the package icon.
const ICONS = {
  'plastic-products': Package,
  'aluminium-products': CookingPot,
  'cleaning-tools': SprayCan,
  'eco-friendly-products': Leaf,
  'clear-containers': GlassWater,
  'black-base-containers': Box,
  'paper-products': Coffee,
  'ideal-care-products': HandHeart,
  'kraft-products': ShoppingBag,
  'plastic-roll-bags': Trash2,
  'foam-products': Disc,
  'tissue-products': Layers,
};

/** "Shop by category": all categories at once. Desktop: two rows of icon cards. Phones: a 4-column icon grid. */
// featured: category handles chosen on the dashboard; otherwise categories marked Featured; otherwise all.
export default function CategoryRail({ title = 'Shop by Category', featured = [] }) {
  const chosen = featured.map((handle) => categoriesBySize.find((category) => category.handle === handle)).filter(Boolean);
  const marked = categoriesBySize.filter((category) => category.featured);
  const list = chosen.length ? chosen : marked.length ? marked : categoriesBySize;
  return (
    <section className="bg-white py-8 lg:py-10" aria-labelledby="home-categories">
      <div className="shell">
        <div className="mb-5 flex items-end justify-between gap-4">
          <h2 id="home-categories" className="text-[22px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[28px]">{title}</h2>
          <Link to="/categories" className="group inline-flex items-center gap-1 text-[13.5px] font-bold text-brand hover:text-navy">
            All categories <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </div>
        <ul className="grid grid-cols-4 gap-x-2 gap-y-4 sm:grid-cols-3 sm:gap-2.5 md:grid-cols-4 lg:grid-cols-6 lg:gap-3">
          {list.map((category) => {
            const Icon = ICONS[category.handle] ?? Package;
            return (
              <li key={category.handle}>
                <Link
                  to={`/category/${category.handle}`}
                  className="group flex h-full flex-col items-center gap-1.5 text-center sm:flex-row sm:gap-3 sm:rounded-md sm:border sm:border-line sm:bg-white sm:p-2.5 sm:text-left sm:transition-[border-color,box-shadow] sm:duration-200 sm:hover:border-brand sm:hover:shadow-lift"
                >
                  <span className="grid size-14 shrink-0 place-items-center rounded-md bg-sky text-brand sm:size-12 transition-colors duration-200 group-hover:bg-brand group-hover:text-white">
                    <Icon size={24} strokeWidth={1.6} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[11.5px] font-bold leading-tight text-navy group-hover:text-brand sm:text-[13.5px] sm:leading-snug">{category.name}</span>
                    <span className="hidden text-[12px] text-ink/60 sm:block">{category.retail_count} items</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
