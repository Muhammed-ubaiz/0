import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import ProductCarousel from '../product/ProductCarousel';

/**
 * A homepage product section: title, tabs and a sideways-scrolling row of cards.
 * tabs: [{ key, label, items, linkTo }]. Each tab's "View all" follows its own link.
 */
export default function ProductShelf({ id, eyebrow, title, tabs, tinted = false, badge, highlightPrice = false }) {
  const usable = tabs.filter((tab) => tab.items.length);
  const [key, setKey] = useState(usable[0]?.key);
  const tab = usable.find((item) => item.key === key) ?? usable[0];
  if (!tab) return null;

  return (
    <section className={`py-10 lg:py-14 ${tinted ? 'bg-mist' : 'bg-white'}`} aria-labelledby={id}>
      <div className="shell">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-line lg:mb-6">
          <div className="pb-3">
            {eyebrow && <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-blue">{eyebrow}</p>}
            <h2 id={id} className="mt-1 text-[22px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[28px]">{title}</h2>
          </div>
          <Link to={tab.linkTo} aria-label={`View all ${title}${usable.length > 1 ? `: ${tab.label}` : ''}`} className="group mb-3 inline-flex shrink-0 items-center gap-1.5 rounded-md border border-brand/25 px-3.5 py-2 text-[13.5px] font-bold text-brand transition-colors hover:bg-brand hover:text-white">
            View all <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
          {usable.length > 1 && (
            <div className="no-scrollbar -mb-px flex w-full gap-1 overflow-x-auto" role="tablist" aria-label={`${title}: choose a range`}>
              {usable.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={item.key === tab.key}
                  aria-controls={`${id}-panel`}
                  onClick={() => setKey(item.key)}
                  className={`h-10 shrink-0 border-b-2 px-3.5 text-[14px] font-semibold transition-colors ${
                    item.key === tab.key ? 'border-brand text-brand' : 'border-transparent text-ink/65 hover:text-navy'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
        <div id={`${id}-panel`} role={usable.length > 1 ? 'tabpanel' : undefined}>
          <ProductCarousel key={tab.key} products={tab.items} badge={tab.badge ?? badge} highlightPrice={tab.highlightPrice ?? highlightPrice} label={`${title}: ${tab.label}`} />
        </div>
      </div>
    </section>
  );
}
