import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3, Bell, Boxes, CreditCard, Truck, ChevronRight, ChevronsLeft, ChevronsRight, ExternalLink, FolderTree, Image, Inbox, LayoutDashboard, LogOut, Menu,
  Package, Percent, Settings, ShieldAlert, ShoppingCart, Store, Users, Warehouse, X,
} from 'lucide-react';
import { useAuth } from '../context/auth';
import Toaster from '../components/ui/Toaster';
import AccountId from './AccountId';
import AdminLogin from './pages/Login';
import { AdminSessionProvider } from './session';
import { useAdminData, useSession } from './useSession';
import { AButton, ConfirmProvider, Skeleton } from './ui';
import { cx, useDismiss } from './hooks';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Products = lazy(() => import('./pages/Products'));
const Categories = lazy(() => import('./pages/Categories'));
const Orders = lazy(() => import('./pages/Orders'));
const Inventory = lazy(() => import('./pages/Inventory'));
const Customers = lazy(() => import('./pages/Customers'));
const Banners = lazy(() => import('./pages/Banners'));
const Offers = lazy(() => import('./pages/Offers'));
const Enquiries = lazy(() => import('./pages/Enquiries'));
const Payments = lazy(() => import('./pages/Payments'));
const Shipping = lazy(() => import('./pages/Shipping'));
const Reports = lazy(() => import('./pages/Reports'));
const SettingsPage = lazy(() => import('./pages/Settings'));

// Menu items and the permission each needs (the server enforces the same rules).
const NAV = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, permission: 'dashboard.view', end: true },
  { group: 'Catalogue' },
  { to: '/admin/retail-products', label: 'Retail products', icon: Package, permission: 'products.read' },
  { to: '/admin/wholesale-products', label: 'Wholesale products', icon: Warehouse, permission: 'products.read' },
  { to: '/admin/categories', label: 'Categories', icon: FolderTree, permission: 'products.read' },
  { to: '/admin/inventory', label: 'Inventory', icon: Boxes, permission: 'inventory.read' },
  { group: 'Sales' },
  { to: '/admin/orders', label: 'Orders', icon: ShoppingCart, permission: 'orders.read' },
  { to: '/admin/payments', label: 'Payments', icon: CreditCard, permission: 'orders.read' },
  { to: '/admin/shipping', label: 'Shipping', icon: Truck, permission: 'orders.read' },
  { to: '/admin/customers', label: 'Customers', icon: Users, permission: 'customers.read' },
  { to: '/admin/enquiries', label: 'Enquiries', icon: Inbox, permission: 'enquiries.read' },
  { to: '/admin/offers', label: 'Offers & coupons', icon: Percent, permission: 'offers.read' },
  { group: 'Store' },
  { to: '/admin/banners', label: 'Banners & homepage', icon: Image, permission: 'content.write' },
  { to: '/admin/reports', label: 'Reports', icon: BarChart3, permission: 'reports.view' },
  { to: '/admin/settings', label: 'Settings', icon: Settings, permission: 'settings.read' },
];

const TITLES = Object.fromEntries(NAV.filter((item) => item.to).map((item) => [item.to, item.label]));

