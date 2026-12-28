import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, BadgePercent, ChevronDown, ChevronRight, Heart, LayoutGrid, MapPin, Plus, Sparkles, Store, Truck, X } from 'lucide-react';
import { useCart, useWishlist } from '../../context/cart';
import { categoriesBySize, formatAED, imageUrl, inCategory, shortTitle } from '../../lib/catalog';
import { fitStyle } from '../../lib/imageFit';
import { FREE_DELIVERY_FROM } from '../../lib/pricing';
import { hasVariants, priceText } from '../../lib/wholesale';
import { originalPrice } from '../../lib/productData';

/** Products that show a category at a glance: one per photo and per name, so sizes of one product don't repeat. */
const previewProducts = (handle, count) => {
  const seen = new Set();
  const fresh = (key) => !seen.has(key) && seen.add(key);
  return inCategory(handle)
    .filter((product) => fresh(product.image) && fresh(shortTitle(product)))
    .slice(0, count);
};

// ---- Desktop mega menu ------------------------------------------------------------

/** A small product card: photo on top, name, price, and wishlist and add buttons (homepage card style). */
function MenuProduct({ product, onClose }) {
  const { addToCart } = useCart();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const saved = isInWishlist(product.handle);
  const soldOut = product.in_stock === false;
  const name = shortTitle(product);
  const was = hasVariants(product) ? null : originalPrice(product);

  return (
    <li className="group relative flex flex-col rounded-[14px] bg-white p-2 ring-1 ring-line transition-shadow duration-200 hover:shadow-[0_12px_28px_-16px_rgb(0_35_77/0.35)]">
      <Link to={`/product/${product.handle}`} onClick={onClose} title={product.title} className="block aspect-square overflow-hidden rounded-[10px] bg-white p-[6%]">
        <span className="block size-full mix-blend-multiply [transform:var(--fit,none)]" style={fitStyle(product.image)}>
          <img
            src={imageUrl(product.image, 240)}
            alt=""
            width="160"
            height="160"
            loading="lazy"
            className="size-full object-contain transition-transform duration-500 ease-out group-hover:scale-105"
          />
        </span>
      </Link>
      <button
        type="button"
        onClick={() => toggleWishlist(product)}
        aria-pressed={saved}
        aria-label={saved ? `Remove ${name} from wishlist` : `Save ${name} to wishlist`}
        className={`absolute right-3 top-3 grid size-7 place-items-center rounded-full bg-white shadow-sm ring-1 transition-colors ${saved ? 'text-red ring-red/25' : 'text-navy/60 ring-line hover:text-red'}`}
      >
        <Heart size={13} className={saved ? 'fill-current' : ''} aria-hidden="true" />
      </button>
      <Link to={`/product/${product.handle}`} onClick={onClose} className="mt-2 line-clamp-2 min-h-[2.7em] px-0.5 text-[12.5px] font-semibold leading-[1.35] text-ink hover:text-blue">
        {name}
      </Link>
      <div className="mt-auto flex items-end justify-between gap-1.5 px-0.5 pt-1.5">
        <p className="min-w-0 leading-tight">
          <span className="block whitespace-nowrap font-mono text-[13.5px] font-extrabold text-navy">{priceText(product)}</span>
          <span className="block h-4 whitespace-nowrap text-[11px] text-ink/55">
            {soldOut ? 'Sold out' : was ? <s>{formatAED(was)}</s> : ''}
          </span>
        </p>
        <button
          type="button"
          disabled={soldOut}
          onClick={() => {
            // The cart drawer opens on add, so the menu steps aside.
            if (addToCart(product, 1, 'retail')) onClose();
          }}
          aria-label={soldOut ? `${name} is out of stock` : `Add ${name} to cart`}
          className="grid size-8 shrink-0 place-items-center rounded-full bg-navy text-white transition-colors hover:bg-blue disabled:bg-mist disabled:text-ink/35"
        >
          <Plus size={16} strokeWidth={2.5} aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

// Quick links beside the spotlight: the store's own pages.
const QUICK_LINKS = [
  { to: '/offers', icon: BadgePercent, label: 'Offers', text: 'Our best prices', tone: 'bg-red/10 text-red' },
  { to: '/new-arrivals', icon: Sparkles, label: 'New Arrivals', text: 'Just added', tone: 'bg-sky text-brand' },
  { to: '/wholesale', icon: Store, label: 'Wholesale', text: 'Bulk packs for businesses', tone: 'bg-navy/10 text-navy' },
];

/** The highlighted category's photo, description and button, with quick links underneath. */
function Spotlight({ category, onClose }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Link to={`/category/${category.handle}`} onClick={onClose} className="group flex flex-col rounded-[16px] bg-sky p-3">
        <span className="block aspect-[4/3] overflow-hidden rounded-[12px] bg-white p-[8%]">
          <span className="block size-full mix-blend-multiply [transform:var(--fit,none)]" style={fitStyle(category.image)}>
            <img src={imageUrl(category.image, 320)} alt="" loading="lazy" className="size-full object-contain transition-transform duration-500 group-hover:scale-105" />
          </span>
        </span>
        <span className="mt-3 px-1 text-[16px] font-extrabold leading-tight text-navy">{category.name}</span>
        {category.description && <span className="mt-1 line-clamp-2 px-1 text-[12.5px] leading-snug text-ink/65">{category.description}</span>}
        <span className="mt-3 flex h-10 items-center justify-center gap-1.5 rounded-[10px] bg-navy text-[13px] font-bold text-white transition-colors group-hover:bg-blue">
          Shop {category.retail_count} products <ArrowRight size={15} aria-hidden="true" />
        </span>
      </Link>
      <ul className="space-y-1.5">
        {QUICK_LINKS.map(({ to, icon: Icon, label, text, tone }) => (
          <li key={to}>
            <Link to={to} onClick={onClose} className="group flex items-center gap-2.5 rounded-[12px] bg-white p-2 ring-1 ring-line transition-colors hover:ring-blue/35">
              <span className={`grid size-8 shrink-0 place-items-center rounded-full ${tone}`}><Icon size={15} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-bold leading-tight text-navy">{label}</span>
                <span className="block truncate text-[11.5px] text-ink/60">{text}</span>
              </span>
              <ChevronRight size={15} className="shrink-0 text-ink/30 transition-transform group-hover:translate-x-0.5 group-hover:text-blue" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The "All Categories" panel under the desktop nav bar: categories on the left, product cards from the
 * highlighted category in the middle, and that category's spotlight with quick links on the right
 * (wide screens only).
 * Closes on Escape, on a click outside `containerRef`, and (in Header) on navigation.
 */
export function MegaMenu({ onClose, onHoverOut, containerRef, buttonRef, focusFirst = false }) {
  const [active, setActive] = useState(categoriesBySize[0].handle);
  const hoverTimer = useRef();
  const listRef = useRef(null);
  const productsRef = useRef(null);
  const closeRef = useRef(onClose);
  const category = categoriesBySize.find((item) => item.handle === active);
  const items = previewProducts(active, 8);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      closeRef.current();
      buttonRef.current?.focus();
    };
    const onPointer = (event) => {
      if (!containerRef.current?.contains(event.target)) closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    if (focusFirst) listRef.current?.querySelector('a')?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
      clearTimeout(hoverTimer.current);
    };
  }, [buttonRef, containerRef, focusFirst]);

  // A short pause before switching, so moving the mouse across to the products doesn't flick
  // through every category on the way.
  const hoverCategory = (handle) => {
    clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => setActive(handle), 90);
  };

  // Up/Down/Home/End move through the categories; Right jumps into the products.
  const onListKey = (event) => {
    const links = [...listRef.current.querySelectorAll('a')];
    const index = links.indexOf(document.activeElement);
    if (event.key === 'ArrowRight') {
      const first = productsRef.current?.querySelector('a');
      if (first) {
        event.preventDefault();
        first.focus();
      }
      return;
    }
    const moves = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: links.length - 1 };
    if (!(event.key in moves)) return;
    event.preventDefault();
    links[(moves[event.key] + links.length) % links.length].focus();
  };

  const perk = 'flex items-center gap-2 text-[12.5px] font-medium text-ink/70';

  return (
    <>
      {/* Dims the page under the menu; clicking it closes the menu. */}
      <motion.div
        aria-hidden="true"
        className="absolute inset-x-0 top-full z-30 h-dvh bg-navy/25 backdrop-blur-[2px]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
        onMouseEnter={onHoverOut}
      />
      <motion.div
        id="mega-menu"
        className="absolute inset-x-0 top-full z-40 pt-2"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: 0.22, ease: [0.2, 0.7, 0.2, 1] }}
      >
        <div className="shell">
          <div className="flex max-h-[calc(100dvh-170px)] overflow-hidden rounded-[20px] border border-line bg-white shadow-panel">
            {/* Categories */}
            <div className="flex w-60 shrink-0 flex-col border-r border-line bg-mist/50 xl:w-[21%]">
              <p className="flex items-center gap-2 px-5 pb-2 pt-4 text-[11px] font-bold uppercase tracking-[0.12em] text-ink/60">
                <LayoutGrid size={13} aria-hidden="true" /> Shop by category
              </p>
              <ul ref={listRef} onKeyDown={onListKey} className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pb-3" aria-label="Categories">
                {categoriesBySize.map((item) => {
                  const on = item.handle === active;
                  return (
                    <li key={item.handle}>
                      <Link
                        to={`/category/${item.handle}`}
                        onClick={onClose}
                        onMouseEnter={() => hoverCategory(item.handle)}
                        onFocus={() => {
                          clearTimeout(hoverTimer.current);
                          setActive(item.handle);
                        }}
                        aria-current={on ? 'true' : undefined}
                        className={`group/cat flex items-center gap-2.5 rounded-full py-1 pl-1 pr-3 text-[13.5px] font-semibold leading-snug transition-colors duration-150 ${
                          on ? 'bg-white text-brand shadow-sm ring-1 ring-blue/25' : 'text-navy hover:bg-white'
                        }`}
                      >
                        <img src={imageUrl(item.image, 72)} alt="" width="32" height="32" loading="lazy" className={`size-8 shrink-0 rounded-full bg-white object-contain p-1 ring-1 ${on ? 'ring-blue/30' : 'ring-line'}`} />
                        <span className="min-w-0 flex-1">{item.name}</span>
                        <ChevronRight size={14} className={`shrink-0 transition-transform ${on ? 'translate-x-0.5 text-blue' : 'text-ink/20 group-hover/cat:text-ink/40'}`} aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Products in the highlighted category */}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-white">
              <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">
                <motion.div key={active} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: 'easeOut' }}>
                  <div className="flex items-center justify-between gap-6">
                    <p className="min-w-0 text-[18px] font-extrabold leading-tight tracking-[-0.02em] text-navy">
                      {category.name} <span className="ml-1 text-[13px] font-semibold tracking-normal text-ink/50">{category.retail_count} products</span>
                    </p>
                    <Link to={`/category/${category.handle}`} onClick={onClose} className="group inline-flex shrink-0 items-center gap-1 text-[13px] font-bold text-brand hover:text-navy">
                      View all <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                    </Link>
                  </div>
                  <ul ref={productsRef} className="mt-3.5 grid grid-cols-4 gap-2.5">
                    {items.map((product) => (
                      <MenuProduct key={product.handle} product={product} onClose={onClose} />
                    ))}
                  </ul>
                </motion.div>
              </div>

              {/* What every order gets */}
              <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-1.5 border-t border-line bg-mist/50 px-5 py-2.5">
                <span className={perk}><Truck size={15} className="text-blue" aria-hidden="true" /> Free delivery over AED {FREE_DELIVERY_FROM}</span>
                <span className={perk}><MapPin size={15} className="text-blue" aria-hidden="true" /> Delivery to all 7 emirates</span>
                <Link to="/wholesale" onClick={onClose} className={`${perk} hover:text-blue`}><Store size={15} className="text-blue" aria-hidden="true" /> Wholesale prices for businesses</Link>
              </div>
            </div>

            {/* Spotlight and quick links */}
            <div className="hidden w-[22%] shrink-0 overflow-y-auto border-l border-line bg-mist/50 p-3 no-scrollbar xl:flex">
              <motion.div key={active} className="flex min-h-0 flex-1" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
                <Spotlight category={category} onClose={onClose} />
              </motion.div>
            </div>
          </div>
        </div>
      </motion.div>
    </>
  );
}

