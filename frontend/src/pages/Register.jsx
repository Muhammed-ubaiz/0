import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Lock, Mail, Phone, Store, User } from 'lucide-react';
import BusinessFields from '../components/account/BusinessFields';
import AuthShell, { AuthNotice } from '../components/layout/AuthShell';
import Button from '../components/ui/Button';
import Field from '../components/ui/Field';
import PasswordStrength from '../components/ui/PasswordStrength';
import Seo from '../components/ui/Seo';
import { useAuth } from '../context/auth';
import { showAlert, showError } from '../lib/alert';
import { safeReturn } from '../lib/session';
import { businessRules, emptyBusiness, newPassword, rules, validate } from '../lib/validation';

const CHECKS = {
  name: rules.name,
  email: rules.email,
  phone: rules.phone,
  password: newPassword,
  confirm: (value, values) => (value && value === values.password ? '' : 'The two passwords don’t match.'),
  terms: (value) => (value ? '' : 'Please accept the terms to create an account.'),
};
// In the order they appear, so the first problem gets focus.
const FIELD_ORDER = ['name', 'email', 'phone', 'password', 'confirm', 'businessName', 'area', 'address', 'terms'];

export default function Register() {
  const { user, register, isAuthConfigured } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', confirm: '', terms: false });
  // A business account (shop name and address) can buy wholesale packs.
  const [isBusiness, setIsBusiness] = useState(false);
  const [business, setBusiness] = useState(emptyBusiness);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  if (user && !busy) return <Navigate to={safeReturn(state?.from, '/account')} replace />;

  const change = (name, value) => {
    setForm((current) => ({ ...current, [name]: value }));
    if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
  };
  const bind = (name) => ({ name, value: form[name], error: errors[name], onChange: (event) => change(name, event.target.value) });
  // The shop's phone is the account's until a different one is typed.
  const shop = { ...business, phone: business.phone || form.phone };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const found = { ...(isBusiness ? validate(shop, businessRules) : {}), ...validate(form, CHECKS) };
    setErrors(found);
    const first = FIELD_ORDER.find((name) => found[name]);
    if (first) {
      // With a business account two fields are called "phone"; the first is the account's.
      event.currentTarget.querySelector(`[name="${first}"]`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const details = isBusiness
        ? {
            businessName: shop.businessName.trim(),
            contactName: shop.contactName.trim() || form.name.trim(),
            phone: shop.phone.trim(),
            emirate: shop.emirate,
            area: shop.area.trim(),
            address: shop.address.trim(),
          }
        : null;
      const { verificationSent } = await register({ name: form.name.trim(), email: form.email.trim(), password: form.password, phone: form.phone.trim(), business: details });
      showAlert({
        tone: 'success',
        title: 'Account created',
        text: `${verificationSent ? `We’ve sent a link to ${form.email.trim()} to confirm your email address.` : 'We couldn’t send the link to confirm your email address. You can send it again from Profile in your account.'}${isBusiness ? ' Our team will check your shop details, usually within one working day.' : ''}`,
      });
      navigate(isBusiness ? '/account?tab=wholesale' : safeReturn(state?.from, '/account'), { replace: true });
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
    <AuthShell title="Create your account" intro="Save your details, keep your cart and follow your orders." wide={isBusiness}>
      <Seo title="Create an account" noindex />
      {!isAuthConfigured && <AuthNotice>Accounts are coming soon. Please order on WhatsApp in the meantime.</AuthNotice>}
      <form onSubmit={submit} noValidate className="space-y-4 short:space-y-3">
        {/* With a business account on desktop: your account on the left, shop details on the right,
            so the whole form fits on a laptop screen. Phones and tablets keep one column. */}
        <div className={isBusiness ? 'grid gap-4 lg:grid-cols-2 lg:items-start lg:gap-x-8' : ''}>
          <div className="space-y-4 short:space-y-3">
            <Field label="Full name" icon={User} required autoComplete="name" maxLength={100} {...bind('name')} />
            <div className="grid gap-4 sm:grid-cols-2 short:gap-3">
              <Field label="Email" icon={Mail} type="email" inputMode="email" required autoComplete="email" {...bind('email')} />
              <Field label="Phone" icon={Phone} type="tel" inputMode="tel" required autoComplete="tel" placeholder="050 123 4567" {...bind('phone')} />
            </div>
            <div>
              <div className="grid gap-4 sm:grid-cols-2 short:gap-3">
                <Field label="Password" icon={Lock} type="password" required autoComplete="new-password" {...bind('password')} />
                <Field label="Confirm password" icon={Lock} type="password" required autoComplete="new-password" {...bind('confirm')} />
              </div>
              <PasswordStrength value={form.password} />
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-md border border-navy/15 px-3.5 py-2.5 transition-colors hover:border-blue/50">
              <input type="checkbox" checked={isBusiness} onChange={(event) => setIsBusiness(event.target.checked)} className="mt-1 size-4 accent-blue" />
              <span>
                <span className="flex items-center gap-2 text-[14.5px] font-bold text-navy">
                  <Store size={16} className="text-blue" aria-hidden="true" /> Business account
                </span>
                <span className="mt-0.5 block text-[13px] leading-snug text-ink/75">Add your shop details to request wholesale prices.</span>
              </span>
            </label>
          </div>

          {isBusiness && (
            <BusinessFields
              values={shop}
              errors={errors}
              onChange={(name, value) => {
                setBusiness((current) => ({ ...current, [name]: value }));
                if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
              }}
            />
          )}
        </div>

        <div>
          <label className="flex cursor-pointer items-start gap-2.5 text-[13.5px] leading-relaxed text-ink/80">
            <input
              type="checkbox"
              name="terms"
              checked={form.terms}
              onChange={(event) => change('terms', event.target.checked)}
              aria-invalid={errors.terms ? true : undefined}
              aria-describedby={errors.terms ? 'register-terms-error' : undefined}
              className="mt-1 size-4 shrink-0 accent-blue"
            />
            <span>
              I agree to the <Link to="/terms" target="_blank" className="font-semibold text-blue hover:underline">Terms</Link> and{' '}
              <Link to="/privacy-policy" target="_blank" className="font-semibold text-blue hover:underline">Privacy Policy</Link>.
            </span>
          </label>
          {errors.terms && <p id="register-terms-error" className="mt-1 text-[13px] font-medium text-red">{errors.terms}</p>}
        </div>

        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
      <p className="mt-4 text-center text-[14.5px] text-ink/75 short:mt-3">
        Already have an account? <Link to="/login" state={state} className="font-semibold text-blue hover:text-navy">Sign in</Link>
      </p>
    </AuthShell>
  );
}
