import { useCallback, useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { BadgeCheck, Clock, Heart, LayoutDashboard, LifeBuoy, Loader2, LogOut, MapPin, Package, RefreshCw, ShoppingBag, ShoppingCart, Store, User } from 'lucide-react';
import AccountAddresses from '../components/account/AccountAddresses';
import AccountOrders from '../components/account/AccountOrders';
import { AccountCart, AccountHelp, AccountOverview, AccountWishlist } from '../components/account/AccountPanels';
import { initialsOf } from '../components/account/orderInfo';
import AccountPassword from '../components/account/AccountPassword';
import AccountProfile from '../components/account/AccountProfile';
import AccountWholesale from '../components/account/AccountWholesale';
import Button from '../components/ui/Button';
import { Breadcrumbs } from '../components/ui/PageIntro';
import Seo from '../components/ui/Seo';
import { useAuth } from '../context/auth';
import { useCart, useWishlist } from '../context/cart';
import { toast } from '../lib/alert';
import { safeReturn } from '../lib/session';

const TABS = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard, title: 'Account overview', intro: 'Your details, your orders at a glance and shortcuts.' },
  { key: 'orders', label: 'My orders', short: 'Orders', icon: Package, title: 'My orders', intro: 'Every order placed on this account, with its status, payment and tracking.' },
  { key: 'profile', label: 'Profile & password', short: 'Profile', icon: User, title: 'Profile and password', intro: 'Your name and phone number for orders and delivery, and how you sign in.' },
  { key: 'addresses', label: 'Addresses', icon: MapPin, title: 'Saved addresses', intro: 'Saved addresses fill in the checkout for you.' },
  { key: 'wishlist', label: 'My wishlist', short: 'Wishlist', icon: Heart, title: 'My wishlist', intro: 'Products you saved for later.' },
  { key: 'cart', label: 'My cart', short: 'Cart', icon: ShoppingCart, title: 'My cart', intro: 'What’s in your cart now, saved to your account.' },
  { key: 'wholesale', label: 'Wholesale account', short: 'Wholesale', icon: Store, title: 'Wholesale account', intro: 'Wholesale packs and prices for registered businesses.' },
  { key: 'help', label: 'Help & support', short: 'Help', icon: LifeBuoy, title: 'Help and support', intro: 'Questions about an order or your account? We’re here to help.' },
];

/** The signed-in customer's orders, loaded once for the overview and the orders list. */
function useOrders() {
  const { loadOrders } = useAuth();
  const [state, setState] = useState({ status: 'loading', list: [], error: null });
  const fetchOrders = useCallback(
    () => loadOrders().then((list) => setState({ status: 'ready', list: list ?? [], error: null }), (error) => setState({ status: 'error', list: [], error })),
    [loadOrders],
  );
  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);
  const reload = useCallback(() => {
    setState({ status: 'loading', list: [], error: null });
    fetchOrders();
  }, [fetchOrders]);
  return { ...state, reload };
}

/** The signed-in customer's account: overview, orders and tracking, profile, addresses, wholesale and help. */
export default function Account() {
  const { user, loading } = useAuth();
  const { state, search } = useLocation();
  // Signing out from here goes to the home page, not to the sign-in page.
  const [left, setLeft] = useState(false);

  if (loading) return <div className="min-h-[60vh]" aria-busy="true" />;
  if (!user && left) return null;
  if (!user) return <Navigate to="/login" replace state={{ from: state?.from ?? `/account${search}` }} />;
  // Keyed by the account, so nothing from one customer is ever shown to the next.
  return <Dashboard key={user.uid} onLeave={() => setLeft(true)} />;
}