// ---- Mobile category drawer -------------------------------------------------------

/** The categories screen inside the mobile menu: each one opens to a few products. */
export function MobileCategories({ onBack, onClose }) {
  const [open, setOpen] = useState(null);
  const backRef = useRef(null);

  useEffect(() => {
    backRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center gap-1 border-b border-line px-2">
        <button ref={backRef} type="button" onClick={onBack} aria-label="Back to menu" className="grid size-11 place-items-center rounded-lg text-navy hover:bg-mist">
          <ArrowLeft size={21} />
        </button>
        <p className="flex-1 text-[16px] font-bold text-navy">All categories</p>
        <button type="button" onClick={onClose} aria-label="Close menu" className="grid size-11 place-items-center rounded-lg text-navy hover:bg-mist">
          <X size={22} />
        </button>
      </div>

      <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto overflow-x-hidden overscroll-contain bg-mist/60 p-3">
        {categoriesBySize.map((category) => {
          const expanded = open === category.handle;
          const panelId = `mobile-cat-${category.handle}`;
          return (
            <li key={category.handle} className={`overflow-hidden rounded-xl border bg-white transition-colors ${expanded ? 'border-blue/30' : 'border-line'}`}>
              <div className="flex items-center">
                <Link to={`/category/${category.handle}`} className="flex min-w-0 flex-1 items-center gap-3 p-2.5">
                  <img src={imageUrl(category.image, 100)} alt="" width="44" height="44" loading="lazy" className="size-11 shrink-0 rounded-lg bg-mist object-contain p-1 photo-clean" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14.5px] font-semibold leading-snug text-navy">{category.name}</span>
                    <span className="block text-[12px] text-ink/65">{category.retail_count} products</span>
                  </span>
                </Link>
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? null : category.handle)}
                  aria-expanded={expanded}
                  aria-controls={panelId}
                  aria-label={`${expanded ? 'Hide' : 'Show'} ${category.name} products`}
                  className={`mr-1.5 grid size-11 shrink-0 place-items-center rounded-lg transition-colors ${expanded ? 'bg-sky text-blue' : 'text-navy hover:bg-mist'}`}
                >
                  <ChevronDown size={19} className={`transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
              </div>

              <AnimatePresence initial={false}>
                {expanded && (
                  <motion.div
                    id={panelId}
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.22, ease: 'easeOut' }}
                    className="overflow-hidden"
                  >
                    <div className="border-t border-line bg-mist/50 p-2.5">
                      <ul className="grid grid-cols-2 gap-2">
                        {previewProducts(category.handle, 4).map((product) => (
                          <li key={product.handle}>
                            <Link to={`/product/${product.handle}`} className="flex h-full flex-col rounded-lg border border-line bg-white p-2">
                              <span className="block aspect-square overflow-hidden rounded-md bg-mist">
                                <img src={imageUrl(product.image, 240)} alt="" loading="lazy" className="size-full object-contain p-2 photo-clean" />
                              </span>
                              <span className="mt-1.5 line-clamp-2 text-[12px] font-semibold leading-snug text-ink">{shortTitle(product)}</span>
                              <span className="mt-auto pt-1 font-mono text-[12.5px] font-bold text-navy">{priceText(product)}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                      <Link
                        to={`/category/${category.handle}`}
                        className="mt-2.5 flex h-11 items-center justify-center gap-1.5 rounded-lg bg-blue text-[13.5px] font-bold text-white active:bg-navy"
                      >
                        View all {category.retail_count} products <ChevronRight size={16} aria-hidden="true" />
                      </Link>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
