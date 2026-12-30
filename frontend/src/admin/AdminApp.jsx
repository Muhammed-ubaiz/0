import { lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/auth';
import AccountId from './AccountId';
import AdminLogin from './pages/Login';
import { AdminSessionProvider } from './session';
import { StaffAuthProvider } from './staffAuth';
import Shell from './Shell';
import { useSession } from './useSession';
import { AButton, Skeleton } from './ui';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Products = lazy(() => import('./pages/Products'));
const Categories = lazy(() => import('./pages/Categories'));
const Orders = lazy(() => import('./pages/Orders'));
const Inventory = lazy(() => import('./pages/Inventory'));
const Customers = lazy(() => import('./pages/Customers'));
const WholesaleApplications = lazy(() => import('./pages/WholesaleApplications'));
const Banners = lazy(() => import('./pages/Banners'));
const Offers = lazy(() => import('./pages/Offers'));
const Enquiries = lazy(() => import('./pages/Enquiries'));
const Payments = lazy(() => import('./pages/Payments'));
const Shipping = lazy(() => import('./pages/Shipping'));
const Reports = lazy(() => import('./pages/Reports'));
const SettingsPage = lazy(() => import('./pages/Settings'));

// The dashboard uses Inter (the store itself uses Plus Jakarta Sans).
function useInterFont() {
  useEffect(() => {
    if (document.getElementById('admin-font')) return;
    const link = Object.assign(document.createElement('link'), { id: 'admin-font', rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@400..700&display=swap' });
    document.head.append(link);
  }, []);
}

function Guard({ permission, children }) {
  const { can } = useSession();
  if (can(permission)) return children;
  return (
    <div className="mx-auto max-w-md rounded-lg border border-line bg-white p-8 text-center">
      <ShieldAlert size={28} className="mx-auto text-ink/40" aria-hidden="true" />
      <h1 className="mt-3 font-sans text-[18px] font-bold tracking-normal">You don’t have access to this page</h1>
      <p className="mt-1 text-[14px] text-ink/65">Ask an admin to change your role if you need it.</p>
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
        <Route path="wholesale" element={page('customers.read', <WholesaleApplications />)} />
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
    // Staff sign-in, separate from the store's customer sign-in (staffAuth.jsx).
    <StaffAuthProvider>
      <AdminSessionProvider>
        <Routes>
          <Route path="login" element={<AdminLogin />} />
          <Route path="*" element={<Protected />} />
        </Routes>
      </AdminSessionProvider>
    </StaffAuthProvider>
  );
}
