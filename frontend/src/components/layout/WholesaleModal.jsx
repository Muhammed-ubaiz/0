import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, BadgeCheck, Loader2, Lock, Mail, User, X } from 'lucide-react';
import { useAuth } from '../../context/auth';
import { products } from '../../lib/catalog';
import { useDialog } from '../../lib/useDialog';
import { businessRules, emptyBusiness, rules, validate } from '../../lib/validation';
import { isWholesale } from '../../lib/wholesale';
import BusinessFields from '../account/BusinessFields';
import Field from '../ui/Field';

const WHOLESALE_COUNT = products.filter(isWholesale).length;
const SHOP_WHOLESALE = '/wholesale';

const trimmedBusiness = (values, fallbackName = '') => ({
  businessName: values.businessName.trim(),
  contactName: values.contactName.trim() || fallbackName,
  phone: values.phone.trim(),
  emirate: values.emirate,
  area: values.area.trim(),
  address: values.address.trim(),
});

const focusFirst = (form, errors) => {
  const first = Object.keys(errors)[0];
  if (first) form.elements.namedItem(first)?.focus();
  return Boolean(first);
};

function ErrorText({ children }) {
  return children ? <p role="alert" className="rounded-md border border-red/30 px-3.5 py-2.5 text-[13.5px] font-medium text-red">{children}</p> : null;
}

