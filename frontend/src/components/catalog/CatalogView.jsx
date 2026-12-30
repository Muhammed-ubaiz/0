import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ChevronLeft, ChevronRight, LayoutGrid, List, PackageSearch, Search, SlidersHorizontal, X } from 'lucide-react';
import { CAPACITIES, MATERIALS, capacityOf, categories, categoryName, formatAED, getCategory, materialsOf, newArrivals, products as allProducts, retailProducts, searchProducts, subcategoriesOf } from '../../lib/catalog';
import { useDialog } from '../../lib/useDialog';
import ProductCard from '../product/ProductCard';
import Button from '../ui/Button';
import EmptyState from '../ui/EmptyState';
import { startingPrice } from '../../lib/wholesale';
import { useAuth } from '../../context/auth';

// 30 fills every row at 2, 3 and 5 columns (phones, tablets, computers).
const PAGE_SIZE = 30;
const VIEW_KEY = 'idealpack_view';

const SORTS = [
  ['featured', 'Featured'],
  ['newest', 'Newest first'],
  ['price-asc', 'Price: low to high'],
  ['price-desc', 'Price: high to low'],
  ['title-asc', 'Name: A to Z'],
];

// "Most popular" needs products marked as best sellers or featured in the admin; without any it
// would only repeat the default order, so it isn't offered.
const popularity = (product) => Number(Boolean(product.flags?.bestSeller)) * 2 + Number(Boolean(product.flags?.featured));
if (allProducts.some(popularity)) SORTS.splice(1, 0, ['popular', 'Most popular']);

const newestRank = new Map(newArrivals(allProducts.length, allProducts).map((product, index) => [product.handle, index]));

const SORTERS = {
  popular: (a, b) => popularity(b) - popularity(a),
  newest: (a, b) => newestRank.get(a.handle) - newestRank.get(b.handle),
  'price-asc': (a, b) => startingPrice(a) - startingPrice(b),
  'price-desc': (a, b) => startingPrice(b) - startingPrice(a),
  'title-asc': (a, b) => a.title.localeCompare(b.title),
};

// Most products are cheap, so the slider uses a squared scale: fine steps at the low end.
const PRICE_CEILING = Math.ceil(Math.max(...allProducts.map((product) => startingPrice(product) ?? 0)) / 10) * 10;
const STEPS = 1000;
const toPosition = (price) => Math.round(Math.sqrt(Math.min(price, PRICE_CEILING) / PRICE_CEILING) * STEPS);
const toPrice = (position) => Math.round(PRICE_CEILING * (position / STEPS) ** 2);

const PRICE_RANGES = [
  ['Under 10', '', '10'],
  ['10 – 50', '10', '50'],
  ['50 – 100', '50', '100'],
  ['100+', '100', ''],
];

const listParam = (params, key) => (params.get(key) ?? '').split(',').filter(Boolean);

/** Price bounds from the URL: negatives count as 0 and a reversed range is swapped. */
function priceRange(params) {
  const read = (key) => {
    const value = parseFloat(params.get(key));
    return Number.isNaN(value) ? NaN : Math.max(0, value);
  };
  const low = read('min');
  const high = read('max');
  return low > high ? [high, low] : [low, high];
}

