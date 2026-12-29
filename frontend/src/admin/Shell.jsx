// The dashboard frame: a white top bar with the logo, the main sections (with dropdowns for
// sections that hold several pages), notifications and the profile menu; a row of tabs for
// the pages inside the current section; and a slide-in menu on phones and tablets.
import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart3, Bell, Boxes, ChevronDown, CreditCard, ExternalLink, FolderTree, Image, Inbox, LayoutDashboard, LogOut, Megaphone, Menu,
  Package, Percent, Settings, ShoppingCart, Store, Truck, Users, Warehouse, X,
} from 'lucide-react';
import { useAuth } from '../context/auth';
import { cx, useDismiss } from './hooks';
import { AButton, Skeleton } from './ui';
import { useAdminData, useSession } from './useSession';

// Sections of the top bar and the pages in each, with the permission each page needs
// (Firestore's rules enforce the same roles).
const SECTIONS = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, items: [{ to: '/admin', label: 'Overview', icon: LayoutDashboard, permission: 'dashboard.view', end: true }] },
  {
    key: 'products', label: 'Products', icon: Package, items: [
      { to: '/admin/retail-products', label: 'Retail products', text: 'Prices, images and stock for the store', icon: Package, permission: 'products.read' },
      { to: '/admin/wholesale-products', label: 'Wholesale products', text: 'Bulk packs, tiers and MOQ', icon: Warehouse, permission: 'products.read' },
      { to: '/admin/categories', label: 'Categories', text: 'How products are grouped', icon: FolderTree, permission: 'products.read' },
      { to: '/admin/inventory', label: 'Inventory', text: 'Stock levels and movements', icon: Boxes, permission: 'inventory.read' },
    ],
  },
  {
    key: 'orders', label: 'Orders', icon: ShoppingCart, items: [
      { to: '/admin/orders', label: 'Orders', text: 'Every order and its status', icon: ShoppingCart, permission: 'orders.read' },
      { to: '/admin/payments', label: 'Payments', text: 'Paid, pending, failed and refunds', icon: CreditCard, permission: 'orders.read' },
      { to: '/admin/shipping', label: 'Shipping', text: 'Deliveries and tracking', icon: Truck, permission: 'orders.read' },
    ],
  },
  {
    key: 'customers', label: 'Customers', icon: Users, items: [
      { to: '/admin/customers', label: 'Customers', text: 'Profiles, orders and spending', icon: Users, permission: 'customers.read' },
      { to: '/admin/wholesale', label: 'Wholesale applications', text: 'Approve or reject business accounts', icon: Store, permission: 'customers.read' },
      { to: '/admin/enquiries', label: 'Enquiries', text: 'Contact and wholesale requests', icon: Inbox, permission: 'enquiries.read' },
    ],
  },
  { key: 'analytics', label: 'Analytics', icon: BarChart3, items: [{ to: '/admin/reports', label: 'Reports', text: 'Sales, products and exports', icon: BarChart3, permission: 'reports.view' }] },
  {
    key: 'marketing', label: 'Marketing', icon: Megaphone, items: [
      { to: '/admin/offers', label: 'Offers & coupons', text: 'Discount codes', icon: Percent, permission: 'offers.read' },
      { to: '/admin/banners', label: 'Banners & homepage', text: 'What the store shows first', icon: Image, permission: 'content.write' },
    ],
  },
  { key: 'settings', label: 'Settings', icon: Settings, items: [{ to: '/admin/settings', label: 'Settings', text: 'Store, payments, team and profile', icon: Settings, permission: 'settings.read' }] },
];

const isActive = (item, pathname) => (item.end ? pathname === item.to : pathname === item.to || pathname.startsWith(`${item.to}/`));

/** The sections this person can open, each with only the pages their role allows. */
function useSections() {
  const { can } = useSession();
  return SECTIONS.map((section) => ({ ...section, items: section.items.filter((item) => can(item.permission)) })).filter((section) => section.items.length);
}

// ---- Top bar pieces -----------------------------------------------------------------------

