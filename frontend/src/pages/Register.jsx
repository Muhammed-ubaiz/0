import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Lock, Mail, Store, User } from 'lucide-react';
import BusinessFields from '../components/account/BusinessFields';
import AuthShell, { AuthNotice } from '../components/layout/AuthShell';
import Button from '../components/ui/Button';
import Field from '../components/ui/Field';
import Seo from '../components/ui/Seo';
import { useAuth } from '../context/auth';
import { showAlert, showError } from '../lib/alert';
import { businessRules, emptyBusiness, validate } from '../lib/validation';

export default function Register() {
  const { user, register, isAuthConfigured } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  // A business account (shop name and address) can buy wholesale packs.
  const [isBusiness, setIsBusiness] = useState(true);
  const [business, setBusiness] = useState(emptyBusiness);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  if (user && !busy) return <Navigate to="/account" replace state={state} />;

  const bind = (name) => ({
    value: form[name],
    onChange: (event) => setForm((current) => ({ ...current, [name]: event.target.value })),
  });

  const submit = async (event) => {
    event.preventDefault();
    if (isBusiness) {
      const found = validate(business, businessRules);
      setErrors(found);
      if (Object.keys(found).length) {
        event.currentTarget.elements.namedItem(Object.keys(found)[0])?.focus();
        return;
      }
    }
    setBusy(true);
    try {
      const details = isBusiness
        ? {
            businessName: business.businessName.trim(),
            contactName: business.contactName.trim() || form.name.trim(),
            phone: business.phone.trim(),
            emirate: business.emirate,
            area: business.area.trim(),
            address: business.address.trim(),
          }
        : null;
      await register(form.name.trim(), form.email.trim(), form.password, details);
      showAlert({ tone: 'success', title: 'Account created', text: isBusiness ? 'Our team will check your shop details, usually within one working day.' : 'Welcome to Ideal Pack.' });
      navigate(isBusiness ? '/account?tab=wholesale' : state?.from ?? '/account', { replace: true });
    } catch (err) {
      if (err.accountCreated) {
        showAlert({ tone: 'warning', title: 'Account created', text: err.message });
        navigate('/account', { replace: true, state });
      } else {
        showError(err.message, 'Account not created');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell title="Create your account" intro="Save your details for faster reordering, and buy wholesale packs with a business account." wide={isBusiness}>
      <Seo title="Create an account" noindex />
      {!isAuthConfigured && <AuthNotice>Accounts are coming soon. Please order on WhatsApp in the meantime.</AuthNotice>}
      <form onSubmit={submit} noValidate={isBusiness} className="space-y-4 short:space-y-3">
        {/* With a business account on desktop: your account on the left, shop details on the right,
            so the whole form fits on a laptop screen. Phones and tablets keep one column. */}
        <div className={isBusiness ? 'grid gap-4 lg:grid-cols-2 lg:items-start lg:gap-x-8' : ''}>
          <div className="space-y-4 short:space-y-3">
            <div className="grid gap-4 sm:grid-cols-2 short:gap-3">
              <Field label="Your name" icon={User} required autoComplete="name" {...bind('name')} />
              <Field label="Email" icon={Mail} type="email" required autoComplete="email" {...bind('email')} />
            </div>
            <Field label="Password" icon={Lock} type="password" required minLength={6} autoComplete="new-password" {...bind('password')} />

            <label className="flex cursor-pointer items-start gap-3 rounded-md border border-navy/15 px-3.5 py-2.5 transition-colors hover:border-blue/50">
              <input type="checkbox" checked={isBusiness} onChange={(event) => setIsBusiness(event.target.checked)} className="mt-1 size-4 accent-blue" />
              <span>
                <span className="flex items-center gap-2 text-[14.5px] font-bold text-navy">
                  <Store size={16} className="text-blue" aria-hidden="true" /> Business account
                </span>
                <span className="mt-0.5 block text-[13px] leading-snug text-ink/75">Add your shop details to request wholesale prices. Our team approves business accounts, usually within one working day.</span>
              </span>
            </label>
          </div>

          {isBusiness && (
            <BusinessFields
              values={business}
              errors={errors}
              onChange={(name, value) => {
                setBusiness((current) => ({ ...current, [name]: value }));
                if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
              }}
            />
          )}
        </div>

        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
      <p className="mt-4 text-center text-[14.5px] text-ink/75 short:mt-3">
        Already registered? <Link to="/login" state={state} className="font-semibold text-blue hover:text-navy">Sign in</Link>
      </p>
    </AuthShell>
  );
}