function PriceSlider({ min, max, update }) {
  const low = min === '' ? 0 : toPosition(Number(min));
  const high = max === '' ? STEPS : toPosition(Number(max));
  const lowPrice = min === '' ? 0 : Number(min);
  const highPrice = max === '' ? PRICE_CEILING : Number(max);

  const setLow = (position) => {
    const next = Math.min(position, high - 20);
    update({ min: next <= 0 ? '' : String(toPrice(next)) });
  };
  const setHigh = (position) => {
    const next = Math.max(position, low + 20);
    update({ max: next >= STEPS ? '' : String(toPrice(next)) });
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between text-[13px] font-semibold text-navy">
        <span>{formatAED(lowPrice)}</span>
        <span className="text-ink/40">–</span>
        <span>{max === '' ? `${formatAED(PRICE_CEILING)}+` : formatAED(highPrice)}</span>
      </div>
      <div className="price-range relative h-6">
        <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-line" aria-hidden="true" />
        <span className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-blue" style={{ left: `${(low / STEPS) * 100}%`, right: `${100 - (high / STEPS) * 100}%` }} aria-hidden="true" />
        <input type="range" min="0" max={STEPS} value={low} onChange={(event) => setLow(Number(event.target.value))} aria-label="Minimum price" aria-valuetext={formatAED(lowPrice)} />
        <input type="range" min="0" max={STEPS} value={high} onChange={(event) => setHigh(Number(event.target.value))} aria-label="Maximum price" aria-valuetext={formatAED(highPrice)} />
      </div>
    </div>
  );
}

