import { useMemo, useState } from 'react';
import { categoryName } from '../../lib/catalog';
import ProductGrid from '../product/ProductGrid';
import SectionHeading from '../ui/SectionHeading';

/**
 * A homepage product section: heading, optional category tabs and a 4-column grid.
 * Tabs are built from the products' own categories, so every tab has items.
 */
// compact: less space above and below, for a short single-row section.
export default function ProductShelf({ id, eyebrow, title, intro, products, linkTo, linkLabel, tabs = false, badge, highlightPrice = false, accent = false, tinted = false, limit = 8, compact = false }) {
  const [tab, setTab] = useState('all');

  const groups = useMemo(() => {
    if (!tabs) return [];
    const counts = new Map();
    products.forEach((product) => counts.set(product.category, (counts.get(product.category) ?? 0) + 1));
    return [...counts.entries()].filter(([, count]) => count >= 2).map(([handle]) => handle).slice(0, 4);
  }, [products, tabs]);

  const shown = (tab === 'all' ? products : products.filter((product) => product.category === tab)).slice(0, limit);

  return (
    <section className={`${compact ? 'py-10 lg:py-12' : 'py-14 lg:py-20'} ${tinted ? 'bg-mist' : 'bg-white'}`} aria-labelledby={id}>
      <div className="shell">
        <SectionHeading eyebrow={eyebrow} title={<span id={id}>{title}</span>} intro={intro} linkTo={linkTo} linkLabel={linkLabel} accent={accent} />

        {groups.length > 1 && (
          <div className="no-scrollbar -mt-2 mb-6 flex gap-2 overflow-x-auto" role="tablist" aria-label={`Filter ${title}`}>
            {[['all', 'All'], ...groups.map((handle) => [handle, categoryName(handle)])].map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={`h-9 shrink-0 rounded-md border px-4 text-[13.5px] font-semibold transition-colors ${
                  tab === value ? 'border-navy bg-navy text-white' : 'border-navy/15 bg-white text-navy hover:border-navy/40'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <ProductGrid
          key={tab}
          products={shown}
          badge={badge}
          highlightPrice={highlightPrice}
          columns={compact ? 'lg:grid-cols-4' : undefined}
          mobileLimit={compact ? 2 : 4}
          tabletLimit={compact ? 3 : undefined}
        />
      </div>
    </section>
  );
}