function SubmitButton({ busy, children }) {
  return (
    <button type="submit" disabled={busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-brand text-[15px] font-bold text-white transition-colors hover:bg-navy disabled:opacity-60">
      {busy && <Loader2 size={17} className="animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

function SignInForm({ onDone }) {
  const { signIn } = useAuth();
  const [values, setValues] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const found = validate(values, { email: rules.email, password: (value) => (value ? '' : 'Please enter your password.') });
    setErrors(found);
    if (focusFirst(event.currentTarget, found)) return;
    setError('');
    setBusy(true);
    try {
      await signIn(values.email.trim(), values.password);
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const bind = (name) => ({
    name,
    value: values[name],
    error: errors[name],
    onChange: (event) => {
      setValues((current) => ({ ...current, [name]: event.target.value }));
      setErrors((current) => ({ ...current, [name]: undefined }));
    },
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Email" icon={Mail} type="email" inputMode="email" required autoComplete="email" {...bind('email')} />
      <Field label="Password" icon={Lock} type="password" required autoComplete="current-password" {...bind('password')} />
      <ErrorText>{error}</ErrorText>
      <SubmitButton busy={busy}>{busy ? 'Signing in…' : 'Sign in'}</SubmitButton>
    </form>
  );
}

function RegisterForm({ onDone }) {
  const { register } = useAuth();
  const [account, setAccount] = useState({ name: '', email: '', password: '' });
  const [business, setBusiness] = useState(emptyBusiness);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const found = {
      ...validate(account, {
        name: rules.name,
        email: rules.email,
        password: (value) => (value.length >= 6 ? '' : 'Use at least 6 characters.'),
      }),
      ...validate(business, businessRules),
    };
    setErrors(found);
    if (focusFirst(event.currentTarget, found)) return;
    setError('');
    setBusy(true);
    try {
      await register(account.name.trim(), account.email.trim(), account.password, trimmedBusiness(business, account.name.trim()));
      onDone();
    } catch (err) {
      if (err.accountCreated) onDone();
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const bind = (name) => ({
    name,
    value: account[name],
    error: errors[name],
    onChange: (event) => {
      setAccount((current) => ({ ...current, [name]: event.target.value }));
      setErrors((current) => ({ ...current, [name]: undefined }));
    },
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-3.5">
      <div className="grid gap-3.5 sm:grid-cols-3">
        <Field label="Your name" icon={User} required autoComplete="name" {...bind('name')} />
        <Field label="Email" icon={Mail} type="email" inputMode="email" required autoComplete="email" {...bind('email')} />
        <Field label="Password" icon={Lock} type="password" required autoComplete="new-password" {...bind('password')} />
      </div>
      <p className="border-t border-line pt-3 text-[12px] font-bold uppercase tracking-[0.08em] text-ink/70">Shop details</p>
      <BusinessFields
        compact
        values={business}
        errors={errors}
        onChange={(name, value) => {
          setBusiness((current) => ({ ...current, [name]: value }));
          setErrors((current) => ({ ...current, [name]: undefined }));
        }}
      />
      <ErrorText>{error}</ErrorText>
      <SubmitButton busy={busy}>{busy ? 'Creating account…' : 'Create business account'}</SubmitButton>
    </form>
  );
}

function ShopDetailsForm({ onDone }) {
  const { saveBusiness, user } = useAuth();
  const [business, setBusiness] = useState(emptyBusiness);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const found = validate(business, businessRules);
    setErrors(found);
    if (focusFirst(event.currentTarget, found)) return;
    setError('');
    setBusy(true);
    try {
      await saveBusiness(trimmedBusiness(business, user?.displayName ?? ''));
      onDone();
    } catch (err) {
      setError(err.message || 'We couldn’t save your details. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <BusinessFields
        compact
        values={business}
        errors={errors}
        onChange={(name, value) => {
          setBusiness((current) => ({ ...current, [name]: value }));
          setErrors((current) => ({ ...current, [name]: undefined }));
        }}
      />
      <ErrorText>{error}</ErrorText>
      <SubmitButton busy={busy}>{busy ? 'Sending…' : 'Send wholesale request'}</SubmitButton>
    </form>
  );
}

/** Sign in or create a business account to buy wholesale packs, without leaving the page. */
export default function WholesaleModal({ onClose }) {
  const panel = useDialog(onClose);
  const navigate = useNavigate();
  const { user, account, canBuyWholesale } = useAuth();
  const [tab, setTab] = useState('signin');
  // Just after signing in, the account details are still loading.
  const loadingAccount = Boolean(user) && (account.status === 'loading' || account.status === 'none');

  const finish = () => {
    onClose();
    navigate(SHOP_WHOLESALE);
  };

  // What this visitor needs: sign in / sign up, a wholesale request, approval, or nothing.
  const step = canBuyWholesale ? 'ready' : loadingAccount ? 'loading' : user ? (account.wholesaleStatus === 'pending' ? 'pending' : 'details') : tab;
  const heading = {
    signin: 'Sign in for wholesale prices',
    register: 'Create a business account',
    details: 'Request wholesale access',
    pending: 'Your request is with our team',
    loading: 'Signing you in…',
    ready: 'Wholesale prices are unlocked',
  }[step];

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6">
      <motion.div className="absolute inset-0 bg-navy/55 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="wholesale-title"
        className={`relative max-h-[94vh] w-full overflow-y-auto rounded-t-lg bg-white shadow-panel sm:rounded-md ${step === 'register' || step === 'details' ? 'max-w-3xl' : 'max-w-md'}`}
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 16 }}
        transition={{ duration: 0.22, ease: [0.2, 0.7, 0.2, 1] }}
      >
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-3 top-3 z-10 grid size-9 place-items-center rounded-full text-ink/60 transition-colors hover:bg-mist hover:text-navy">
          <X size={19} />
        </button>

        <div className="px-6 pb-6 pt-6 sm:px-8">
          <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-red">Wholesale prices</p>
          <h2 id="wholesale-title" className="mt-1.5 pr-8 text-[22px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[24px]">
            {heading}
          </h2>
          <p className={`mt-1.5 text-[14px] leading-relaxed text-ink/75 ${step === 'register' ? 'hidden' : ''}`}>
            {step === 'ready'
              ? `Your business account can buy all ${WHOLESALE_COUNT} wholesale and bulk packs.`
              : step === 'details'
                ? 'Wholesale packs are for businesses. Send your shop details and our team approves your account, usually within one working day.'
                : step === 'pending'
                  ? 'We’ll unlock wholesale prices as soon as your account is approved, usually within one working day. You can keep shopping retail meanwhile.'
                : `${WHOLESALE_COUNT} wholesale and bulk packs for registered businesses across the UAE.`}
          </p>

          {(step === 'signin' || step === 'register') && (
            <div role="tablist" aria-label="Account" className={`grid grid-cols-2 rounded-md bg-mist p-1 ${step === 'register' ? 'mt-4' : 'mt-5'}`}>
              {[['signin', 'Sign in'], ['register', 'Create account']].map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={tab === value}
                  onClick={() => setTab(value)}
                  className={`h-9 rounded-[5px] text-[14px] font-bold transition-colors ${tab === value ? 'bg-white text-navy shadow-card' : 'text-ink/70 hover:text-navy'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          <div className={step === 'register' ? 'mt-4' : 'mt-5'}>
            {step === 'signin' && <SignInForm onDone={() => {}} />}
            {step === 'register' && <RegisterForm onDone={() => {}} />}
            {step === 'details' && <ShopDetailsForm onDone={() => {}} />}
            {step === 'pending' && (
              <div className="grid gap-2 sm:grid-cols-2">
                <button type="button" onClick={onClose} className="h-11 rounded-md bg-brand text-[14.5px] font-bold text-white transition-colors hover:bg-navy">Keep shopping</button>
                <Link to="/account?tab=wholesale" onClick={onClose} className="flex h-11 items-center justify-center rounded-md border border-line text-[14.5px] font-bold text-navy transition-colors hover:bg-mist">View my request</Link>
              </div>
            )}
            {step === 'loading' && (
              <p className="flex items-center gap-2 text-[14.5px] text-ink/75">
                <Loader2 size={18} className="animate-spin text-blue" aria-hidden="true" /> Checking your account…
              </p>
            )}
            {step === 'ready' && (
              <div className="space-y-3">
                <p className="flex items-center gap-2 rounded-md bg-sky px-4 py-3 text-[14px] font-semibold text-blue">
                  <BadgeCheck size={18} aria-hidden="true" /> Signed in as {user?.email}
                </p>
                <button type="button" onClick={finish} className="group flex h-12 w-full items-center justify-center gap-2 rounded-md bg-brand text-[15px] font-bold text-white transition-colors hover:bg-navy">
                  Shop {WHOLESALE_COUNT} wholesale packs <ArrowRight size={17} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          {step === 'signin' && (
            <p className="mt-4 text-center text-[13.5px] text-ink/70">
              Forgot your password?{' '}
              <Link to="/login" onClick={onClose} className="font-semibold text-blue hover:text-navy">Reset it</Link>
            </p>
          )}
        </div>
      </motion.div>
    </div>,
    document.body,
  );
}
