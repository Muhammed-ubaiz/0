import { useCallback, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, ChevronDown, Heart, LayoutGrid, Menu, ShoppingBag, User, X } from 'lucide-react';
import { useAuth } from '../../context/auth';
import { useCart, useWishlist } from '../../context/cart';
import { categories, categoriesBySize, formatAED, getCategory, imageUrl, products } from '../../lib/catalog';
import { useDialog } from '../../lib/useDialog';
import SearchBox from './SearchBox';
import WholesaleModal from './WholesaleModal';

// Category shortcuts in the navigation bar; the full list is in the mega menu.
const QUICK_CATEGORIES = ['aluminium-products', 'black-base-containers', 'kraft-products', 'eco-friendly-products', 'clear-containers'];

const MAIN_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'Shop all', to: '/shop' },
];

const MOBILE_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'Shop all products', to: '/shop' },
  { label: 'About us', to: '/about' },
  { label: 'Contact', to: '/contact' },
  { label: 'Wholesale enquiry', to: '/contact?type=wholesale' },
];

function CountBadge({ count }) {
  if (!count) return null;
  return (
    <span className="absolute -right-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red px-1 font-mono text-[10.5px] font-bold text-white ring-2 ring-white">
      {count > 99 ? '99+' : count}
    </span>
  );
}

