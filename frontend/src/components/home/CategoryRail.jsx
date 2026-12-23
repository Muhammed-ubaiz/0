import { Link } from 'react-router-dom';
import {
  Box, Coffee, CookingPot, Disc, GlassWater, HandHeart, Layers, LayoutGrid, Leaf, Package, ShoppingBag, SprayCan, Trash2,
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

// Soft circle colours, taking turns, each with a matching icon colour.
const TONES = [
  'bg-[#e3eefc] text-[#1f5fae]',
  'bg-[#fdeee2] text-[#b4581c]',
  'bg-[#e2f4ea] text-[#1f7a4a]',
  'bg-[#eee9fc] text-[#5b44b0]',
  'bg-[#fdf3d8] text-[#9a6b00]',
  'bg-[#fde6ea] text-[#b23348]',
];

const MAX = 9; // plus "View All"

/**
 * "Shop by category" as a row of round icons with short labels, ending in View All. Two rows of five on
 * phones, one row that scrolls sideways on tablets, and one line on computers. featured: category handles chosen on the dashboard;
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
        <ul className="no-scrollbar grid grid-cols-5 gap-x-0.5 gap-y-4 min-[360px]:gap-x-1 pb-2 sm:-mx-1 sm:flex sm:snap-x sm:gap-3 sm:overflow-x-auto sm:px-1 xl:justify-between xl:gap-2 xl:overflow-visible">
          {list.map((category, index) => {
            const Icon = ICONS[category.handle] ?? Package;
            return (
              <li key={category.handle} className="min-w-0 sm:w-[92px] sm:shrink-0 sm:snap-start lg:w-[104px]">
                <Link to={`/category/${category.handle}`} className="group flex flex-col items-center">
                  <span className={`${circle} ${TONES[index % TONES.length]}`}>
                    <Icon size={26} strokeWidth={1.6} className="size-[22px] sm:size-[26px]" aria-hidden="true" />
                  </span>
                  <span className={label}>{category.name}</span>
                </Link>
              </li>
            );
          })}
          <li className="min-w-0 sm:w-[92px] sm:shrink-0 sm:snap-start lg:w-[104px]">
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
