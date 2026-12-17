import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { BadgeCheck, Clock, Heart, LifeBuoy, Loader2, LogOut, MapPin, Package, RefreshCw, ShoppingBag, Store, User } from 'lucide-react';
import AccountAddresses from '../components/account/AccountAddresses';
import AccountOrders from '../components/account/AccountOrders';
import AccountProfile from '../components/account/AccountProfile';
import AccountWholesale from '../components/account/AccountWholesale';
import Button from '../components/ui/Button';
import { Breadcrumbs } from '../components/ui/PageIntro';
import Seo from '../components/ui/Seo';
import { useAuth } from '../context/auth';
import { toast } from '../lib/alert';
import { safeReturn } from '../lib/session';

const TABS = [
  { key: 'orders', label: 'My orders', icon: Package, title: 'My orders', intro: 'Orders placed while signed in, with their delivery status.' },
  { key: 'profile', label: 'Profile', icon: User, title: 'Profile', intro: 'Your name and phone number for orders and delivery.' },
  { key: 'addresses', label: 'Addresses', icon: MapPin, title: 'Delivery addresses', intro: 'Saved addresses fill in the checkout for you.' },
  { key: 'wholesale', label: 'Wholesale', icon: Store, title: 'Wholesale account', intro: 'Wholesale packs and prices for registered businesses.' },
];

