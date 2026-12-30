import { useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ChevronRight, Heart, LayoutGrid, Menu, ShoppingCart, User, X } from 'lucide-react';
import { useAuth } from '../../context/auth';
import { useCart, useWishlist } from '../../context/cart';
import { nav, siteInfo } from '../../data/site';
import { categoriesBySize, formatAED, retailProducts } from '../../lib/catalog';
import { useDialog } from '../../lib/useDialog';
import { MegaMenu, MobileCategories } from './CategoryMenu';
import SearchBox from './SearchBox';

function CountBadge({ count }) {
  if (!count) return null;
  return (
    <span className="absolute -right-2 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-red px-1 font-mono text-[10.5px] font-bold text-white ring-2 ring-white">
      {count > 99 ? '99+' : count}
    </span>
  );
}

function MobileMenu({ onClose }) {
  // 'main' is the menu; 'categories' slides in the category drawer.
  const [view, setView] = useState('main');
  const returning = useRef(false);
  const panel = useDialog(onClose);
  const { user: signedInUser, account: signedInAccount } = useAuth();
  const signedIn = Boolean(signedInUser);
  // Wholesale accounts have their own dashboard.
  const home = signedInAccount.type === 'wholesale' ? '/wholesale/dashboard' : '/account';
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
        className="fixed inset-y-0 left-0 z-50 flex w-[86vw] max-w-sm flex-col overflow-hidden bg-white"
        initial={{ x: '-100%' }}
        animate={{ x: 0 }}
        exit={{ x: '-100%' }}
        transition={{ type: 'tween', duration: 0.24 }}
      >
        <AnimatePresence mode="wait" initial={false}>
          {view === 'categories' ? (
            <motion.div key="categories" className="h-full" initial={{ x: 48, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 48, opacity: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }}>
              <MobileCategories
                onBack={() => {
                  returning.current = true;
                  setView('main');
                }}
                onClose={onClose}
              />
            </motion.div>
          ) : (
            <motion.div key="main" className="flex h-full flex-col" initial={{ x: -48, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -48, opacity: 0 }} transition={{ duration: 0.18, ease: 'easeOut' }}>
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
          <img src={siteInfo.logoUrl || '/logo-original.png'} width="303" height="72" alt="Ideal Pack" className="h-7 w-auto" />
          <button type="button" onClick={onClose} className="-mr-2 grid size-11 place-items-center rounded-md text-navy hover:bg-mist" aria-label="Close menu">
            <X size={22} />
          </button>
        </div>
        <nav className="min-h-0 flex-1 overflow-y-auto p-3" aria-label="Mobile">
          <button
            type="button"
            // Coming back from the categories screen puts focus back here.
            ref={(node) => {
              if (node && returning.current) {
                returning.current = false;
                node.focus({ preventScroll: true });
              }
            }}
            onClick={() => setView('categories')}
            className="flex w-full items-center gap-3 rounded-xl bg-navy p-3 text-left text-white transition-colors active:bg-blue"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-white/15"><LayoutGrid size={19} aria-hidden="true" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15.5px] font-bold">All categories</span>
              <span className="block text-[12.5px] text-white/70">{categoriesBySize.length} categories to browse</span>
            </span>
            <ChevronRight size={19} aria-hidden="true" />
          </button>
          <div className="mt-2 divide-y divide-line">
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
        <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-line p-3">
          <Link to={signedIn ? home : '/login'} className="flex h-11 items-center justify-center gap-2 rounded-md border border-line text-sm font-semibold text-navy">
            <User size={16} aria-hidden="true" /> {signedIn ? 'My account' : 'Sign in'}
          </Link>
          <Link to="/wishlist" className="flex h-11 items-center justify-center gap-2 rounded-md border border-line text-sm font-semibold text-navy">
            <Heart size={16} aria-hidden="true" /> Wishlist
          </Link>
        </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.aside>
    </>
  );
}

export default function Header() {
  const { totalItems, subtotal, setIsCartOpen } = useCart();
  const { wishlistCount } = useWishlist();
  const { user, account } = useAuth();
  const { pathname } = useLocation();
  // Each menu remembers the page it was opened on, so navigating closes it.
  const [mobileOpenOn, setMobileOpenOn] = useState(null);
  const [megaOpenOn, setMegaOpenOn] = useState(null);
  const hover = useRef();
  const mobileOpen = mobileOpenOn === pathname;
  const megaOpen = megaOpenOn === pathname;
  const setMobileOpen = (next) => setMobileOpenOn(next ? pathname : null);
  const setMegaOpen = (next) => setMegaOpenOn(next ? pathname : null);

  const megaArea = useRef(null);
  const megaButton = useRef(null);
  const openedAt = useRef(0);
  const [focusFirst, setFocusFirst] = useState(false);

  const delayMega = (next) => {
    clearTimeout(hover.current);
    hover.current = setTimeout(() => {
      if (next && !megaOpen) openedAt.current = Date.now();
      setMegaOpen(next);
    }, next ? 120 : 200);
  };

  const toggleMega = () => {
    clearTimeout(hover.current);
    // A click right after hovering it open shouldn't snap it shut again.
    if (megaOpen && Date.now() - openedAt.current < 600) return;
    setFocusFirst(false);
    openedAt.current = Date.now();
    setMegaOpen(!megaOpen);
  };

  // The signed-in customer's own name: their saved profile, then their account
  // name, then the part of their email before the @. Updates on sign-in and sign-out.
  const rawName = (account.profile?.name || user?.displayName || user?.email?.split('@')[0] || '').trim();
  const firstName = rawName ? rawName.split(/\s+/)[0].replace(/^./, (letter) => letter.toUpperCase()) : '';
  const initial = firstName.charAt(0);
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
            <Link to={user ? (account.type === 'wholesale' ? '/wholesale/dashboard' : '/account') : '/login'} className={iconLink}>
              {user && initial ? (
                <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-[14px] font-bold text-white ring-2 ring-sky lg:size-9 lg:text-[15px]">
                  {initial}
                </span>
              ) : (
                <User size={23} strokeWidth={1.8} aria-hidden="true" />
              )}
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

        <div ref={megaArea} className="relative hidden border-t border-line bg-white lg:block" onMouseLeave={() => delayMega(false)}>
          <nav className="shell flex items-center" aria-label="Main">
            <button
              ref={megaButton}
              type="button"
              onMouseEnter={() => delayMega(true)}
              onClick={toggleMega}
              onKeyDown={(event) => {
                // Down arrow opens the menu and moves into the category list.
                if (event.key !== 'ArrowDown') return;
                event.preventDefault();
                clearTimeout(hover.current);
                setFocusFirst(true);
                setMegaOpen(true);
              }}
              aria-expanded={megaOpen}
              aria-controls="mega-menu"
              aria-haspopup="true"
              className={`group my-1.5 mr-2 flex h-9 shrink-0 items-center gap-2.5 rounded-lg pl-1.5 pr-3 text-[14px] font-bold text-white transition-[background-color,box-shadow] duration-200 xl:mr-4 xl:pr-3.5 ${
                megaOpen ? 'bg-blue shadow-[0_6px_16px_-8px_rgb(0_92_185/0.8)]' : 'bg-navy hover:bg-blue'
              }`}
            >
              <span className="grid size-6.5 place-items-center rounded-md bg-white/15 transition-colors group-hover:bg-white/20">
                <LayoutGrid size={15} aria-hidden="true" />
              </span>
              All Categories
              <motion.span animate={{ rotate: megaOpen ? 180 : 0 }} transition={{ duration: 0.22, ease: 'easeOut' }} className="ml-1 grid">
                <ChevronDown size={16} aria-hidden="true" />
              </motion.span>
            </button>
            <div className="flex min-w-0 items-center" onMouseEnter={() => delayMega(false)}>
              {nav.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.to === '/' || item.to === '/contact'} className={navLink(item.accent)}>
                  {item.label}
                </NavLink>
              ))}
            </div>
            <span className="ml-auto hidden whitespace-nowrap text-[13px] font-medium text-ink/65 2xl:block" onMouseEnter={() => delayMega(false)}>
              {retailProducts.filter((product) => product.in_stock).length} products in stock
            </span>
          </nav>
          <AnimatePresence>
            {megaOpen && (
              <MegaMenu
                onClose={() => setMegaOpen(false)}
                onHoverOut={() => delayMega(false)}
                containerRef={megaArea}
                buttonRef={megaButton}
                focusFirst={focusFirst}
              />
            )}
          </AnimatePresence>
        </div>
      </header>

      <AnimatePresence>{mobileOpen && <MobileMenu onClose={() => setMobileOpen(false)} />}</AnimatePresence>
    </>
  );
}
