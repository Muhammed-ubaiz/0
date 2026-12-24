import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import ProductCarousel from '../product/ProductCarousel';

/**
 * A homepage product section: title, tabs and a sideways-scrolling row of cards.
 * tabs: [{ key, label, items, linkTo }]. Each tab's "View all" follows its own link.
 */
export default function ProductShelf({ id, eyebrow, title, tabs, tinted = false, badge, highlightPrice = false, cardVariant = 'retail' }) {
  const usable = tabs.filter((tab) => tab.items.length);
  const [key, setKey] = useState(usable[0]?.key);
  const tab = usable.find((item) => item.key === key) ?? usable[0];
  if (!tab) return null;

  return (
    <section className={`py-3 sm:py-4 ${tinted ? 'mt-4 lg:mt-6' : ''}`} aria-labelledby={id}>
      <div className="shell">
        <div className="rounded-[20px] bg-white p-3 shadow-card ring-1 ring-line/60 min-[360px]:p-4 sm:p-5 lg:p-6">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 sm:mb-4">
          <div className="min-w-0">
            {eyebrow && <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-blue">{eyebrow}</p>}
            <h2 id={id} className="text-[16px] font-extrabold leading-tight tracking-[-0.02em] text-navy min-[360px]:text-[18px] sm:text-[21px]">{title}</h2>
          </div>
          <Link to={tab.linkTo} aria-label={`View all ${title}${usable.length > 1 ? `: ${tab.label}` : ''}`} className="group inline-flex shrink-0 items-center gap-1 text-[12px] font-bold text-brand hover:text-navy min-[360px]:text-[13px]">
            View all <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
          {usable.length > 1 && (
            <div className="no-scrollbar flex w-full gap-1 overflow-x-auto border-b border-line" role="tablist" aria-label={`${title}: choose a range`}>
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
          <ProductCarousel key={tab.key} products={tab.items} badge={tab.badge ?? badge} highlightPrice={tab.highlightPrice ?? highlightPrice} label={`${title}: ${tab.label}`} cardVariant={cardVariant} />
        </div>
        </div>
      </div>
    </section>
  );
}