// The dashboard uses Inter (the store itself uses Plus Jakarta Sans).
function useInterFont() {
  useEffect(() => {
    if (document.getElementById('admin-font')) return;
    const link = Object.assign(document.createElement('link'), { id: 'admin-font', rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400..700&display=swap' });
    document.head.append(link);
  }, []);
}

function SidebarNav({ collapsed, onNavigate }) {
  const { can } = useSession();
  const items = NAV.filter((item) => item.group || can(item.permission));
  return (
    // Item heights follow the screen height, so the whole menu fits without scrolling
    // (it only scrolls on very short screens).
    <nav aria-label="Admin" className="no-scrollbar flex-1 overflow-y-auto overscroll-contain px-2 py-2">
      {items.map((item, index) =>
        item.group ? (
          // A group label only when an item of that group follows.
          items[index + 1] && !items[index + 1].group ? (
            <p key={item.group} className={cx('px-3 pb-0.5 pt-[clamp(4px,1.4vh,14px)] text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/40', collapsed && 'sr-only')}>{item.group}</p>
          ) : null
        ) : (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            className={({ isActive }) =>
              cx('mb-px flex h-[clamp(28px,calc((100dvh-234px)/17),38px)] items-center gap-3 rounded-md px-3 text-[14px] font-medium transition-colors', isActive ? 'bg-white/12 text-white' : 'text-white/70 hover:bg-white/8 hover:text-white', collapsed && 'justify-center px-0')
            }
          >
            <item.icon size={18} className="shrink-0" aria-hidden="true" />
            <span className={collapsed ? 'sr-only' : 'truncate'}>{item.label}</span>
          </NavLink>
        ),
      )}
    </nav>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const { data } = useAdminData('/notifications');
  const ref = useDismiss(open, () => setOpen(false));
  const items = data ?? [];
  return (
    <div ref={ref} className="relative">
      <AButton variant="ghost" size="icon" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Notifications${items.length ? `, ${items.length}` : ''}`} className="relative">
        <Bell size={19} />
        {items.length > 0 && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-red ring-2 ring-white" aria-hidden="true" />}
      </AButton>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-lg border border-line bg-white shadow-panel">
          <p className="border-b border-line px-4 py-2.5 text-[13px] font-bold text-ink">Notifications</p>
          {items.length ? (
            <ul className="divide-y divide-line">
              {items.map((item) => (
                <li key={item.id}>
                  <Link to={item.to} onClick={() => setOpen(false)} className="flex items-start gap-3 px-4 py-3 text-[13.5px] text-ink hover:bg-mist">
                    <span className={cx('mt-1.5 size-2 shrink-0 rounded-full', item.tone === 'danger' ? 'bg-red' : item.tone === 'warning' ? 'bg-[#f2a600]' : 'bg-blue')} aria-hidden="true" />
                    {item.text}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-6 text-center text-[13.5px] text-ink/55">You’re all caught up.</p>
          )}
        </div>
      )}
    </div>
  );
}

function ProfileMenu() {
  const { staff } = useSession();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const initials = (staff?.name || staff?.email || '?').slice(0, 2).toUpperCase();
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex items-center gap-2 rounded-md p-1 pr-2 hover:bg-mist">
        <span className="grid size-8 place-items-center rounded-full bg-brand text-[12px] font-bold text-white">{initials}</span>
        <span className="hidden text-left leading-tight md:block">
          <span className="block max-w-40 truncate text-[13px] font-semibold text-ink">{staff?.name || staff?.email}</span>
          <span className="block text-[11.5px] text-ink/55">{staff?.roleName}</span>
        </span>
      </button>
      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-lg border border-line bg-white py-1 shadow-panel">
          <p className="truncate border-b border-line px-4 py-2.5 text-[12.5px] text-ink/60">{staff?.email}</p>
          <a href="/" target="_blank" rel="noreferrer" className="flex items-center gap-2.5 px-4 py-2.5 text-[13.5px] text-ink hover:bg-mist">
            <Store size={16} aria-hidden="true" /> View store <ExternalLink size={13} className="ml-auto text-ink/40" aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={async () => {
              await signOut();
              navigate('/admin/login', { replace: true });
            }}
            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-[13.5px] text-red hover:bg-mist"
          >
            <LogOut size={16} aria-hidden="true" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

/** Signs out of Firebase and returns to the login page. */
function LogoutButton({ collapsed }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await signOut();
          navigate('/admin/login', { replace: true });
        } finally {
          setBusy(false);
        }
      }}
      title={collapsed ? 'Log out' : undefined}
      aria-label="Log out"
      className={cx('flex h-11 shrink-0 items-center gap-2.5 border-t border-white/10 px-5 text-[13.5px] font-semibold text-[#ff9ea6] transition-colors hover:bg-red/15 hover:text-white disabled:opacity-60', collapsed && 'justify-center px-0')}
    >
      <LogOut size={17} aria-hidden="true" />
      {!collapsed && (busy ? 'Logging out…' : 'Log out')}
    </button>
  );
}

function Shell({ children }) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('admin_sidebar') === 'collapsed');
  const [mobileOpen, setMobileOpen] = useState(false);
  const title = TITLES[pathname] ?? 'Admin';

  useEffect(() => {
    localStorage.setItem('admin_sidebar', collapsed ? 'collapsed' : 'open');
  }, [collapsed]);

  const brand = (
    <Link to="/admin" aria-label="Ideal Pack Admin, dashboard" className="flex h-14 shrink-0 items-center gap-2.5 overflow-hidden border-b border-white/10 px-4">
      {collapsed ? (
        <img src="/logo-white.png" width="303" height="72" alt="" className="h-6 w-[30px] max-w-none object-cover object-left" />
      ) : (
        <>
          <img src="/logo-white.png" width="303" height="72" alt="" className="h-7 w-auto" />
          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white/70">Admin</span>
        </>
      )}
    </Link>
  );

  return (
    <div className="admin-app min-h-screen bg-mist text-ink" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <a href="#admin-main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[90] focus:rounded focus:bg-white focus:px-3 focus:py-2">Skip to content</a>

      <aside className={cx('on-dark fixed inset-y-0 left-0 z-40 hidden flex-col bg-navy transition-[width] duration-200 lg:flex', collapsed ? 'w-[68px]' : 'w-60')}>
        {brand}
        <SidebarNav collapsed={collapsed} />
        <LogoutButton collapsed={collapsed} />
        <button type="button" onClick={() => setCollapsed(!collapsed)} className="flex h-11 items-center gap-2 border-t border-white/10 px-5 text-[13px] text-white/60 hover:text-white" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          {collapsed ? <ChevronsRight size={17} /> : <><ChevronsLeft size={17} /> Collapse</>}
        </button>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 bg-navy/50 lg:hidden" onMouseDown={(event) => event.target === event.currentTarget && setMobileOpen(false)}>
          <aside className="on-dark flex h-full w-72 max-w-[85vw] flex-col bg-navy">
            <div className="flex items-center justify-between pr-2">
              {brand}
              <AButton variant="ghost" size="icon" className="text-white hover:bg-white/10" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X size={19} /></AButton>
            </div>
            <SidebarNav onNavigate={() => setMobileOpen(false)} />
            <LogoutButton />
          </aside>
        </div>
      )}

      <div className={cx('transition-[padding] duration-200', collapsed ? 'lg:pl-[68px]' : 'lg:pl-60')}>
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-white/95 px-3 backdrop-blur sm:px-5">
          <AButton variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu size={20} /></AButton>
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-[13.5px]">
            <Link to="/admin" className="hidden text-ink/55 hover:text-ink sm:inline">Admin</Link>
            {pathname !== '/admin' && (
              <>
                <ChevronRight size={14} className="hidden text-ink/35 sm:block" aria-hidden="true" />
                <span className="truncate font-semibold text-ink">{title}</span>
              </>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <Notifications />
            <ProfileMenu />
          </div>
        </header>
        <main id="admin-main" className="mx-auto max-w-[1500px] p-3 sm:p-5 lg:p-6">
          <Suspense fallback={<div className="space-y-4"><Skeleton className="h-8 w-56" /><Skeleton className="h-64 w-full" /></div>}>{children}</Suspense>
        </main>
      </div>
      <Toaster />
    </div>
  );
}

function Guard({ permission, children }) {
  const { can } = useSession();
  if (can(permission)) return children;
  return (
    <div className="mx-auto max-w-md rounded-lg border border-line bg-white p-8 text-center">
      <ShieldAlert size={28} className="mx-auto text-ink/40" aria-hidden="true" />
      <h1 className="mt-3 font-sans text-[18px] font-bold tracking-normal">You don’t have access to this page</h1>
      <p className="mt-1 text-[14px] text-ink/60">Ask an admin to change your role if you need it.</p>
      <AButton to="/admin" className="mt-4">Back to dashboard</AButton>
    </div>
  );
}

function Protected() {
  const { status, error, user } = useSession();
  const { signOut } = useAuth();
  const { pathname } = useLocation();

  if (status === 'loading') {
    return <div className="grid min-h-screen place-items-center bg-mist" aria-busy="true"><Skeleton className="h-10 w-48" /></div>;
  }
  if (status === 'signed-out') return <Navigate to="/admin/login" replace state={{ from: pathname }} />;
  if (status !== 'ready') {
    return (
      <div className="grid min-h-screen place-items-center bg-mist p-4">
        <div className="w-full max-w-md rounded-xl border border-line bg-white p-8 text-center shadow-card">
          <ShieldAlert size={30} className="mx-auto text-red" aria-hidden="true" />
          <h1 className="mt-3 font-sans text-[19px] font-bold tracking-normal">{status === 'denied' ? 'This account isn’t an admin' : 'We couldn’t reach the admin service'}</h1>
          <p className="mt-2 text-[14px] text-ink/65">{status === 'denied' ? 'Admin access is given by an admin in Settings → Team. Send them this account ID:' : error}</p>
          {status === 'denied' && <AccountId uid={user?.uid} />}
          <div className="mt-5 flex justify-center gap-2">
            <AButton variant="secondary" onClick={() => signOut()}>Sign out</AButton>
            <AButton to="/">Go to the store</AButton>
          </div>
        </div>
      </div>
    );
  }

  const page = (permission, element) => <Guard permission={permission}>{element}</Guard>;
  return (
    <Shell>
      <Routes>
        <Route index element={page('dashboard.view', <Dashboard />)} />
        <Route path="retail-products" element={page('products.read', <Products key="retail" channel="retail" />)} />
        <Route path="wholesale-products" element={page('products.read', <Products key="wholesale" channel="wholesale" />)} />
        <Route path="categories" element={page('products.read', <Categories />)} />
        <Route path="orders" element={page('orders.read', <Orders />)} />
        <Route path="payments" element={page('orders.read', <Payments />)} />
        <Route path="shipping" element={page('orders.read', <Shipping />)} />
        <Route path="inventory" element={page('inventory.read', <Inventory />)} />
        <Route path="customers" element={page('customers.read', <Customers />)} />
        <Route path="banners" element={page('content.write', <Banners />)} />
        <Route path="offers" element={page('offers.read', <Offers />)} />
        <Route path="enquiries" element={page('enquiries.read', <Enquiries />)} />
        <Route path="reports" element={page('reports.view', <Reports />)} />
        <Route path="settings" element={page('settings.read', <SettingsPage />)} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </Shell>
  );
}

export default function AdminApp() {
  useInterFont();
  useEffect(() => {
    // The dashboard is private: keep it out of search engines.
    const meta = Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex, nofollow' });
    document.head.append(meta);
    document.title = 'Admin · Ideal Pack';
    return () => meta.remove();
  }, []);

  return (
    <AdminSessionProvider>
      <ConfirmProvider>
        <Routes>
          <Route path="login" element={<AdminLogin />} />
          <Route path="*" element={<Protected />} />
        </Routes>
      </ConfirmProvider>
    </AdminSessionProvider>
  );
}
