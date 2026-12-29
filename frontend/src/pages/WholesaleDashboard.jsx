import { createElement } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Boxes, Check, CircleAlert, Clock, FileText, LifeBuoy, Loader2, LogOut, Package, RefreshCw, ShoppingBag, ShoppingCart, Store, X } from 'lucide-react';
import AccountWholesale from '../components/account/AccountWholesale';
import Button from '../components/ui/Button';
import { Breadcrumbs } from '../components/ui/PageIntro';
import Seo from '../components/ui/Seo';
import { useAuth } from '../context/auth';
import { useCart } from '../context/cart';
import { toast } from '../lib/alert';
import { wholesaleProducts } from '../lib/catalog';

const STATUS = {
  none: { label: 'Not applied yet', icon: Store, className: 'bg-white/15 text-white' },
  pending: { label: 'Under review', icon: Clock, className: 'bg-[#fff4dc] text-[#8a5a00]' },
  approved: { label: 'Approved', icon: BadgeCheck, className: 'bg-[#e3f6ec] text-success' },
  rejected: { label: 'Not approved', icon: CircleAlert, className: 'bg-[#fdecee] text-red' },
};

const inStock = wholesaleProducts.filter((product) => product.in_stock !== false).length;

/** Account created → shop details sent → approved, from the customer's wholesale status. */
function Steps({ status }) {
  const sent = status === 'pending' || status === 'approved';
  const steps = [
    { label: 'Account created', state: 'done' },
    { label: status === 'rejected' ? 'Shop details need changes' : 'Shop details sent', state: sent ? 'done' : status === 'rejected' ? 'failed' : 'current' },
    { label: 'Approved by our team', state: status === 'approved' ? 'done' : sent ? 'current' : 'todo' },
  ];
  return (
    <ol className="grid grid-cols-3 gap-2 sm:gap-3">
      {steps.map((step, index) => (
        <li key={step.label} className={`flex flex-col items-center gap-1.5 rounded-[16px] bg-white p-2.5 text-center ring-1 sm:flex-row sm:gap-3 sm:p-3.5 sm:text-left ${step.state === 'current' ? 'ring-blue/40' : 'ring-line'}`}>
          <span
            aria-hidden="true"
            className={`grid size-8 shrink-0 place-items-center rounded-full text-[13px] font-bold ${
              step.state === 'done' ? 'bg-success text-white' : step.state === 'failed' ? 'bg-red text-white' : step.state === 'current' ? 'bg-sky text-brand' : 'bg-mist text-ink/50'
            }`}
          >
            {step.state === 'done' ? <Check size={16} /> : step.state === 'failed' ? <X size={16} /> : index + 1}
          </span>
          <span className="min-w-0">
            <span className="block text-[11.5px] font-semibold uppercase tracking-[0.06em] text-ink/55 max-sm:hidden">Step {index + 1}</span>
            <span className="block text-[12.5px] font-bold leading-snug text-navy sm:text-[14px]">{step.label}</span>
          </span>
          <span className="sr-only">{{ done: 'Done', failed: 'Needs changes', current: 'In progress', todo: 'Not started' }[step.state]}</span>
        </li>
      ))}
    </ol>
  );
}

function Shortcut({ to, icon, title, text, badge }) {
  return (
    <Link to={to} className="group flex items-center gap-3 rounded-[14px] p-2.5 transition-colors hover:bg-mist">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sky text-brand">{createElement(icon, { size: 18, 'aria-hidden': 'true' })}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 text-[14.5px] font-bold text-navy">
          {title}
          {badge ? <span className="rounded-full bg-navy px-1.5 text-[11px] font-bold leading-[18px] text-white">{badge}</span> : null}
        </span>
        <span className="block truncate text-[13px] text-ink/65">{text}</span>
      </span>
      <ArrowRight size={16} className="shrink-0 text-ink/40 transition-transform group-hover:translate-x-0.5 group-hover:text-blue" aria-hidden="true" />
    </Link>
  );
}

/** The wholesale customer's home: approval status, shop details and shortcuts for ordering. */
export default function WholesaleDashboard() {
  const { user, loading } = useAuth();
  const { search } = useLocation();
  if (loading) return <div className="min-h-[60vh]" aria-busy="true" />;
  if (!user) return <Navigate to="/wholesale/login" replace state={{ from: `/wholesale/dashboard${search}` }} />;
  // Keyed by the account, so nothing from one customer is ever shown to the next.
  return <Board key={user.uid} />;
}

