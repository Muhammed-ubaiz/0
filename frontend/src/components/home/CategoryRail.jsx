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

/** "Shop by category": all categories on two rows, as compact icon cards. Phones swipe the two rows sideways. */
export default function CategoryRail() {
  return (
    <section className="bg-white py-8 lg:py-10" aria-labelledby="home-categories">
      <div className="shell">
        <div className="mb-5 flex items-end justify-between gap-4">
          <h2 id="home-categories" className="text-[22px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[28px]">Shop by Category</h2>
          <Link to="/categories" className="group inline-flex items-center gap-1 text-[13.5px] font-bold text-brand hover:text-navy">
            All categories <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </div>
        <ul className="no-scrollbar -mx-4 grid auto-cols-[minmax(200px,62%)] grid-flow-col grid-rows-2 gap-2.5 overflow-x-auto px-4 pb-1 sm:mx-0 sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-3 sm:grid-rows-none sm:overflow-visible sm:px-0 md:grid-cols-4 lg:grid-cols-6 lg:gap-3">
          {categoriesBySize.map((category) => {
            const Icon = ICONS[category.handle] ?? Package;
            return (
              <li key={category.handle}>
                <Link
                  to={`/category/${category.handle}`}
                  className="group flex h-full items-center gap-3 rounded-md border border-line bg-white p-2.5 transition-[border-color,box-shadow] duration-200 hover:border-brand hover:shadow-lift"
                >
                  <span className="grid size-12 shrink-0 place-items-center rounded-md bg-sky text-brand transition-colors duration-200 group-hover:bg-brand group-hover:text-white">
                    <Icon size={24} strokeWidth={1.6} aria-hidden="true" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13.5px] font-bold leading-snug text-navy group-hover:text-brand">{category.name}</span>
                    <span className="block text-[12px] text-ink/60">{category.retail_count} items</span>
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
