import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { BadgeCheck, Clock, Heart, Loader2, LogOut, MapPin, Package, RefreshCw, ShoppingBag, Store, User } from 'lucide-react';
import AccountAddresses from '../components/account/AccountAddresses';
import AccountOrders from '../components/account/AccountOrders';
import AccountProfile from '../components/account/AccountProfile';
import AccountWholesale from '../components/account/AccountWholesale';
import Button from '../components/ui/Button';
import PageIntro from '../components/ui/PageIntro';
import Seo from '../components/ui/Seo';
import { useAuth } from '../context/auth';

const TABS = [
  { key: 'orders', label: 'My orders', icon: Package, title: 'My orders', intro: 'Orders placed while signed in, with their delivery status.' },
  { key: 'profile', label: 'Profile', icon: User, title: 'Profile', intro: 'Your name and phone number for orders and delivery.' },
  { key: 'addresses', label: 'Addresses', icon: MapPin, title: 'Delivery addresses', intro: 'Saved addresses fill in the checkout for you.' },
  { key: 'wholesale', label: 'Wholesale', icon: Store, title: 'Wholesale account', intro: 'Wholesale packs and prices for registered businesses.' },
];

/** The signed-in customer's account: orders and tracking, profile, addresses and wholesale access. */
export default function Account() {
  const { user, loading, account, canBuyWholesale, signOut, reloadAccount } = useAuth();
  const { state } = useLocation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();

  if (loading) return <div className="min-h-[60vh]" aria-busy="true" />;
  if (!user) return <Navigate to="/login" replace state={{ from: state?.from ?? '/account' }} />;

  const requested = params.get('tab') ?? (state?.from ? 'wholesale' : 'orders');
  const tab = TABS.find((item) => item.key === requested) ?? TABS[0];
  const select = (key) => setParams(key === 'orders' ? {} : { tab: key });
  // After a wholesale request from a product or checkout, go back there.
  const backTo = state?.from && state.from !== '/account' ? state.from : null;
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
  } else if (tab.key === 'orders') body = <AccountOrders />;
  else if (tab.key === 'profile') body = <AccountProfile key={account.profile?.updatedAt ?? 'profile'} />;
  else if (tab.key === 'addresses') body = <AccountAddresses />;
  else body = <AccountWholesale onApproved={() => backTo && navigate(backTo)} />;

  return (
    <>
      <Seo title="My account" noindex />
      <PageIntro title="My account" intro={`Signed in as ${user.email}`} crumbs={[{ label: 'My account' }]} />
      <div className="shell grid items-start gap-6 py-8 lg:grid-cols-[240px_1fr] lg:py-12">
        <aside className="min-w-0 space-y-4 lg:sticky lg:top-36">
          <div className="rounded-md border border-line bg-white p-4">
            <p className="truncate text-[15px] font-bold text-navy">{account.profile?.name || user.displayName || 'Your account'}</p>
            <p className="truncate text-[13.5px] text-ink/65">{user.email}</p>
            {canBuyWholesale ? (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-sky px-2.5 py-1 text-[12.5px] font-bold text-blue"><BadgeCheck size={14} aria-hidden="true" /> Wholesale approved</p>
            ) : status === 'pending' ? (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-[#fff4dc] px-2.5 py-1 text-[12.5px] font-bold text-[#8a5a00]"><Clock size={14} aria-hidden="true" /> Wholesale pending</p>
            ) : null}
          </div>
          <nav aria-label="Account" className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:rounded-md lg:border lg:border-line lg:bg-white lg:p-2">
            {TABS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => select(item.key)}
                aria-current={tab.key === item.key ? 'page' : undefined}
                className={`flex h-10 shrink-0 items-center gap-2.5 rounded-md px-3 text-[14px] font-semibold transition-colors ${tab.key === item.key ? 'bg-sky text-blue' : 'border border-line bg-white text-navy hover:bg-mist lg:border-0'}`}
              >
                <item.icon size={17} aria-hidden="true" /> {item.label}
              </button>
            ))}
          </nav>
          <div className="hidden gap-2 lg:grid">
            <Button to="/wishlist" variant="outline"><Heart size={16} aria-hidden="true" /> Wishlist</Button>
            <Button to="/cart" variant="outline"><ShoppingBag size={16} aria-hidden="true" /> Cart</Button>
            <Button
              variant="outline"
              onClick={async () => {
                await signOut();
                navigate('/', { replace: true });
              }}
            >
              <LogOut size={16} aria-hidden="true" /> Sign out
            </Button>
          </div>
        </aside>

        <section className="min-w-0 rounded-md border border-line bg-white p-5 sm:p-7" aria-labelledby="account-section-title">
          {account.profile?.blocked && (
            <p role="alert" className="mb-5 rounded-md border border-red/30 bg-[#fdecee]/50 px-4 py-3 text-[14px] text-ink/80">
              <span className="font-semibold text-navy">Online ordering isn’t available for this account.</span> Please contact us by phone or WhatsApp to place an order.
            </p>
          )}
          <h2 id="account-section-title" className="text-xl font-bold">{tab.title}</h2>
          <p className="mt-1 max-w-xl text-[14.5px] leading-relaxed text-ink/70">{tab.intro}</p>
          <div className="mt-6">{body}</div>
        </section>

        <div className="grid grid-cols-2 gap-2 lg:hidden">
          <Button to="/wishlist" variant="outline"><Heart size={16} aria-hidden="true" /> Wishlist</Button>
          <Button
            variant="outline"
            onClick={async () => {
              await signOut();
              navigate('/', { replace: true });
            }}
          >
            <LogOut size={16} aria-hidden="true" /> Sign out
          </Button>
          <Link to="/contact" className="col-span-2 text-center text-[13.5px] font-semibold text-blue">Need help? Contact us</Link>
        </div>
      </div>
    </>
  );
}