function MegaMenu({ onClose }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.16 }}
      className="absolute inset-x-0 top-full z-40 border-t border-navy/10 bg-white shadow-panel"
    >
      <div className="shell grid grid-cols-[1fr_300px] gap-8 py-7">
        <div>
          <div className="mb-4 flex items-center justify-between">
            <p className="text-[12px] font-bold uppercase tracking-[0.1em] text-ink/70">All categories</p>
            <Link to="/shop" onClick={onClose} className="group inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-blue hover:text-navy">
              Shop all {products.length} products
              <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" aria-hidden="true" />
            </Link>
          </div>
          <ul className="grid grid-cols-3 gap-1 xl:grid-cols-4">
            {categoriesBySize.map((category) => (
              <li key={category.handle}>
                <Link
                  to={`/category/${category.handle}`}
                  onClick={onClose}
                  className="group/item flex items-center gap-3 rounded-md p-2 transition-colors duration-150 hover:bg-mist"
                >
                  <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-md border border-navy/8 bg-white">
                    <img src={imageUrl(category.image, 120)} alt="" width="48" height="48" loading="lazy" className="size-full object-contain p-1 photo-clean" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold text-navy group-hover/item:text-blue">{category.name}</span>
                    <span className="block text-[12px] text-ink/70">{category.products_count} products</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <Link to="/contact?type=wholesale" onClick={onClose} className="group/promo flex flex-col justify-between overflow-hidden rounded-md bg-navy p-6 text-white">
          <div>
            <p className="text-[12px] font-bold uppercase tracking-[0.1em] text-white/70">Wholesale</p>
            <p className="mt-2 text-[22px] font-extrabold leading-tight tracking-[-0.02em] text-white">Buying by the carton?</p>
            <p className="mt-2 text-[14px] leading-relaxed text-white/75">Send us your list and quantities and we’ll quote your business.</p>
          </div>
          <div className="mt-5 flex items-end justify-between">
            <span className="inline-flex h-10 items-center gap-2 rounded-md bg-white px-4 text-[13.5px] font-bold text-navy transition-colors group-hover/promo:bg-mist">
              Get a quote <ArrowRight size={15} aria-hidden="true" />
            </span>
            <img src={imageUrl(getCategory('aluminium-products')?.image, 200)} alt="" width="88" height="88" loading="lazy" className="size-22 rounded-md bg-white object-contain p-1.5" />
          </div>
        </Link>
      </div>
    </motion.div>
  );
}

function MobileMenu({ onClose, onWholesale }) {
  const [showCategories, setShowCategories] = useState(false);
  const panel = useDialog(onClose);
  const signedIn = Boolean(useAuth().user);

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
        transition={{ type: 'tween', duration: 0.26 }}
      >
        <div className="flex h-16 items-center justify-between border-b border-navy/10 px-4">
          <img src="/logo-original.png" width="303" height="72" alt="Ideal Pack" className="h-8 w-auto" />
          <button type="button" onClick={onClose} className="grid size-11 place-items-center rounded-md text-navy hover:bg-mist" aria-label="Close menu">
            <X size={22} />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto p-3" aria-label="Mobile">
          {MOBILE_LINKS.slice(0, 2).map((item) => (
            <Link key={item.to} to={item.to} className="block rounded-md px-3 py-3 text-[16px] font-semibold text-navy hover:bg-mist">
              {item.label}
            </Link>
          ))}
          <button
            type="button"
            onClick={() => setShowCategories((current) => !current)}
            aria-expanded={showCategories}
            className="flex w-full items-center justify-between rounded-md px-3 py-3 text-[16px] font-semibold text-navy hover:bg-mist"
          >
            Categories
            <ChevronDown size={18} className={`transition-transform ${showCategories ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          {showCategories && (
            <div className="mb-1 ml-3 border-l border-navy/12 pl-2">
              {categories.map((category) => (
                <Link key={category.handle} to={`/category/${category.handle}`} className="flex justify-between rounded-md px-3 py-2.5 text-[14.5px] text-navy hover:bg-mist">
                  {category.name}
                  <span className="font-mono text-[12px] text-ink/70">{category.products_count}</span>
                </Link>
              ))}
            </div>
          )}
          {MOBILE_LINKS.slice(2).map((item) => (
            <Link key={item.to} to={item.to} className="block rounded-md px-3 py-3 text-[16px] font-semibold text-navy hover:bg-mist">
              {item.label}
            </Link>
          ))}
          <button
            type="button"
            onClick={onWholesale}
            aria-haspopup="dialog"
            className="mt-2 flex w-full items-center justify-between rounded-md border border-red/30 px-3 py-3 text-[16px] font-bold text-red hover:bg-red hover:text-white"
          >
            Wholesale prices
          </button>
        </nav>
        <div className="grid grid-cols-2 gap-2 border-t border-navy/10 p-3">
          <Link to={signedIn ? '/account' : '/login'} className="flex h-11 items-center justify-center gap-2 rounded-md border border-navy/20 text-sm font-semibold text-navy">
            <User size={16} aria-hidden="true" /> Account
          </Link>
          <Link to="/wishlist" className="flex h-11 items-center justify-center gap-2 rounded-md border border-navy/20 text-sm font-semibold text-navy">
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
  const [wholesaleOpen, setWholesaleOpen] = useState(false);
  const closeWholesale = useCallback(() => setWholesaleOpen(false), []);
  const hover = useRef();
  const mobileOpen = mobileOpenOn === pathname;
  const megaOpen = megaOpenOn === pathname;
  const setMobileOpen = (next) => setMobileOpenOn(next ? pathname : null);
  const setMegaOpen = (next) => setMegaOpenOn(next ? pathname : null);

  const delayMega = (next) => {
    clearTimeout(hover.current);
    hover.current = setTimeout(() => setMegaOpen(next), next ? 150 : 220);
  };

  const firstName = user?.displayName?.split(' ')[0];
  const navLink = ({ isActive }) =>
    `relative flex h-12 items-center px-3 text-[14px] font-semibold transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:bg-blue after:transition-transform ${
      isActive ? 'text-blue after:scale-x-100' : 'text-navy after:scale-x-0 hover:text-blue'
    }`;
  const iconButton = 'relative flex items-center gap-2.5 rounded-md text-navy transition-colors hover:text-blue max-lg:size-11 max-lg:justify-center lg:px-2 lg:py-1.5';

  return (
    <>
      <header className="sticky top-0 z-40 bg-white shadow-[0_1px_0_rgb(8_37_77/0.08)]">
        <div className="shell flex h-16 items-center gap-3 lg:h-[76px] lg:gap-8">
          <button type="button" className="-ml-2 grid size-11 place-items-center rounded-md text-navy hover:bg-mist lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <Menu size={23} />
          </button>

          <Link to="/" aria-label="Ideal Pack home" className="shrink-0">
            <img src="/logo-original.png" width="303" height="72" alt="Ideal Pack, ideas for better packing" className="h-8 w-auto lg:h-11" />
          </Link>

          <SearchBox size="lg" className="hidden max-w-[680px] flex-1 lg:block" />

          <div className="ml-auto flex items-center gap-0.5 lg:gap-3">
            <Link to={user ? '/account' : '/login'} className={`${iconButton} max-lg:hidden`}>
              <User size={22} aria-hidden="true" />
              <span className="sr-only xl:hidden">Account</span>
              <span className="hidden text-left leading-tight xl:block">
                <span className="block text-[11.5px] text-ink/70">{firstName ? `Hello, ${firstName}` : 'Sign in'}</span>
                <span className="block text-[13.5px] font-bold">Account</span>
              </span>
            </Link>
            <Link to="/wishlist" className={iconButton}>
              <span className="relative">
                <Heart size={22} aria-hidden="true" />
                <CountBadge count={wishlistCount} />
              </span>
              <span className="sr-only xl:hidden">Wishlist</span>
              <span className="hidden text-left leading-tight xl:block">
                <span className="block text-[11.5px] text-ink/70">Saved</span>
                <span className="block text-[13.5px] font-bold">Wishlist</span>
              </span>
            </Link>
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="relative flex items-center gap-3 rounded-md text-white max-lg:size-11 max-lg:justify-center lg:h-12 lg:bg-blue lg:pl-3.5 lg:pr-4 lg:transition-colors lg:hover:bg-navy"
            >
              <span className="relative">
                <ShoppingBag size={22} className="max-lg:text-navy" aria-hidden="true" />
                <CountBadge count={totalItems} />
              </span>
              <span className="sr-only lg:hidden">Cart</span>
              <span className="hidden text-left leading-tight lg:block">
                <span className="block text-[11.5px] text-white/80">My cart</span>
                <span className="block font-mono text-[14px] font-bold">{formatAED(subtotal)}</span>
              </span>
            </button>
          </div>
        </div>

        <div className="shell pb-3 lg:hidden">
          <SearchBox />
        </div>

        <div className="relative hidden border-t border-navy/8 lg:block" onMouseLeave={() => delayMega(false)}>
          <nav className="shell flex items-center justify-between" aria-label="Main">
            <div className="flex items-center">
              <button
                type="button"
                onMouseEnter={() => delayMega(true)}
                onClick={() => setMegaOpen(!megaOpen)}
                aria-expanded={megaOpen}
                aria-haspopup="true"
                className={`mr-3 flex h-12 items-center gap-2 whitespace-nowrap px-4 text-[14px] font-bold text-white transition-colors ${megaOpen ? 'bg-navy' : 'bg-blue hover:bg-navy'}`}
              >
                <LayoutGrid size={17} aria-hidden="true" />
                All categories
                <ChevronDown size={15} className={`transition-transform ${megaOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
              {MAIN_LINKS.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.to === '/'} className={navLink} onMouseEnter={() => delayMega(false)}>
                  {item.label}
                </NavLink>
              ))}
              {QUICK_CATEGORIES.map((handle, index) => {
                const category = getCategory(handle);
                return category ? (
                  <NavLink key={handle} to={`/category/${handle}`} className={(state) => `${navLink(state)} ${index > 2 ? 'max-[1399px]:hidden' : ''}`} onMouseEnter={() => delayMega(false)}>
                    {category.name.replace(/ Products$/, '')}
                  </NavLink>
                ) : null;
              })}
            </div>
            <div className="flex items-center" onMouseEnter={() => delayMega(false)}>
              <NavLink to="/about" className={navLink}>About</NavLink>
              <NavLink to="/contact" end className={navLink}>Contact</NavLink>
              <button
                type="button"
                onClick={() => setWholesaleOpen(true)}
                aria-haspopup="dialog"
                className="ml-2 flex h-8 items-center gap-2 whitespace-nowrap rounded-md border border-red/30 px-3 text-[13px] font-bold text-red transition-colors hover:bg-red hover:text-white"
              >
                Wholesale prices
              </button>
            </div>
          </nav>
          <AnimatePresence>{megaOpen && <MegaMenu onClose={() => setMegaOpen(false)} />}</AnimatePresence>
        </div>
      </header>

      <AnimatePresence>
        {mobileOpen && (
          <MobileMenu
            onClose={() => setMobileOpen(false)}
            onWholesale={() => {
              setMobileOpen(false);
              setWholesaleOpen(true);
            }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>{wholesaleOpen && <WholesaleModal onClose={closeWholesale} />}</AnimatePresence>
    </>
  );
}