function Dashboard({ onLeave }) {
  const { user, account, canBuyWholesale, signOut, reloadAccount } = useAuth();
  const { totalItems } = useCart();
  const { wishlistCount } = useWishlist();
  const { state } = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const orders = useOrders();

  const requested = params.get('tab') ?? (state?.from ? 'wholesale' : params.get('order') ? 'orders' : 'overview');
  const tab = TABS.find((item) => item.key === requested) ?? TABS[0];
  // go('orders', 'delivered') opens the orders with a status filter; a third value opens one order.
  const go = (key, status = null, orderId = null) => {
    const next = key === 'overview' ? {} : { tab: key };
    if (status) next.status = status;
    if (orderId) next.order = orderId;
    setParams(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  // After a wholesale request from a product or checkout, go back there.
  const backTo = safeReturn(state?.from, null);
  const status = account.wholesaleStatus;
  const badges = { orders: orders.status === 'ready' ? orders.list.length : null, wishlist: wishlistCount, cart: totalItems };

  let body;
  if (account.status === 'loading' || account.status === 'none') {
    body = <p className="flex items-center gap-2 text-[14.5px] text-ink/75"><Loader2 size={17} className="animate-spin" aria-hidden="true" /> Loading your account…</p>;
  } else if (account.status === 'error') {
    body = (
      <div role="alert" className="rounded-md border border-red/25 bg-[#fdecee]/50 p-5 text-[14.5px] text-ink/80">
        <p className="font-semibold text-navy">We couldn’t load your account.</p>
        <p className="mt-1">{account.message || 'Please check your connection and try again.'}</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={reloadAccount}><RefreshCw size={15} aria-hidden="true" /> Try again</Button>
      </div>
    );
  } else if (tab.key === 'overview') body = <AccountOverview orders={orders} go={go} />;
  else if (tab.key === 'orders') body = <AccountOrders key={params.get('status') ?? 'all'} orders={orders} />;
  else if (tab.key === 'profile') {
    body = (
      <div className="space-y-8">
        <AccountProfile key={account.profile?.updatedAt ?? 'profile'} />
        <AccountPassword />
      </div>
    );
  } else if (tab.key === 'addresses') body = <AccountAddresses />;
  else if (tab.key === 'wishlist') body = <AccountWishlist />;
  else if (tab.key === 'cart') body = <AccountCart />;
  else if (tab.key === 'help') body = <AccountHelp />;
  else body = <AccountWholesale onApproved={() => backTo && navigate(backTo)} />;

  const name = account.profile?.name || user.displayName || '';
  const leave = async () => {
    onLeave();
    navigate('/', { replace: true });
    await signOut();
    toast('You’re signed out');
  };

  const wholesaleBadge = canBuyWholesale ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-sky px-2 py-0.5 text-[11.5px] font-bold text-blue"><BadgeCheck size={12} aria-hidden="true" /> Wholesale</span>
  ) : status === 'pending' ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#fff4dc] px-2 py-0.5 text-[11.5px] font-bold text-[#8a5a00]"><Clock size={12} aria-hidden="true" /> Wholesale pending</span>
  ) : null;

  const blocked = account.profile?.blocked && (
    <p role="alert" className="mb-5 rounded-md border border-red/30 bg-[#fdecee]/50 px-4 py-3 text-[14px] text-ink/80">
      <span className="font-semibold text-navy">Online ordering isn’t available for this account.</span> Please contact us by phone or WhatsApp to place an order.
    </p>
  );

  return (
    <div className="bg-[#f4f7fb]">
      <Seo title="My account" noindex />
      <div className="shell py-5 lg:py-8">
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'My account' }]} />
        <h1 className="sr-only">My account</h1>

        <div className="mt-4 grid items-start gap-5 lg:grid-cols-[264px_minmax(0,1fr)] lg:gap-6">
          <aside className="min-w-0 lg:sticky lg:top-36">
            {/* Who is signed in */}
            <div className="flex items-center gap-3 rounded-xl border border-line bg-white p-4 shadow-card">
              <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-navy text-[16px] font-bold text-white">
                {user.photoURL ? <img src={user.photoURL} alt="" className="size-full object-cover" referrerPolicy="no-referrer" /> : initialsOf(name, user.email) || <User size={20} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] text-ink/60">Hello,</p>
                <p className="truncate text-[16px] font-bold leading-tight text-navy">{name ? name.split(' ')[0] : user.email}</p>
                {wholesaleBadge && <div className="mt-1">{wholesaleBadge}</div>}
              </div>
              <Button variant="outline" size="sm" onClick={leave} className="lg:hidden" aria-label="Sign out"><LogOut size={15} aria-hidden="true" /></Button>
            </div>

            {/* Phones and tablets: a grid of tiles, no sideways scrolling. Desktop: a vertical list. */}
            <nav aria-label="Account" className="mt-3 grid grid-cols-4 gap-1.5 rounded-xl border border-line bg-white p-1.5 shadow-card lg:flex lg:flex-col lg:gap-0.5 lg:p-2">
              {TABS.map((item) => {
                const active = tab.key === item.key;
                const badge = badges[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => go(item.key)}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2.5 text-[11.5px] font-semibold leading-tight transition-colors sm:text-[13px] lg:h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-md lg:px-3.5 lg:py-0 lg:text-[14px] ${
                      active ? 'bg-sky text-blue lg:before:absolute lg:before:inset-y-2 lg:before:left-0 lg:before:w-1 lg:before:rounded-full lg:before:bg-blue' : 'text-navy hover:bg-mist'
                    }`}
                  >
                    <item.icon size={18} className="shrink-0" aria-hidden="true" />
                    <span className="max-w-full truncate lg:hidden">{item.short ?? item.label.replace('My ', '')}</span>
                    <span className="hidden flex-1 truncate text-left lg:block">{item.label}</span>
                    {badge > 0 && (
                      <span className={`absolute right-1 top-1 min-w-5 rounded-full px-1.5 text-center font-mono text-[10.5px] leading-5 lg:static ${active ? 'bg-blue text-white' : 'bg-mist text-ink/70'}`}>{badge > 99 ? '99+' : badge}</span>
                    )}
                  </button>
                );
              })}
              <div className="my-1 hidden h-px bg-line lg:block" />
              <button type="button" onClick={leave} className="hidden h-11 items-center gap-3 rounded-md px-3.5 text-[14px] font-semibold text-red transition-colors hover:bg-[#fdecee]/60 lg:flex">
                <LogOut size={18} aria-hidden="true" /> Sign out
              </button>
            </nav>
          </aside>

          <section className="min-w-0" aria-labelledby="account-section-title">
            {blocked}
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <h2 id="account-section-title" className="text-[22px] font-bold leading-tight text-navy sm:text-[24px]">{tab.title}</h2>
                <p className="mt-1 max-w-xl text-[14px] leading-relaxed text-ink/70">{tab.intro}</p>
              </div>
              {tab.key === 'overview' && <Button to="/shop" variant="outline" size="sm" className="bg-white"><ShoppingBag size={15} aria-hidden="true" /> Continue shopping</Button>}
            </div>
            {tab.key === 'overview' ? body : <div className="rounded-xl border border-line bg-white p-4 shadow-card sm:p-6">{body}</div>}
          </section>
        </div>
      </div>
    </div>
  );
}