function SectionMenu({ section, active }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const timer = useRef();
  const { pathname } = useLocation();
  const single = section.items.length === 1;
  const base = cx(
    'relative flex h-16 items-center gap-1.5 px-2.5 text-[13.5px] font-semibold transition-colors 2xl:px-3.5',
    'after:absolute after:inset-x-3 after:bottom-0 after:h-[2.5px] after:rounded-t-full after:transition-colors',
    active ? 'text-navy after:bg-navy' : 'text-ink/65 after:bg-transparent hover:text-ink',
  );
  if (single) {
    return (
      <NavLink to={section.items[0].to} end={section.items[0].end} className={base}>
        <section.icon size={16} aria-hidden="true" /> {section.label}
      </NavLink>
    );
  }
  // Opens on hover (with a short delay so it doesn't flicker) and on click or keyboard.
  const show = () => { clearTimeout(timer.current); setOpen(true); };
  const hide = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), 120); };
  return (
    <div ref={ref} className="relative" onMouseEnter={show} onMouseLeave={hide}>
      <button type="button" className={base} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}>
        <section.icon size={16} aria-hidden="true" /> {section.label}
        <ChevronDown size={14} className={cx('transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className="absolute left-0 top-[calc(100%-6px)] z-50 w-72 rounded-xl border border-line/80 bg-white p-1.5 shadow-[0_16px_40px_-12px_rgb(0_35_77/0.25)]"
          >
            {section.items.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                role="menuitem"
                onClick={() => setOpen(false)}
                className={cx('flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors', isActive(item, pathname) ? 'bg-sky/70' : 'hover:bg-mist')}
              >
                <span className={cx('mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg', isActive(item, pathname) ? 'bg-navy text-white' : 'bg-mist text-navy')}><item.icon size={16} aria-hidden="true" /></span>
                <span className="min-w-0">
                  <span className="block text-[13.5px] font-semibold text-ink">{item.label}</span>
                  {item.text && <span className="block text-[12px] text-ink/65">{item.text}</span>}
                </span>
              </Link>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const { data } = useAdminData('/notifications');
  const ref = useDismiss(open, () => setOpen(false));
  const items = data ?? [];
  return (
    <div ref={ref} className="relative">
      <AButton variant="ghost" size="icon" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Notifications${items.length ? `, ${items.length}` : ''}`} className="relative rounded-full">
        <Bell size={18} />
        {items.length > 0 && <span className="absolute right-2 top-2 size-2 rounded-full bg-red ring-2 ring-white" aria-hidden="true" />}
      </AButton>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-xl border border-line/80 bg-white shadow-[0_16px_40px_-12px_rgb(0_35_77/0.25)]">
          <p className="border-b border-line/70 px-4 py-3 text-[13px] font-semibold text-ink">Notifications</p>
          {items.length ? (
            <ul className="divide-y divide-line/70">
              {items.map((item) => (
                <li key={item.id}>
                  <Link to={item.to} onClick={() => setOpen(false)} className="flex items-start gap-3 px-4 py-3 text-[13px] text-ink hover:bg-mist">
                    <span className={cx('mt-1.5 size-2 shrink-0 rounded-full', item.tone === 'danger' ? 'bg-red' : item.tone === 'warning' ? 'bg-[#f2a600]' : 'bg-blue')} aria-hidden="true" />
                    {item.text}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-7 text-center text-[13px] text-ink/65">You’re all caught up.</p>
          )}
        </div>
      )}
    </div>
  );
}

/** Signs out of Firebase and returns to the login page. */
function useLogout() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const logout = async () => {
    setBusy(true);
    try {
      await signOut();
      navigate('/admin/login', { replace: true });
    } finally {
      setBusy(false);
    }
  };
  return { logout, busy };
}

function ProfileMenu() {
  const { staff } = useSession();
  const { logout, busy } = useLogout();
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const initials = (staff?.name || staff?.email || '?').slice(0, 2).toUpperCase();
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu" className="flex items-center gap-2.5 rounded-full border border-line/80 py-1 pl-1 pr-2.5 transition-colors hover:border-navy/25 hover:bg-mist/60">
        <span className="grid size-8 place-items-center rounded-full bg-navy text-[12px] font-bold text-white">{initials}</span>
        <span className="hidden text-left leading-tight 2xl:block">
          <span className="block max-w-36 truncate text-[12.5px] font-semibold text-ink">{staff?.name || staff?.email}</span>
          <span className="block text-[11px] text-ink/65">{staff?.roleName}</span>
        </span>
        <ChevronDown size={14} className="text-ink/40" aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-xl border border-line/80 bg-white p-1.5 shadow-[0_16px_40px_-12px_rgb(0_35_77/0.25)]">
          <div className="px-3 py-2.5">
            <p className="truncate text-[13px] font-semibold text-ink">{staff?.email}</p>
            <p className="text-[12px] text-ink/65">{staff?.roleName}</p>
          </div>
          <div className="my-1 h-px bg-line/70" />
          <Link to="/admin/settings" onClick={() => setOpen(false)} className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-ink hover:bg-mist"><Settings size={15} aria-hidden="true" /> Settings and profile</Link>
          <a href="/" target="_blank" rel="noreferrer" className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-ink hover:bg-mist">
            <Store size={15} aria-hidden="true" /> View store <ExternalLink size={12} className="ml-auto text-ink/40" aria-hidden="true" />
          </a>
          <div className="my-1 h-px bg-line/70" />
          <button type="button" role="menuitem" onClick={logout} disabled={busy} className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-semibold text-red hover:bg-[#fdeef0]">
            <LogOut size={15} aria-hidden="true" /> {busy ? 'Logging out…' : 'Log out'}
          </button>
        </div>
      )}
    </div>
  );
}

function MobileMenu({ sections, onClose }) {
  const { pathname } = useLocation();
  const { logout, busy } = useLogout();
  return (
    <motion.div className="fixed inset-0 z-50 bg-navy/40 backdrop-blur-[2px] xl:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <motion.aside
        initial={{ x: '-100%' }}
        animate={{ x: 0 }}
        exit={{ x: '-100%' }}
        transition={{ type: 'tween', duration: 0.2 }}
        className="flex h-full w-80 max-w-[86vw] flex-col bg-white shadow-[0_20px_50px_-20px_rgb(0_35_77/0.35)]"
        aria-label="Admin menu"
      >
        <div className="flex h-16 items-center justify-between border-b border-line/70 px-4">
          <img src="/logo-original.png" width="303" height="72" alt="Ideal Pack" className="h-7 w-auto" />
          <AButton variant="ghost" size="icon" onClick={onClose} aria-label="Close menu"><X size={19} /></AButton>
        </div>
        <nav className="no-scrollbar flex-1 overflow-y-auto px-3 py-3">
          {sections.map((section) => (
            <div key={section.key} className="mb-3">
              <p className="px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink/65">{section.label}</p>
              {section.items.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} onClick={onClose} className={cx('flex h-10 items-center gap-3 rounded-lg px-2.5 text-[13.5px] font-medium transition-colors', isActive(item, pathname) ? 'bg-sky text-navy font-semibold' : 'text-ink/75 hover:bg-mist')}>
                  <item.icon size={17} aria-hidden="true" /> {item.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <button type="button" onClick={logout} disabled={busy} className="flex h-12 items-center gap-2.5 border-t border-line/70 px-5 text-[13.5px] font-semibold text-red hover:bg-[#fdeef0]">
          <LogOut size={17} aria-hidden="true" /> {busy ? 'Logging out…' : 'Log out'}
        </button>
      </motion.aside>
    </motion.div>
  );
}

// ---- The frame -----------------------------------------------------------------------------

export default function Shell({ children }) {
  const { pathname } = useLocation();
  const sections = useSections();
  const [mobileOpen, setMobileOpen] = useState(false);
  const current = sections.find((section) => section.items.some((item) => isActive(item, pathname)));

  // Close the phone menu whenever the page changes.
  useEffect(() => {
    const close = () => setMobileOpen(false);
    window.addEventListener('popstate', close);
    return () => window.removeEventListener('popstate', close);
  }, []);

  return (
    <div className="admin-app min-h-screen bg-[#f6f7f9] text-ink" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <a href="#admin-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[90] focus:rounded focus:bg-white focus:px-3 focus:py-2">Skip to content</a>

      <header className="sticky top-0 z-40 border-b border-line/80 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
        <div className="mx-auto flex h-16 max-w-[1480px] items-center gap-2 px-3 sm:px-5">
          <AButton variant="ghost" size="icon" className="xl:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu size={20} /></AButton>
          <Link to="/admin" aria-label="Ideal Pack Admin, dashboard" className="mr-2 flex shrink-0 items-center gap-2.5 xl:mr-4">
            <img src="/logo-original.png" width="303" height="72" alt="" className="h-7 w-auto sm:h-8" />
            <span className="hidden rounded-md border border-navy/15 bg-sky px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.08em] text-navy sm:inline">Admin</span>
          </Link>
          <nav aria-label="Admin" className="hidden h-16 items-stretch xl:flex">
            {sections.map((section) => <SectionMenu key={section.key} section={section} active={section === current} />)}
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <a href="/" target="_blank" rel="noreferrer" className="hidden size-9 place-items-center rounded-full text-ink/65 transition-colors hover:bg-mist hover:text-ink md:grid" aria-label="View store" title="View store"><Store size={18} /></a>
            <Notifications />
            <ProfileMenu />
          </div>
        </div>

        {/* Pages inside the current section, as tabs */}
        {current && current.items.length > 1 && (
          <div className="border-t border-line/60 bg-white">
            <div className="no-scrollbar mx-auto flex max-w-[1480px] gap-1 overflow-x-auto px-3 sm:px-5">
              {current.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive: on }) => cx('flex h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-[13px] font-semibold transition-colors', on ? 'border-blue text-navy' : 'border-transparent text-ink/65 hover:text-ink')}
                >
                  <item.icon size={15} aria-hidden="true" /> {item.label}
                </NavLink>
              ))}
            </div>
          </div>
        )}
      </header>

      <AnimatePresence>{mobileOpen && <MobileMenu sections={sections} onClose={() => setMobileOpen(false)} />}</AnimatePresence>

      <main id="admin-main" className="mx-auto max-w-[1480px] px-3 py-5 sm:px-5 lg:py-6">
        <Suspense fallback={<div className="space-y-4"><Skeleton className="h-8 w-56" /><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div><Skeleton className="h-72 w-full" /></div>}>
          <motion.div key={pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: 'easeOut' }}>
            {children}
          </motion.div>
        </Suspense>
      </main>
    </div>
  );
}