/** The signed-in customer's account: orders and tracking, profile, addresses and wholesale access. */
export default function Account() {
  const { user, loading, account, canBuyWholesale, signOut, reloadAccount } = useAuth();
  const { state, search } = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  // Signing out from here goes to the home page, not to the sign-in page.
  const [left, setLeft] = useState(false);

  if (loading) return <div className="min-h-[60vh]" aria-busy="true" />;
  if (!user && left) return null;
  if (!user) return <Navigate to="/login" replace state={{ from: state?.from ?? `/account${search}` }} />;

  const requested = params.get('tab') ?? (state?.from ? 'wholesale' : 'orders');
  const tab = TABS.find((item) => item.key === requested) ?? TABS[0];
  const select = (key) => setParams(key === 'orders' ? {} : { tab: key });
  // After a wholesale request from a product or checkout, go back there.
  const backTo = safeReturn(state?.from, null);
  const status = account.wholesaleStatus;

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
  } else if (tab.key === 'orders') body = <AccountOrders key={user.uid} />;
  else if (tab.key === 'profile') body = <AccountProfile key={account.profile?.updatedAt ?? 'profile'} />;
  else if (tab.key === 'addresses') body = <AccountAddresses />;
  else body = <AccountWholesale onApproved={() => backTo && navigate(backTo)} />;

  const name = account.profile?.name || user.displayName || '';
  const initials = (name || user.email).split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('');
  const leave = async () => {
    setLeft(true);
    navigate('/', { replace: true });
    await signOut();
    toast('You’re signed out');
  };

  const wholesaleBadge = canBuyWholesale ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-sky px-2.5 py-1 text-[12.5px] font-bold text-blue"><BadgeCheck size={14} aria-hidden="true" /> Wholesale approved</span>
  ) : status === 'pending' ? (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fff4dc] px-2.5 py-1 text-[12.5px] font-bold text-[#8a5a00]"><Clock size={14} aria-hidden="true" /> Wholesale pending</span>
  ) : null;

  const linkRow = 'flex h-11 items-center gap-3 rounded-md px-3 text-[14px] font-semibold transition-colors';

  return (
    <div className="bg-[#f7f9fc]">
      <Seo title="My account" noindex />
      <div className="shell py-6 lg:py-10">
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'My account' }]} />

        {/* Who is signed in */}
        <header className="mt-4 flex flex-wrap items-center gap-4 rounded-xl border border-line bg-white p-5 shadow-card sm:gap-5 sm:p-6">
          <span aria-hidden="true" className="grid size-14 shrink-0 place-items-center rounded-full bg-brand text-lg font-bold text-white sm:size-16 sm:text-xl">
            {initials || <User size={24} />}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[24px] font-bold leading-tight sm:text-[28px]">{name ? `Hello, ${name.split(' ')[0]}` : 'My account'}</h1>
            <p className="mt-0.5 truncate text-[14px] text-ink/65">{user.email}</p>
            {wholesaleBadge && <div className="mt-2">{wholesaleBadge}</div>}
          </div>
          <Button to="/shop" variant="outline" size="sm" className="max-sm:w-full"><ShoppingBag size={15} aria-hidden="true" /> Continue shopping</Button>
        </header>

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[250px_1fr]">
          <aside className="min-w-0 space-y-4 lg:sticky lg:top-36">
            {/* Phones and tablets: four equal tabs in one row (icon over label), no sideways scrolling.
                Desktop: a vertical list. */}
            <nav aria-label="Account" className="grid grid-cols-4 gap-1 rounded-xl border border-line bg-white p-1 shadow-card lg:flex lg:flex-col lg:gap-0.5 lg:p-2">
              {TABS.map((item) => {
                const active = tab.key === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => select(item.key)}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-[12px] font-semibold leading-tight transition-colors sm:text-[13px] lg:h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-md lg:px-3.5 lg:py-0 lg:text-[14px] ${
                      active ? 'bg-sky text-blue lg:before:absolute lg:before:inset-y-2 lg:before:left-0 lg:before:w-1 lg:before:rounded-full lg:before:bg-blue' : 'text-navy hover:bg-mist'
                    }`}
                  >
                    <item.icon size={18} className="shrink-0" aria-hidden="true" />
                    <span className="max-w-full truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="hidden rounded-xl border border-line bg-white p-2 shadow-card lg:block">
              <Link to="/wishlist" className={`${linkRow} text-navy hover:bg-mist`}><Heart size={18} className="text-blue" aria-hidden="true" /> Wishlist</Link>
              <Link to="/cart" className={`${linkRow} text-navy hover:bg-mist`}><ShoppingBag size={18} className="text-blue" aria-hidden="true" /> Cart</Link>
              <Link to="/contact" className={`${linkRow} text-navy hover:bg-mist`}><LifeBuoy size={18} className="text-blue" aria-hidden="true" /> Help and contact</Link>
              <div className="my-1 h-px bg-line" />
              <button type="button" onClick={leave} className={`${linkRow} w-full text-red hover:bg-[#fdecee]/60`}><LogOut size={18} aria-hidden="true" /> Sign out</button>
            </div>
          </aside>

          <section className="min-w-0 rounded-xl border border-line bg-white p-5 shadow-card sm:p-7" aria-labelledby="account-section-title">
            {account.profile?.blocked && (
              <p role="alert" className="mb-5 rounded-md border border-red/30 bg-[#fdecee]/50 px-4 py-3 text-[14px] text-ink/80">
                <span className="font-semibold text-navy">Online ordering isn’t available for this account.</span> Please contact us by phone or WhatsApp to place an order.
              </p>
            )}
            <div className="flex items-start gap-3.5 border-b border-line pb-5">
              <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-lg bg-sky text-blue"><tab.icon size={20} /></span>
              <div className="min-w-0">
                <h2 id="account-section-title" className="text-xl font-bold leading-tight">{tab.title}</h2>
                <p className="mt-1 max-w-xl text-[14px] leading-relaxed text-ink/70">{tab.intro}</p>
              </div>
            </div>
            <div className="mt-6">{body}</div>
          </section>

          <div className="grid grid-cols-2 gap-2 lg:hidden">
            <Button to="/wishlist" variant="outline"><Heart size={16} aria-hidden="true" /> Wishlist</Button>
            <Button variant="outline" onClick={leave}><LogOut size={16} aria-hidden="true" /> Sign out</Button>
            <Link to="/contact" className="col-span-2 text-center text-[13.5px] font-semibold text-blue">Need help? Contact us</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
