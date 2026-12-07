import { useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, ChevronDown, ChevronRight, Heart, LayoutGrid, Menu, ShoppingCart, User, X } from 'lucide-react';
import { useAuth } from '../../context/auth';
import { useCart, useWishlist } from '../../context/cart';
import { nav, siteInfo } from '../../data/site';
import { categoriesBySize, formatAED, imageUrl, inCategory, retailProducts, shortTitle, specialOffers } from '../../lib/catalog';
import { useDialog } from '../../lib/useDialog';
import SearchBox from './SearchBox';

function CountBadge({ count }) {
  if (!count) return null;
  return (
    <span className="absolute -right-2 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red px-1 font-mono text-[10.5px] font-bold text-white ring-2 ring-white">
      {count > 99 ? '99+' : count}
    </span>
  );
}

/** Product photos stand in for subcategories, which the catalogue doesn't have. */
const menuProducts = (handle, count = 8) => {
  const seen = new Set();
  return inCategory(handle)
    .filter((product) => !seen.has(product.image) && seen.add(product.image))
    .slice(0, count);
};

const OFFER_PHOTOS = specialOffers(3).items;

function MegaMenu({ onClose }) {
  const [active, setActive] = useState(categoriesBySize[0].handle);
  const category = categoriesBySize.find((item) => item.handle === active);
  const items = menuProducts(active);

  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.15 }}
      className="absolute inset-x-0 top-full z-40 border-t border-line bg-white shadow-panel"
    >
      <div className="shell grid max-h-[calc(100vh-160px)] grid-cols-[250px_1fr] overflow-y-auto">
        <ul className="border-r border-line py-3 pr-3" aria-label="Categories">
          {categoriesBySize.map((item) => (
            <li key={item.handle}>
              <Link
                to={`/category/${item.handle}`}
                onClick={onClose}
                onMouseEnter={() => setActive(item.handle)}
                onFocus={() => setActive(item.handle)}
                className={`flex items-center gap-2.5 rounded-md px-2 py-1 text-[13.5px] font-semibold transition-colors ${
                  item.handle === active ? 'bg-sky text-brand' : 'text-ink hover:bg-mist'
                }`}
              >
                <img src={imageUrl(item.image, 72)} alt="" width="28" height="28" loading="lazy" className="size-7 shrink-0 rounded bg-white object-contain photo-clean" />
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                <span className={`font-mono text-[11px] ${item.handle === active ? 'text-brand/70' : 'text-ink/40'}`}>{item.retail_count}</span>
                <ChevronRight size={14} className={item.handle === active ? 'text-brand' : 'text-ink/25'} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>

        <div className="grid content-start gap-6 py-5 pl-6 xl:grid-cols-[1fr_220px] xl:pl-7">
          <div>
            <div className="flex items-end justify-between gap-4 border-b border-line pb-3">
              <div className="min-w-0">
                <p className="text-[18px] font-extrabold text-navy">{category.name}</p>
                <p className="mt-0.5 line-clamp-1 text-[13px] text-ink/65">{category.description}</p>
              </div>
              <Link to={`/category/${category.handle}`} onClick={onClose} className="group inline-flex shrink-0 items-center gap-1.5 text-[13.5px] font-bold text-blue hover:text-brand">
                View all {category.retail_count}
                <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            </div>
            <ul className="mt-4 grid grid-cols-3 gap-3 xl:grid-cols-4">
              {items.map((product, index) => (
                <li key={product.handle} className={index >= 6 ? 'hidden xl:block' : undefined}>
                  <Link to={`/product/${product.handle}`} onClick={onClose} className="group block rounded-md border border-line p-2 transition-colors hover:border-blue/40">
                    <span className="block aspect-[4/3] overflow-hidden rounded bg-white">
                      <img src={imageUrl(product.image, 240)} alt="" width="160" height="120" loading="lazy" className="size-full object-contain p-1.5 photo-clean transition-transform duration-300 group-hover:scale-[1.05]" />
                    </span>
                    <span className="mt-2 line-clamp-2 min-h-[2.6em] text-[12.5px] font-semibold leading-snug text-ink group-hover:text-blue">{shortTitle(product)}</span>
                    <span className="mt-1 block font-mono text-[13px] font-bold text-navy">{formatAED(product.price)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <Link to="/offers" onClick={onClose} className="group hidden self-start overflow-hidden rounded-md bg-brand text-white on-dark xl:block">
            <div className="p-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-white/70">Special offers</p>
              <p className="mt-1.5 text-[19px] font-extrabold leading-tight text-white">Everyday essentials at low prices</p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-white/80">Lowest price first.</p>
            </div>
            <div className="flex justify-center gap-2 bg-white/10 px-4 py-4">
              {OFFER_PHOTOS.map((product) => (
                <span key={product.handle} className="grid size-14 place-items-center overflow-hidden rounded bg-white">
                  <img src={imageUrl(product.image, 120)} alt="" width="56" height="56" loading="lazy" className="size-full object-contain p-1 photo-clean" />
                </span>
              ))}
            </div>
            <span className="flex h-11 items-center justify-center gap-2 bg-white/5 text-[13.5px] font-bold text-white transition-colors group-hover:bg-white/15">
              Shop offers <ArrowRight size={15} aria-hidden="true" />
            </span>
          </Link>
        </div>
      </div>
    </motion.div>
  );
}

function MobileMenu({ onClose }) {
  const [showCategories, setShowCategories] = useState(false);
  const panel = useDialog(onClose);
  const signedIn = Boolean(useAuth().user);
  const row = 'group flex items-center justify-between rounded-md px-3 py-3 text-[15.5px] font-semibold transition-colors hover:bg-brand hover:text-white active:bg-brand active:text-white';
  // The current page is shown in blue; hover and tap turn any row solid blue.
  const navRow = (accent) => ({ isActive }) => `${row} ${isActive ? 'bg-sky text-brand' : accent ? 'text-red' : 'text-navy'}`;
  const arrow = 'text-ink/30 transition-colors group-hover:text-white group-active:text-white';

  return (
    <>
      <motion.div className="fixed inset-0 z-50 bg-navy/55" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.aside
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        onClick={(event) => event.target.closest('a') && onClose()}
        className="fixed inset-y-0 left-0 z-50 flex w-[86vw] max-w-sm flex-col bg-white"
        initial={{ x: '-100%' }}
        animate={{ x: 0 }}
        exit={{ x: '-100%' }}
        transition={{ type: 'tween', duration: 0.24 }}
      >
        <div className="flex h-14 items-center justify-between border-b border-line px-4">
          <img src={siteInfo.logoUrl || '/logo-original.png'} width="303" height="72" alt="Ideal Pack" className="h-7 w-auto" />
          <button type="button" onClick={onClose} className="-mr-2 grid size-11 place-items-center rounded-md text-navy hover:bg-mist" aria-label="Close menu">
            <X size={22} />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto p-3" aria-label="Mobile">
          <button type="button" onClick={() => setShowCategories((current) => !current)} aria-expanded={showCategories} className={`${row} w-full bg-sky text-brand`}>
            <span className="flex items-center gap-2.5"><LayoutGrid size={18} aria-hidden="true" /> All categories</span>
            <ChevronDown size={18} className={`transition-transform ${showCategories ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          {showCategories && (
            <ul className="my-2 grid grid-cols-2 gap-2">
              {categoriesBySize.map((category) => (
                <li key={category.handle}>
                  <Link to={`/category/${category.handle}`} className="flex h-full flex-col items-center gap-1.5 rounded-md border border-line p-2.5 text-center text-[12.5px] font-semibold leading-tight text-navy hover:border-blue/40">
                    <img src={imageUrl(category.image, 120)} alt="" width="48" height="48" loading="lazy" className="size-12 object-contain photo-clean" />
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-1 divide-y divide-line">
            {nav.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.to === '/'} className={navRow(item.accent)}>
                {item.label}
                <ChevronRight size={17} className={arrow} aria-hidden="true" />
              </NavLink>
            ))}
            <NavLink to="/faq" className={navRow(false)}>
              FAQ <ChevronRight size={17} className={arrow} aria-hidden="true" />
            </NavLink>
          </div>
        </nav>
        <div className="grid grid-cols-2 gap-2 border-t border-line p-3">
          <Link to={signedIn ? '/account' : '/login'} className="flex h-11 items-center justify-center gap-2 rounded-md border border-line text-sm font-semibold text-navy">
            <User size={16} aria-hidden="true" /> {signedIn ? 'My account' : 'Sign in'}
          </Link>
          <Link to="/wishlist" className="flex h-11 items-center justify-center gap-2 rounded-md border border-line text-sm font-semibold text-navy">
            <Heart size={16} aria-hidden="true" /> Wishlist
          </Link>
        </div>
      </motion.aside>
    </>
  );
}

export default function Header() {
  const { totalItems, subtotal, setIsCartOpen } = useCart();
  const { wishlistCount } = useWishlist();
  const { user } = useAuth();
  const { pathname } = useLocation();
  // Each menu remembers the page it was opened on, so navigating closes it.
  const [mobileOpenOn, setMobileOpenOn] = useState(null);
  const [megaOpenOn, setMegaOpenOn] = useState(null);
  const hover = useRef();
  const mobileOpen = mobileOpenOn === pathname;
  const megaOpen = megaOpenOn === pathname;
  const setMobileOpen = (next) => setMobileOpenOn(next ? pathname : null);
  const setMegaOpen = (next) => setMegaOpenOn(next ? pathname : null);

  const delayMega = (next) => {
    clearTimeout(hover.current);
    hover.current = setTimeout(() => setMegaOpen(next), next ? 120 : 200);
  };

  const firstName = user?.displayName?.split(' ')[0];
  // White bar: links are navy, hover turns them solid blue, and the current page is blue with a bar along the bottom.
  const navLink = () => ({ isActive }) =>
    `relative flex h-11 items-center whitespace-nowrap px-2.5 text-[13.5px] font-semibold transition-colors duration-200 after:absolute after:inset-x-2.5 after:bottom-0 after:h-[3px] after:rounded-t-sm after:bg-brand after:transition-transform after:duration-200 hover:bg-brand hover:text-white hover:after:scale-x-0 focus-visible:bg-brand focus-visible:text-white xl:px-4 xl:text-[14px] xl:after:inset-x-4 ${
      isActive ? 'text-brand after:scale-x-100' : 'text-navy after:scale-x-0'
    }`;
  const iconLink = 'relative flex items-center gap-2.5 rounded-md text-navy transition-colors hover:text-blue max-lg:size-10 max-lg:justify-center lg:px-1.5';

  return (
    <>
      <header className="sticky top-0 z-40 bg-white shadow-[0_1px_0_var(--color-line)]">
        <div className="shell flex h-14 items-center gap-2 sm:h-16 lg:h-[76px] lg:gap-8">
          <button type="button" className="-ml-2 grid size-10 place-items-center rounded-md text-navy hover:bg-mist lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <Menu size={23} />
          </button>

          <Link to="/" aria-label="Ideal Pack home" className="shrink-0 max-lg:mr-auto">
            <img src={siteInfo.logoUrl || '/logo-original.png'} width="303" height="72" alt="Ideal Pack, ideas for better packing" className="h-7 w-auto sm:h-8 lg:h-11" />
          </Link>

          <SearchBox size="lg" className="hidden max-w-[720px] flex-1 lg:block" />

          <div className="flex items-center gap-0.5 lg:ml-auto lg:gap-5">
            <Link to={user ? '/account' : '/login'} className={iconLink}>
              <User size={23} strokeWidth={1.8} aria-hidden="true" />
              <span className="sr-only xl:hidden">{user ? 'My account' : 'Sign in'}</span>
              <span className="hidden text-left leading-tight xl:block">
                <span className="block text-[11.5px] text-ink/65">{firstName ? `Hello, ${firstName}` : 'Sign in'}</span>
                <span className="block text-[13.5px] font-bold">My account</span>
              </span>
            </Link>
            <Link to="/wishlist" className={`${iconLink} max-sm:hidden`}>
              <span className="relative">
                <Heart size={23} strokeWidth={1.8} aria-hidden="true" />
                <CountBadge count={wishlistCount} />
              </span>
              <span className="sr-only">Wishlist{wishlistCount ? `, ${wishlistCount} items` : ''}</span>
            </Link>
            <button type="button" onClick={() => setIsCartOpen(true)} className={iconLink}>
              <span className="relative">
                <ShoppingCart size={23} strokeWidth={1.8} aria-hidden="true" />
                <CountBadge count={totalItems} />
              </span>
              <span className="sr-only lg:hidden">Cart{totalItems ? `, ${totalItems} items` : ''}</span>
              <span className="hidden text-left leading-tight lg:block">
                <span className="block text-[11.5px] text-ink/65">My cart</span>
                <span className="block font-mono text-[13.5px] font-bold">{formatAED(subtotal)}</span>
              </span>
            </button>
          </div>
        </div>

        <div className="shell pb-2.5 lg:hidden">
          <SearchBox inputId="mobile-search" />
        </div>

        <div className="relative hidden border-t border-line bg-white lg:block" onMouseLeave={() => delayMega(false)}>
          <nav className="shell flex items-center" aria-label="Main">
            <button
              type="button"
              onMouseEnter={() => delayMega(true)}
              onClick={() => setMegaOpen(!megaOpen)}
              aria-expanded={megaOpen}
              aria-haspopup="true"
              className={`mr-1 flex h-11 shrink-0 xl:mr-2 xl:w-[260px] items-center gap-2.5 px-4 text-[14px] font-bold text-white transition-colors ${megaOpen ? 'bg-navy' : 'bg-brand hover:bg-navy'}`}
            >
              <LayoutGrid size={17} aria-hidden="true" />
              All Categories
              <ChevronDown size={16} className={`ml-auto transition-transform ${megaOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            <div className="flex min-w-0 items-center" onMouseEnter={() => delayMega(false)}>
              {nav.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.to === '/' || item.to === '/contact'} className={navLink(item.accent)}>
                  {item.accent && <span className="mr-2 size-1.5 rounded-full bg-red ring-2 ring-red/30" aria-hidden="true" />}
                  {item.label}
                </NavLink>
              ))}
            </div>
            <span className="ml-auto hidden whitespace-nowrap text-[13px] font-medium text-ink/60 2xl:block" onMouseEnter={() => delayMega(false)}>
              {retailProducts.filter((product) => product.in_stock).length} products in stock
            </span>
          </nav>
          <AnimatePresence>{megaOpen && <MegaMenu onClose={() => setMegaOpen(false)} />}</AnimatePresence>
        </div>
      </header>

      <AnimatePresence>{mobileOpen && <MobileMenu onClose={() => setMobileOpen(false)} />}</AnimatePresence>
    </>
  );
}