function FilterSection({ title, children, defaultOpen = true }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-line first:border-t-0">
      <h3 className="font-sans text-[14px] font-bold tracking-normal text-navy">
        <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="flex w-full items-center justify-between px-4 py-3.5 text-left">
          {title}
          <ChevronDown size={16} className={`text-ink/65 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </h3>
      {open && <div className="px-4 pb-4">{children}</div>}
    </div>
  );
}

function CheckRow({ checked, onChange, label, count }) {
  return (
    <label className={`flex cursor-pointer items-center gap-2.5 rounded-sm py-1.5 text-[13.5px] ${count === 0 && !checked ? 'opacity-45' : ''}`}>
      <input type="checkbox" checked={checked} onChange={onChange} disabled={count === 0 && !checked} className="size-4 shrink-0 rounded-sm accent-[var(--color-brand)]" />
      <span className={`min-w-0 flex-1 truncate ${checked ? 'font-semibold text-navy' : 'text-ink/80'}`}>{label}</span>
      <span className="shrink-0 font-mono text-[11.5px] text-ink/65">{count}</span>
    </label>
  );
}

function Filters({ params, update, lockedCategory, counts, onNavigateCategory }) {
  const activeCategory = lockedCategory ?? params.get('category');
  const min = params.get('min') ?? '';
  const max = params.get('max') ?? '';
  const materials = listParam(params, 'material');
  const sizes = listParam(params, 'size');
  const stock = params.get('stock');
  const toggleIn = (key, list, id) => update({ [key]: (list.includes(id) ? list.filter((item) => item !== id) : [...list, id]).join(',') });
  const priceInput = 'h-10 w-full rounded-md border border-line bg-white pl-11 pr-2 text-[13.5px] text-ink placeholder:text-ink/40 hover:border-navy/30 focus:border-blue';

  return (
    <>
      <FilterSection title="Category">
        <div className="space-y-0.5">
          {categories.filter((category) => !category.parent).map((category) => {
            const active = activeCategory === category.handle || getCategory(activeCategory)?.parent === category.handle;
            const count = counts.category.get(category.handle) ?? 0;
            if (!count && !active) return null;
            const choose = (handle) => (lockedCategory ? onNavigateCategory(handle) : update({ category: handle ?? '' }));
            const subs = active ? subcategoriesOf(category.handle) : [];
            return (
              <div key={category.handle}>
                <CheckRow checked={active} label={category.name} count={count} onChange={() => choose(active ? null : category.handle)} />
                {subs.length > 0 && (
                  <div role="group" aria-label={`${category.name}: subcategories`} className="ml-2 border-l border-line pl-4">
                    {subs.map((sub) => {
                      const chosen = activeCategory === sub.handle;
                      return <CheckRow key={sub.handle} checked={chosen} label={sub.name} count={counts.category.get(sub.handle) ?? 0} onChange={() => choose(chosen ? category.handle : sub.handle)} />;
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </FilterSection>

      <FilterSection title="Price (AED)">
        <PriceSlider min={min} max={max} update={update} />
        <div className="mt-4 flex flex-wrap gap-1.5">
          {PRICE_RANGES.map(([label, from, to]) => {
            const active = min === from && max === to;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={active}
                onClick={() => update(active ? { min: '', max: '' } : { min: from, max: to })}
                className={`h-8 rounded-md border px-2.5 text-[12.5px] font-medium transition-colors ${active ? 'border-brand bg-brand text-white' : 'border-line text-navy hover:border-navy/40 hover:bg-mist'}`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {[['min', 'Min', min], ['max', 'Max', max]].map(([key, label, value]) => (
            <label key={key} className="relative block">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-ink/65">AED</span>
              <input type="number" min="0" inputMode="decimal" placeholder={label} aria-label={`${label} price in AED`} className={priceInput} value={value} onChange={(event) => update({ [key]: event.target.value.replace(/^-+/, '') })} />
            </label>
          ))}
        </div>
      </FilterSection>

      <FilterSection title="Material">
        {MATERIALS.map((material) => (
          <CheckRow key={material.id} checked={materials.includes(material.id)} label={material.label} count={counts.material.get(material.id) ?? 0} onChange={() => toggleIn('material', materials, material.id)} />
        ))}
      </FilterSection>

      <FilterSection title="Size and capacity">
        {CAPACITIES.map((bucket) => (
          <CheckRow key={bucket.id} checked={sizes.includes(bucket.id)} label={bucket.label} count={counts.size.get(bucket.id) ?? 0} onChange={() => toggleIn('size', sizes, bucket.id)} />
        ))}
        <p className="mt-1.5 text-[11.5px] leading-snug text-ink/65">Read from product names. Products without a stated capacity are not listed here.</p>
      </FilterSection>

      <FilterSection title="Availability">
        <CheckRow checked={stock === 'in'} label="In stock" count={counts.inStock} onChange={() => update({ stock: stock === 'in' ? '' : 'in' })} />
        <CheckRow checked={stock === 'out'} label="Out of stock" count={counts.outOfStock} onChange={() => update({ stock: stock === 'out' ? '' : 'out' })} />
      </FilterSection>
    </>
  );
}

function CatalogSearch({ initial, onSearch, placeholder }) {
  const [value, setValue] = useState(initial);
  const submit = (text) => {
    setValue(text);
    onSearch(text.trim());
  };

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        submit(value);
      }}
      className="order-1 flex h-10 w-full min-w-0 items-center rounded-md border border-line bg-white pl-3 transition-colors focus-within:border-blue focus-within:ring-2 focus-within:ring-blue/25 sm:order-none sm:w-auto sm:max-w-xs sm:flex-1"
    >
      <Search size={16} className="shrink-0 text-ink/65" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={placeholder}
        aria-label="Search within these products"
        className="h-full min-w-0 flex-1 bg-transparent px-2.5 text-[14px] text-ink outline-none placeholder:text-ink/65 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button type="button" onClick={() => submit('')} aria-label="Clear search" className="mr-1 grid size-8 shrink-0 place-items-center rounded-md text-ink/65 hover:bg-mist hover:text-navy">
          <X size={15} />
        </button>
      )}
    </form>
  );
}

function Pagination({ page, total, onChange }) {
  if (total <= 1) return null;
  const pages = Array.from({ length: total }, (_, index) => index + 1).filter((value) => value === 1 || value === total || Math.abs(value - page) <= 1);
  const cell = 'grid size-10 place-items-center rounded-md font-mono text-[13px] transition-colors';

  return (
    <nav aria-label="Pagination" className="mt-10 flex items-center justify-center gap-1">
      <button type="button" className={`${cell} border border-line text-navy hover:bg-mist disabled:opacity-35`} disabled={page === 1} onClick={() => onChange(page - 1)} aria-label="Previous page">
        <ChevronLeft size={18} />
      </button>
      {pages.map((value, index) => (
        <span key={value} className="flex items-center gap-1">
          {index > 0 && value - pages[index - 1] > 1 && <span className="px-1 text-ink/65">…</span>}
          <button type="button" aria-current={value === page ? 'page' : undefined} onClick={() => onChange(value)} className={`${cell} ${value === page ? 'bg-brand text-white' : 'border border-line text-navy hover:bg-mist'}`}>
            {value}
          </button>
        </span>
      ))}
      <button type="button" className={`${cell} border border-line text-navy hover:bg-mist disabled:opacity-35`} disabled={page === total} onClick={() => onChange(page + 1)} aria-label="Next page">
        <ChevronRight size={18} />
      </button>
    </nav>
  );
}

function readView() {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

/**
 * Product listing with filters, sorting, grid/list view and pagination. Filters live
 * in the URL, so results can be shared and survive a refresh.
 * - lockedCategory: a category page; choosing another category goes to its page.
 * - base / keepOrder: the products to list (retail by default) and whether their order is meaningful.
 * - cardVariant: 'wholesale' shows pack, MOQ and quantity on each card.
 */
export default function CatalogView({ lockedCategory, base = retailProducts, keepOrder = false, onNavigateCategory, cardVariant = 'retail', searchPlaceholder = 'Search in results' }) {
  const [params, setParams] = useSearchParams();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [view, setView] = useState(readView);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);
  const topRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      // Not saved in private mode; the choice still applies on this page.
    }
  }, [view]);

  // A new search from the header while already on this page jumps back to the top of the results.
  const lastQuery = useRef(params.get('q') ?? '');
  useEffect(() => {
    const current = params.get('q') ?? '';
    if (current === lastQuery.current) return;
    lastQuery.current = current;
    if (topRef.current && topRef.current.getBoundingClientRect().top < 0) topRef.current.scrollIntoView({ block: 'start' });
  }, [params]);

  const update = (changes, keepPage = false) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    if (!keepPage) next.delete('page');
    setParams(next, { replace: true });
  };

  const q = params.get('q') ?? '';
  // An unknown category in the URL shows everything rather than an unexplained empty list.
  const requested = lockedCategory ?? params.get('category');
  const category = requested && getCategory(requested) ? requested : null;
  const [min, max] = priceRange(params);
  const sort = params.get('sort') ?? 'featured';
  const materialKey = params.get('material') ?? '';
  const sizeKey = params.get('size') ?? '';
  const materials = useMemo(() => materialKey.split(',').filter(Boolean), [materialKey]);
  const sizes = useMemo(() => sizeKey.split(',').filter(Boolean), [sizeKey]);
  const stock = ['in', 'out'].includes(params.get('stock')) ? params.get('stock') : null;
  // Price filters and sorting run again when an approved wholesale account's prices arrive.
  const { pricesVersion } = useAuth();

  const scope = useMemo(() => {
    const list = base;
    if (!q) return list;
    const matches = new Set(searchProducts(q).map((product) => product.handle));
    return list.filter((product) => matches.has(product.handle));
  }, [base, q]);

  // Each filter's counts are taken with every other filter applied, so a count says what you'd get.
  const { results, counts } = useMemo(() => {
    const tests = {
      category: (product) => !category || product.category === category || product.subcategory === category,
      price: (product) => (Number.isNaN(min) || startingPrice(product) >= min) && (Number.isNaN(max) || startingPrice(product) <= max),
      material: (product) => !materials.length || materialsOf(product).some((id) => materials.includes(id)),
      size: (product) => !sizes.length || sizes.includes(capacityOf(product)),
      stock: (product) => !stock || (product.in_stock !== false) === (stock === 'in'),
    };
    const except = (skip) => scope.filter((product) => Object.entries(tests).every(([key, test]) => key === skip || test(product)));
    const tally = (list, keysOf) => {
      const map = new Map();
      list.forEach((product) => keysOf(product).forEach((key) => key && map.set(key, (map.get(key) ?? 0) + 1)));
      return map;
    };
    const filtered = except(null);
    return {
      results: SORTERS[sort] ? [...filtered].sort(SORTERS[sort]) : filtered,
      counts: {
        category: tally(lockedCategory ? scope : except('category'), (product) => [product.category, product.subcategory]),
        material: tally(except('material'), materialsOf),
        size: tally(except('size'), (product) => [capacityOf(product)]),
        inStock: except('stock').filter((product) => product.in_stock !== false).length,
        outOfStock: except('stock').filter((product) => product.in_stock === false).length,
      },
    };
  }, [scope, category, min, max, sort, materials, sizes, stock, lockedCategory, pricesVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  const totalPages = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const page = Math.min(totalPages, parseInt(params.get('page'), 10) || 1);
  const visible = results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const goToPage = (next) => {
    update({ page: next > 1 ? String(next) : '' }, true);
    topRef.current?.scrollIntoView({ block: 'start' });
  };

  // Active filter chips, each removable on its own.
  const chips = [
    q && { key: 'q', label: `“${q}”`, clear: { q: '' } },
    !lockedCategory && category && { key: 'category', label: categoryName(category), clear: { category: '' } },
    (params.get('min') || params.get('max')) && {
      key: 'price',
      label: `${params.get('min') ? formatAED(params.get('min')) : 'AED 0'} – ${params.get('max') ? formatAED(params.get('max')) : 'any'}`,
      clear: { min: '', max: '' },
    },
    ...materials.map((id) => ({ key: `m-${id}`, label: MATERIALS.find((item) => item.id === id)?.label ?? id, clear: { material: materials.filter((item) => item !== id).join(',') } })),
    ...sizes.map((id) => ({ key: `s-${id}`, label: CAPACITIES.find((item) => item.id === id)?.label ?? id, clear: { size: sizes.filter((item) => item !== id).join(',') } })),
    stock && { key: 'stock', label: stock === 'in' ? 'In stock' : 'Out of stock', clear: { stock: '' } },
  ].filter(Boolean);

  const clearAll = () => update({ q: '', category: '', min: '', max: '', material: '', size: '', stock: '' });
  const sorts = keepOrder ? SORTS.map(([value, label]) => (value === 'featured' ? [value, 'Recommended'] : [value, label])) : SORTS;

  const filterProps = { params, update, lockedCategory, counts, onNavigateCategory };

  return (
    <div ref={topRef} className="grid scroll-mt-32 gap-6 lg:grid-cols-[250px_1fr] lg:gap-6 2xl:grid-cols-[270px_1fr] 2xl:gap-8">
      <aside className="hidden lg:block" aria-label="Filters">
        <div className="no-scrollbar sticky top-36 max-h-[calc(100vh-10rem)] overflow-y-auto rounded-md border border-line bg-white">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="flex items-center gap-2 font-sans text-[15px] font-bold tracking-normal text-navy">
              <SlidersHorizontal size={16} aria-hidden="true" /> Filters
            </h2>
            {chips.length > 0 && (
              <button type="button" onClick={clearAll} className="text-[12.5px] font-semibold text-blue hover:text-navy">Clear all</button>
            )}
          </div>
          <Filters {...filterProps} />
        </div>
      </aside>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5 rounded-md border border-line bg-white p-2.5 sm:gap-3">
          <Button variant="outline" size="sm" className="lg:hidden" onClick={() => setDrawerOpen(true)}>
            <SlidersHorizontal size={15} /> Filters{chips.length ? ` (${chips.length})` : ''}
          </Button>
          <CatalogSearch key={q} initial={q} onSearch={(value) => update({ q: value })} placeholder={searchPlaceholder} />
          <p className="order-last w-full px-1 text-[13.5px] text-ink/70 sm:order-none sm:w-auto" aria-live="polite">
            Showing <strong className="font-mono font-semibold text-navy">{results.length}</strong> {results.length === 1 ? 'product' : 'products'}
          </p>
          <div className="ml-auto flex items-center gap-2">
            <label className="flex items-center gap-2 text-[13px] text-ink/70">
              <span className="hidden xl:inline">Sort by</span>
              <select aria-label="Sort products" value={sort} onChange={(event) => update({ sort: event.target.value === 'featured' ? '' : event.target.value })} className="h-9 rounded-md border border-line bg-white px-2.5 text-[13.5px] font-medium text-navy">
                {sorts.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <div className="hidden rounded-md border border-line p-0.5 sm:flex" role="group" aria-label="Layout">
              {[['grid', LayoutGrid, 'Grid view'], ['list', List, 'List view']].map(([value, Icon, label]) => (
                <button key={value} type="button" onClick={() => setView(value)} aria-pressed={view === value} aria-label={label} className={`grid size-8 place-items-center rounded-sm transition-colors ${view === value ? 'bg-brand text-white' : 'text-ink/65 hover:text-navy'}`}>
                  <Icon size={16} />
                </button>
              ))}
            </div>
          </div>
        </div>

        {chips.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {chips.map((chip) => (
              <button key={chip.key} type="button" onClick={() => update(chip.clear)} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-brand/25 bg-sky pl-3 pr-2 text-[12.5px] font-semibold text-brand hover:border-brand">
                {chip.label} <X size={13} aria-label="Remove filter" />
              </button>
            ))}
            <button type="button" onClick={clearAll} className="px-1 text-[12.5px] font-semibold text-ink/70 underline underline-offset-2 hover:text-navy">Clear all filters</button>
          </div>
        )}

        <div className="mt-4">
          {visible.length ? (
            <>
              <ul key={`${page}-${sort}-${view}`} className={view === 'list' ? 'grid gap-3' : 'grid grid-cols-2 gap-2 min-[360px]:gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5'}>
                {visible.map((product, index) => (
                  <motion.li key={product.handle} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: Math.min(index, 8) * 0.03 }}>
                    <ProductCard product={product} layout={view === 'list' ? 'list' : 'grid'} priority={index < 4} variant={cardVariant} />
                  </motion.li>
                ))}
              </ul>
              <Pagination page={page} total={totalPages} onChange={goToPage} />
            </>
          ) : (
            <EmptyState icon={PackageSearch} title="No products match these filters" text="Try a different size or material, or clear your filters.">
              <Button onClick={clearAll} variant="navy">Clear all filters</Button>
            </EmptyState>
          )}
        </div>
      </div>

      <AnimatePresence>
        {drawerOpen && (
          <FilterDrawer onClose={closeDrawer} count={results.length} onClear={chips.length ? clearAll : null}>
            <Filters {...filterProps} />
          </FilterDrawer>
        )}
      </AnimatePresence>
    </div>
  );
}

function FilterDrawer({ onClose, count, onClear, children }) {
  const panel = useDialog(onClose);
  return (
    <>
      <motion.div className="fixed inset-0 z-50 bg-navy/55 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="Filters"
        className="fixed inset-y-0 left-0 z-50 flex w-[88vw] max-w-sm flex-col bg-white lg:hidden"
        initial={{ x: '-100%' }}
        animate={{ x: 0 }}
        exit={{ x: '-100%' }}
        transition={{ type: 'tween', duration: 0.24 }}
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
          <h2 className="flex items-center gap-2 text-[17px] font-bold"><SlidersHorizontal size={17} aria-hidden="true" /> Filters</h2>
          <button type="button" onClick={onClose} aria-label="Close filters" className="-mr-2 grid size-10 place-items-center rounded-md text-navy hover:bg-mist">
            <X size={20} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
        <div className="grid grid-cols-[auto_1fr] gap-2 border-t border-line p-3">
          {onClear && <Button variant="outline" onClick={onClear}>Clear all</Button>}
          <Button variant="brand" className={onClear ? '' : 'col-span-2'} onClick={onClose}>
            Show {count} products
          </Button>
        </div>
      </motion.div>
    </>
  );
}