function Board() {
  const { user, account, canBuyWholesale, signOut, reloadAccount } = useAuth();
  const { totalItems } = useCart();
  const navigate = useNavigate();
  const status = STATUS[account.wholesaleStatus] ? account.wholesaleStatus : 'none';
  const wholesale = account.profile?.wholesale;
  const name = account.profile?.name || user.displayName || '';
  const heading = wholesale?.businessName || (name ? `Welcome, ${name.split(' ')[0]}` : 'Welcome');
  const ready = account.status === 'ready';

  const leave = async () => {
    navigate('/wholesale', { replace: true });
    await signOut();
    toast('You’re signed out');
  };

  let body;
  if (account.status === 'error') {
    body = (
      <div role="alert" className="rounded-md border border-red/25 bg-[#fdecee]/50 p-5 text-[14.5px] text-ink/80">
        <p className="font-semibold text-navy">We couldn’t load your account.</p>
        <p className="mt-1">{account.message || 'Please check your connection and try again.'}</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={reloadAccount}><RefreshCw size={15} aria-hidden="true" /> Try again</Button>
      </div>
    );
  } else if (!ready) {
    body = <p className="flex items-center gap-2 text-[14.5px] text-ink/75"><Loader2 size={17} className="animate-spin" aria-hidden="true" /> Loading your account…</p>;
  } else {
    body = <AccountWholesale licence />;
  }

  return (
    <div className="bg-[#f4f7fb]">
      <Seo title="Wholesale dashboard" noindex />
      <div className="shell py-5 lg:py-8">
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Wholesale', to: '/wholesale' }, { label: 'Dashboard' }]} />

        <section className="mt-4 overflow-hidden rounded-[20px] bg-gradient-to-br from-brand to-navy p-5 text-white sm:p-7">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0">
              <p className="text-[12.5px] font-bold uppercase tracking-[0.1em] text-white/70">Wholesale dashboard</p>
              <h1 className="mt-1.5 break-words text-[26px] font-bold leading-tight text-white sm:text-[32px]">{heading}</h1>
              <p className="mt-2 flex flex-wrap items-center gap-2 text-[14px] text-white/80">
                {ready && (
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-bold ${STATUS[status].className}`}>
                    {createElement(STATUS[status].icon, { size: 14, 'aria-hidden': 'true' })} {STATUS[status].label}
                  </span>
                )}
                <span className="truncate">{user.email}</span>
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2 max-sm:[&>*]:flex-1">
              <Link to="/wholesale#wholesale-catalogue" className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-white px-5 text-[14px] font-bold text-navy transition-colors hover:bg-sky">
                <Boxes size={17} aria-hidden="true" /> {canBuyWholesale ? 'Shop wholesale' : 'Browse catalogue'}
              </Link>
              <Link to="/wholesale#bulk-enquiry" className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-white/40 px-5 text-[14px] font-bold text-white transition-colors hover:bg-white/10">
                <FileText size={17} aria-hidden="true" /> Request a quote
              </Link>
            </div>
          </div>
        </section>

        {ready && <div className="mt-4"><Steps status={status} /></div>}

        <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6">
          <section aria-labelledby="business-title" className="min-w-0 rounded-[20px] bg-white p-4 ring-1 ring-line sm:p-6">
            <h2 id="business-title" className="text-[20px] font-bold text-navy sm:text-[22px]">
              {status === 'none' ? 'Apply for wholesale' : status === 'rejected' ? 'Update your application' : 'Business details'}
            </h2>
            {/* Applying or re-applying: the form gives its own short introduction. */}
            {(status === 'approved' || status === 'pending') ? (
              <p className="mb-5 mt-1 text-[14px] leading-relaxed text-ink/70">
                {status === 'approved' ? 'Your business account can order wholesale packs at tier prices.' : 'Our team is checking your shop details. You’ll see the result here.'}
              </p>
            ) : <div className="mb-4" />}
            {body}
          </section>

          <aside className="min-w-0 space-y-5 lg:sticky lg:top-36">
            <nav aria-label="Wholesale shortcuts" className="rounded-[20px] bg-white p-3 ring-1 ring-line md:grid md:grid-cols-2 md:gap-x-2 lg:block">
              <h2 className="px-2.5 pb-1 pt-1.5 md:col-span-2 text-[13px] font-bold uppercase tracking-[0.08em] text-ink/55">Shortcuts</h2>
              <Shortcut to="/wholesale#wholesale-catalogue" icon={Boxes} title="Wholesale catalogue" text={`${inStock} bulk packs in stock`} />
              <Shortcut to="/wholesale#bulk-enquiry" icon={FileText} title="Request a quote" text="Prices for large or custom orders" />
              <Shortcut to="/account?tab=orders" icon={Package} title="My orders" text="Status, payment and tracking" />
              <Shortcut to="/cart" icon={ShoppingCart} title="Cart" text="Review and check out" badge={totalItems || null} />
              <Shortcut to="/shop" icon={ShoppingBag} title="Retail store" text="Single packs at retail prices" />
              <Shortcut to="/contact" icon={LifeBuoy} title="Help and support" text="Talk to our sales team" />
            </nav>
            <button type="button" onClick={leave} className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-white text-[14px] font-bold text-navy ring-1 ring-line transition-colors hover:bg-mist">
              <LogOut size={16} aria-hidden="true" /> Sign out
            </button>
          </aside>
        </div>
      </div>
    </div>
  );
}
