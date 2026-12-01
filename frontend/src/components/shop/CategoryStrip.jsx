import { Link } from 'react-router-dom';
import {
  Box, Coffee, CookingPot, Disc, GlassWater, Layers, Leaf, Package, ShoppingBag, Sparkles, SprayCan, Trash2,
} from 'lucide-react';
import { categoriesBySize } from '../../lib/catalog';

const ICONS = {
  'aluminium-products': CookingPot,
  'black-base-containers': Box,
  'cleaning-tools': SprayCan,
  'clear-containers': GlassWater,
  'eco-friendly-products': Leaf,
  'foam-products': Disc,
  'ideal-care-products': Sparkles,
  'kraft-products': ShoppingBag,
  'paper-products': Coffee,
  'plastic-products': Package,
  'plastic-roll-bags': Trash2,
  'tissue-products': Layers,
};

function CategoryMarquee() {
  // The list is doubled so the strip can loop without a visible seam.
  const loop = [...categoriesBySize, ...categoriesBySize];

  return (
    <div className="marquee-pause relative overflow-hidden py-2 [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]">
      <ul className="animate-marquee flex w-max gap-3">
        {loop.map((category, index) => {
          const Icon = ICONS[category.handle] ?? Package;
          return (
            <li key={`${category.handle}-${index}`} aria-hidden={index >= categoriesBySize.length || undefined}>
              <Link
                to={`/category/${category.handle}`}
                tabIndex={index >= categoriesBySize.length ? -1 : undefined}
                className="group flex items-center gap-3 rounded-2xl border border-navy/10 bg-white py-3 pl-3 pr-5 shadow-card transition-all duration-300 hover:-translate-y-0.5 hover:border-blue/30 hover:shadow-lift"
              >
                <span className="grid size-11 place-items-center rounded-xl bg-navy text-white transition-colors duration-300 group-hover:bg-blue">
                  <Icon size={20} aria-hidden="true" />
                </span>
                <span>
                  <span className="block whitespace-nowrap text-[14.5px] font-bold text-navy">{category.name}</span>
                  <span className="block text-[12.5px] text-ink/70">{category.products_count} products</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The moving category band, shown as its own section below the hero. */
export default function CategoryStrip() {
  return (
    <section className="border-y border-navy/10 bg-white py-6 lg:py-8" aria-label="Product categories">
      <CategoryMarquee />
    </section>
  );
}
