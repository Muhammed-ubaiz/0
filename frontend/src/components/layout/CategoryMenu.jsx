import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, BadgePercent, ChevronDown, ChevronRight, Heart, LayoutGrid, MapPin, Plus, Store, Truck, X } from 'lucide-react';
import { useCart, useWishlist } from '../../context/cart';
import { categoriesBySize, formatAED, imageUrl, inCategory, shortTitle, specialOffers } from '../../lib/catalog';
import { FREE_DELIVERY_FROM } from '../../lib/pricing';
import { hasVariants, priceText } from '../../lib/wholesale';
import { originalPrice } from '../../lib/productData';

/** Products that show a category at a glance: one per photo, so near-identical listings don't repeat. */
const previewProducts = (handle, count) => {
  const seen = new Set();
  return inCategory(handle)
    .filter((product) => !seen.has(product.image) && seen.add(product.image))
    .slice(0, count);
};

const OFFERS = specialOffers(3);

// ---- Desktop mega menu ------------------------------------------------------------

/** A compact product row: photo on the left, name and price, wishlist and add on the right. */
function MenuProduct({ product, onClose }) {
  const { addToCart } = useCart();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const saved = isInWishlist(product.handle);
  const soldOut = product.in_stock === false;
  const name = shortTitle(product);
  const was = hasVariants(product) ? null : originalPrice(product);

  return (
    <li className="group flex items-center gap-3 rounded-xl border border-line bg-white p-2 pr-2.5 transition-[border-color,box-shadow] duration-200 hover:border-blue/35 hover:shadow-lift">
      <Link to={`/product/${product.handle}`} onClick={onClose} title={product.title} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg">
        <span className="grid size-18 shrink-0 place-items-center overflow-hidden rounded-lg bg-mist">
          <img
            src={imageUrl(product.image, 160)}
            alt=""
            width="72"
            height="72"
            loading="lazy"
            className="size-full object-contain p-1.5 photo-clean transition-transform duration-500 ease-out group-hover:scale-110"
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[13px] font-semibold leading-snug text-ink transition-colors group-hover:text-blue">{name}</span>
          <span className="mt-1 flex items-baseline gap-1.5">
            <span className="font-mono text-[14px] font-bold text-navy">{priceText(product)}</span>
            {was && <span className="font-mono text-[11.5px] text-ink/45 line-through">{formatAED(was)}</span>}
            {soldOut && <span className="text-[11.5px] font-semibold text-ink/50">Sold out</span>}
          </span>
        </span>
      </Link>

      <div className="flex shrink-0 flex-col gap-1.5">
        <button
          type="button"
          onClick={() => toggleWishlist(product)}
          aria-pressed={saved}
          aria-label={saved ? `Remove ${name} from wishlist` : `Save ${name} to wishlist`}
          className={`grid size-8 place-items-center rounded-lg border transition-colors ${saved ? 'border-red/25 bg-[#fdecee] text-red' : 'border-line text-navy/60 hover:border-red/30 hover:text-red'}`}
        >
          <Heart size={15} className={saved ? 'fill-current' : ''} aria-hidden="true" />
        </button>
        <button
          type="button"
          disabled={soldOut}
          onClick={() => {
            // The cart drawer opens on add, so the menu steps aside.
            if (addToCart(product, 1, 'retail')) onClose();
          }}
          aria-label={soldOut ? `${name} is out of stock` : `Add ${name} to cart`}
          className="grid size-8 place-items-center rounded-lg bg-blue text-white transition-colors hover:bg-navy disabled:bg-mist disabled:text-ink/35"
        >
          <Plus size={17} strokeWidth={2.5} aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

function OfferPanel({ onClose }) {
  return (
    <Link to="/offers" onClick={onClose} className="group relative flex flex-1 flex-col overflow-hidden rounded-xl bg-navy p-5 text-white on-dark">
      {/* One soft circle of the secondary blue gives the card depth without a gradient. */}
      <span aria-hidden="true" className="pointer-events-none absolute -bottom-20 -right-20 size-56 rounded-full bg-blue/35" />
      <span className="relative inline-flex w-fit items-center gap-1.5 rounded-md bg-red px-2 py-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-white">
        <BadgePercent size={12} aria-hidden="true" /> Special offers
      </span>
      <p className="relative mt-4 text-[22px] font-extrabold leading-[1.12] text-white">
        Everyday Essentials.
        <span className="block text-[#9cc8ff]">Better Prices.</span>
      </p>
      <p className="relative mt-2 text-[13px] leading-relaxed text-white/70">
        {OFFERS.isValue ? 'Bestselling basics, lowest price first.' : 'Our biggest savings, updated daily.'}
      </p>

      <div className="relative mt-auto flex items-end gap-2 pt-5" aria-hidden="true">
        {OFFERS.items.map((product, index) => (
          <span
            key={product.handle}
            className={`grid shrink-0 place-items-center overflow-hidden rounded-lg bg-white shadow-lift transition-transform duration-300 group-hover:-translate-y-1 ${index === 0 ? 'size-20' : 'size-14'}`}
            style={{ transitionDelay: `${index * 40}ms` }}
          >
            <img src={imageUrl(product.image, 160)} alt="" loading="lazy" className="size-full object-contain p-1.5 photo-clean" />
          </span>
        ))}
      </div>

      <span className="relative mt-4 flex h-10 items-center justify-between rounded-lg bg-white pl-4 pr-1.5 text-[13.5px] font-bold text-navy transition-colors group-hover:bg-sky">
        Explore offers
        <span className="grid size-7 place-items-center rounded-md bg-navy text-white transition-transform duration-200 group-hover:translate-x-0.5">
          <ArrowRight size={15} aria-hidden="true" />
        </span>
      </span>
    </Link>
  );
}

/**
 * The "All Categories" panel under the desktop nav bar: categories on the left, a preview of the
 * highlighted category in the middle and the offers card on the right (wide screens only).
 * Closes on Escape, on a click outside `containerRef`, and (in Header) on navigation.
 */
export function MegaMenu({ onClose, onHoverOut, containerRef, buttonRef, focusFirst = false }) {
  const [active, setActive] = useState(categoriesBySize[0].handle);
  const hoverTimer = useRef();
  const listRef = useRef(null);
  const productsRef = useRef(null);
  const closeRef = useRef(onClose);
  const category = categoriesBySize.find((item) => item.handle === active);
  const items = previewProducts(active, 6);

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
          <div className="flex max-h-[calc(100dvh-170px)] overflow-hidden rounded-2xl border border-line bg-white shadow-panel">
            {/* Categories */}
            <div className="flex w-64 shrink-0 flex-col border-r border-line xl:w-[23%]">
              <p className="flex items-center justify-between px-5 pb-2 pt-4 text-[11px] font-bold uppercase tracking-[0.12em] text-ink/50">
                <span className="flex items-center gap-2"><LayoutGrid size={13} aria-hidden="true" /> Categories</span>
                <span className="font-mono normal-case tracking-normal">{categoriesBySize.length}</span>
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
                        className={`group/cat relative flex items-center gap-2.5 rounded-lg py-1.5 pl-2.5 pr-2 text-[13.5px] font-semibold leading-snug transition-colors duration-150 before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-blue before:transition-opacity ${
                          on ? 'bg-sky text-blue before:opacity-100' : 'text-navy before:opacity-0 hover:bg-mist'
                        }`}
                      >
                        <img src={imageUrl(item.image, 72)} alt="" width="32" height="32" loading="lazy" className="size-8 shrink-0 rounded-md bg-white object-contain p-0.5 ring-1 ring-line" />
                        <span className="min-w-0 flex-1">{item.name}</span>
                        <span className={`shrink-0 rounded-full px-1.5 font-mono text-[11px] font-bold leading-5 ${on ? 'bg-white text-blue' : 'text-ink/40'}`}>{item.retail_count}</span>
                        <ChevronRight size={14} className={`shrink-0 transition-transform ${on ? 'translate-x-0.5 text-blue' : 'text-ink/20 group-hover/cat:text-ink/40'}`} aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Products in the highlighted category */}
            <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-mist/60">
              <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">
                <motion.div key={active} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: 'easeOut' }}>
                  <div className="flex items-end justify-between gap-6">
                    <div className="min-w-0">
                      <p className="text-[19px] font-extrabold leading-tight text-navy">{category.name}</p>
                      {category.description && <p className="mt-1 line-clamp-1 text-[13px] text-ink/60">{category.description}</p>}
                    </div>
                    <Link to={`/category/${category.handle}`} onClick={onClose} className="group inline-flex shrink-0 items-center gap-1.5 text-[13.5px] font-bold text-blue hover:text-navy">
                      View all {category.retail_count} products
                      <span className="grid size-6 place-items-center rounded-full bg-blue text-white transition-transform duration-200 group-hover:translate-x-1 group-hover:bg-navy">
                        <ArrowRight size={13} aria-hidden="true" />
                      </span>
                    </Link>
                  </div>
                  <ul ref={productsRef} className="mt-4 grid grid-cols-2 gap-2.5">
                    {items.map((product) => (
                      <MenuProduct key={product.handle} product={product} onClose={onClose} />
                    ))}
                  </ul>
                </motion.div>
              </div>

              {/* What every order gets */}
              <div className="flex shrink-0 flex-wrap items-center gap-x-6 gap-y-1.5 border-t border-line bg-white px-5 py-3">
                <span className={perk}><Truck size={15} className="text-blue" aria-hidden="true" /> Free delivery over AED {FREE_DELIVERY_FROM}</span>
                <span className={perk}><MapPin size={15} className="text-blue" aria-hidden="true" /> Delivery to all 7 emirates</span>
                <Link to="/wholesale" onClick={onClose} className={`${perk} hover:text-blue`}><Store size={15} className="text-blue" aria-hidden="true" /> Wholesale prices for businesses</Link>
              </div>
            </div>

            {/* Offers */}
            <div className="hidden w-[21%] shrink-0 border-l border-line p-3 xl:flex">
              <OfferPanel onClose={onClose} />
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
                    <span className="block text-[12px] text-ink/55">{category.retail_count} products</span>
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
