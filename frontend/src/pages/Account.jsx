import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { BadgeCheck, CheckCircle2, Loader2, LogOut, Store } from 'lucide-react';
import BusinessFields from '../components/account/BusinessFields';
import Button from '../components/ui/Button';
import PageIntro from '../components/ui/PageIntro';
import Seo from '../components/ui/Seo';
import { useAuth } from '../context/auth';
import { businessRules, emptyBusiness, validate } from '../lib/validation';

const FIELD_ORDER = ['businessName', 'phone', 'area', 'address'];

function BusinessForm({ profile, onSaved }) {
  const { saveBusiness } = useAuth();
  const [values, setValues] = useState(() => ({ ...emptyBusiness, ...(profile ?? {}) }));
  const [errors, setErrors] = useState({});
  const [state, setState] = useState({ status: 'idle', message: '' });

  const submit = async (event) => {
    event.preventDefault();
    const found = validate(values, businessRules);
    setErrors(found);
    const first = FIELD_ORDER.find((name) => found[name]);
    if (first) {
      event.currentTarget.elements.namedItem(first)?.focus();
      return;
    }
    setState({ status: 'saving', message: '' });
    try {
      await saveBusiness({
        businessName: values.businessName.trim(),
        contactName: values.contactName?.trim() ?? '',
        phone: values.phone.trim(),
        emirate: values.emirate,
        area: values.area.trim(),
        address: values.address.trim(),
      });
      setState({ status: 'saved', message: '' });
      onSaved?.();
    } catch (error) {
      setState({ status: 'error', message: error.message || 'We couldn’t save your details. Please try again.' });
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <BusinessFields
        values={values}
        errors={errors}
        onChange={(name, value) => {
          setValues((current) => ({ ...current, [name]: value }));
          if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
          if (state.status !== 'saving') setState({ status: 'idle', message: '' });
        }}
      />
      {state.status === 'error' && (
        <p role="alert" className="mt-4 rounded-md border border-red/30 px-4 py-3 text-[14px] font-medium text-red">{state.message}</p>
      )}
      {state.status === 'saved' && (
        <p role="status" className="mt-4 flex items-center gap-2 text-[14.5px] font-semibold text-navy">
          <CheckCircle2 size={18} className="text-blue" aria-hidden="true" /> Saved. You can now buy wholesale packs.
        </p>
      )}
      <Button type="submit" size="lg" className="mt-5" disabled={state.status === 'saving'}>
        {state.status === 'saving' ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <Store size={17} aria-hidden="true" />}
        {state.status === 'saving' ? 'Saving…' : profile ? 'Update shop details' : 'Save shop details'}
      </Button>
    </form>
  );
}

/** The signed-in customer's account: business details for wholesale buying, and sign out. */
export default function Account() {
  const { user, loading, account, canBuyWholesale, signOut } = useAuth();
  const { state } = useLocation();
  const navigate = useNavigate();

  if (loading) return <div className="min-h-[60vh]" aria-busy="true" />;
  if (!user) return <Navigate to="/login" replace state={{ from: state?.from ?? '/account' }} />;

  // After saving, send the customer back to the product or checkout they came from.
  const backTo = state?.from && state.from !== '/account' ? state.from : null;

  return (
    <>
      <Seo title="My account" noindex />
      <PageIntro title="My account" intro={`Signed in as ${user.email}`} crumbs={[{ label: 'My account' }]} />
      <div className="shell grid items-start gap-6 py-8 lg:grid-cols-[1fr_340px] lg:py-12">
        <section className="rounded-[10px] border border-navy/12 bg-white p-5 sm:p-7" aria-labelledby="business-title">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="business-title" className="text-xl font-bold">Shop details</h2>
              <p className="mt-1 max-w-xl text-[14.5px] leading-relaxed text-ink/75">
                Wholesale packs are for businesses. Add your shop name and address to buy them; we use them for delivery and invoices.
              </p>
            </div>
            {canBuyWholesale && (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-[#eaf2fb] px-3 py-1.5 text-[13px] font-bold text-blue">
                <BadgeCheck size={16} aria-hidden="true" /> Wholesale enabled
              </span>
            )}
          </div>
          <div className="mt-6">
            {account.status === 'loading' ? (
              <p className="flex items-center gap-2 text-[14.5px] text-ink/75">
                <Loader2 size={17} className="animate-spin" aria-hidden="true" /> Loading your details…
              </p>
            ) : account.status === 'error' ? (
              <p role="alert" className="text-[14.5px] text-ink/80">
                We couldn’t load your account right now. Please refresh the page, or <Link to="/contact" className="font-semibold text-blue">contact us</Link>.
              </p>
            ) : (
              <BusinessForm key={account.profile?.updatedAt ?? 'new'} profile={account.profile} onSaved={() => backTo && navigate(backTo)} />
            )}
          </div>
        </section>

        <aside className="space-y-3 rounded-[10px] border border-navy/12 bg-white p-5 sm:p-6">
          <p className="text-[15px] font-bold text-navy">{user.displayName || 'Your account'}</p>
          <p className="text-[14px] text-ink/70">{user.email}</p>
          <div className="grid gap-2 pt-2">
            <Button to="/shop?q=wholesale" variant="outline">Browse wholesale packs</Button>
            <Button to="/wishlist" variant="outline">View wishlist</Button>
            <Button
              variant="outline"
              onClick={async () => {
                await signOut();
                navigate('/');
              }}
            >
              <LogOut size={16} aria-hidden="true" /> Sign out
            </Button>
          </div>
        </aside>
      </div>
    </>
  );
}
