import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, LayoutDashboard, Loader2, Lock, LogOut, Mail, Phone, User } from 'lucide-react';
import BusinessFields from '../../components/account/BusinessFields';
import Field from '../../components/ui/Field';
import PasswordStrength from '../../components/ui/PasswordStrength';
import Seo from '../../components/ui/Seo';
import { useAuth } from '../../context/auth';
import { businessRules, emptyBusiness, newPassword, rules, validate } from '../../lib/validation';
import WholesaleAuthLayout, { Notice } from './WholesaleAuthLayout';

const CHECKS = {
  name: rules.name,
  email: rules.email,
  phone: rules.phone,
  password: newPassword,
  confirm: (value, values) => (value && value === values.password ? '' : 'The two passwords don’t match.'),
  terms: (value) => (value ? '' : 'Please accept the terms to apply.'),
};
// In the order they appear, so the first problem gets focus.
const FIELD_ORDER = ['name', 'email', 'phone', 'password', 'confirm', 'businessName', 'tradeLicense', 'area', 'address', 'terms'];
const heading = 'text-[12.5px] font-bold uppercase tracking-[0.1em] text-ink/55';

/**
 * Wholesale sign-up: a separate wholesale account plus the shop details as its application.
 * Nobody is left signed in afterwards: the business signs in on the wholesale sign-in page.
 */
export default function WholesaleSignup() {
  const { user, account, registerWholesale, signOut, isAuthConfigured } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', confirm: '', terms: false });
  const [business, setBusiness] = useState({ ...emptyBusiness, tradeLicense: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');

  const change = (name, value) => {
    setForm((current) => ({ ...current, [name]: value }));
    if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
  };
  const bind = (name) => ({ name, value: form[name], error: errors[name], onChange: (event) => change(name, event.target.value) });
  // The account's name and phone are the shop's contact details.
  const shop = { ...business, contactName: form.name, phone: form.phone };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const found = { ...validate(shop, businessRules), ...validate(form, CHECKS) };
    setErrors(found);
    setFailure('');
    const first = FIELD_ORDER.find((name) => found[name]);
    if (first) {
      event.currentTarget.querySelector(`[name="${first}"]`)?.focus();
      return;
    }
    setBusy(true);
    const email = form.email.trim();
    try {
      const { verificationSent } = await registerWholesale({
        name: form.name.trim(),
        email,
        password: form.password,
        phone: form.phone.trim(),
        business: {
          businessName: shop.businessName.trim(),
          contactName: form.name.trim(),
          phone: form.phone.trim(),
          emirate: shop.emirate,
          area: shop.area.trim(),
          address: shop.address.trim(),
          tradeLicense: (shop.tradeLicense ?? '').trim(),
        },
      });
      navigate('/wholesale/login', { replace: true, state: { created: email, verificationSent } });
    } catch (err) {
      if (err.accountCreated) {
        navigate('/wholesale/login', { replace: true, state: { created: email, warning: err.message } });
        return;
      }
      setFailure(err.code === 'email_taken'
        ? 'This email already has an account. If it’s your wholesale account, sign in instead. Customer and wholesale accounts are separate, so use a different email for your business.'
        : err.message);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  };

  // Signed in already (not while this form is creating the account).
  if (user && !busy) {
    const wholesale = account.type === 'wholesale';
    return (
      <WholesaleAuthLayout title="Apply for a wholesale account">
        <Seo title="Wholesale sign-up" noindex />
        <div className="max-w-[440px] space-y-3">
          <Notice>
            {wholesale
              ? `You’re signed in to the wholesale account ${user.email}. Your application is in your dashboard.`
              : `This browser is signed in to the customer account ${user.email}. Wholesale accounts are separate: sign out first, then apply with your business email.`}
          </Notice>
          {wholesale && (
            <Link to="/wholesale/dashboard" className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-navy text-[15px] font-bold text-white hover:bg-brand"><LayoutDashboard size={18} aria-hidden="true" /> Go to my wholesale dashboard</Link>
          )}
          <button type="button" onClick={signOut} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-navy/20 bg-white text-[15px] font-bold text-navy hover:bg-mist"><LogOut size={17} aria-hidden="true" /> Sign out</button>
        </div>
      </WholesaleAuthLayout>
    );
  }

  return (
    <WholesaleAuthLayout wide title="Apply for a wholesale account" intro="Create your business account with your shop details. Our team checks every application, usually within one working day.">
      <Seo title="Wholesale sign-up" noindex />
      <form onSubmit={submit} noValidate className="space-y-5">
        {!isAuthConfigured && <Notice>Accounts are coming soon. Please order on WhatsApp in the meantime.</Notice>}
        {failure && <Notice tone="error">{failure}</Notice>}

        <div className="rounded-2xl bg-white p-4 shadow-card ring-1 ring-line sm:p-6">
          <div className="grid gap-6 lg:grid-cols-2 lg:gap-x-8">
            <div className="space-y-4">
              <h2 className={heading}>Your details</h2>
              <Field label="Full name" icon={User} required autoComplete="name" maxLength={100} {...bind('name')} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Business email" icon={Mail} type="email" inputMode="email" required autoComplete="email" {...bind('email')} />
                <Field label="Phone" icon={Phone} type="tel" inputMode="tel" required autoComplete="tel" placeholder="050 123 4567" {...bind('phone')} />
              </div>
              <div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Password" icon={Lock} type="password" required autoComplete="new-password" {...bind('password')} />
                  <Field label="Confirm password" icon={Lock} type="password" required autoComplete="new-password" {...bind('confirm')} />
                </div>
                <PasswordStrength value={form.password} />
              </div>
            </div>
            <div className="space-y-4">
              <h2 className={heading}>Your business</h2>
              <BusinessFields
                values={shop}
                errors={errors}
                lean
                onChange={(name, value) => {
                  setBusiness((current) => ({ ...current, [name]: value }));
                  if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
                }}
              />
            </div>
          </div>
        </div>

        <div>
          <label className="flex cursor-pointer items-start gap-2.5 text-[13.5px] leading-relaxed text-ink/80">
            <input
              type="checkbox"
              name="terms"
              checked={form.terms}
              onChange={(event) => change('terms', event.target.checked)}
              aria-invalid={errors.terms ? true : undefined}
              aria-describedby={errors.terms ? 'wholesale-terms-error' : undefined}
              className="mt-1 size-4 shrink-0 accent-blue"
            />
            <span>
              I agree to the <Link to="/terms" target="_blank" className="font-semibold text-blue hover:underline">Terms</Link> and{' '}
              <Link to="/privacy-policy" target="_blank" className="font-semibold text-blue hover:underline">Privacy Policy</Link>.
            </span>
          </label>
          {errors.terms && <p id="wholesale-terms-error" className="mt-1 text-[13px] font-medium text-red">{errors.terms}</p>}
        </div>

        <div className="flex flex-col-reverse items-center gap-4 sm:flex-row sm:justify-between">
          <p className="text-[14px] text-ink/75">
            Already applied? <Link to="/wholesale/login" className="font-semibold text-blue hover:text-navy">Wholesale sign in</Link>
          </p>
          <button type="submit" disabled={busy} className="group flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-navy px-7 text-[15px] font-bold text-white shadow-lift transition-colors hover:bg-brand disabled:opacity-70 sm:w-auto">
            {busy ? <><Loader2 size={18} className="animate-spin" aria-hidden="true" /> Creating account…</> : <>Create account and apply <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" aria-hidden="true" /></>}
          </button>
        </div>
        <p className="text-center text-[13.5px] text-ink/70 sm:text-left">
          Shopping for yourself? <Link to="/register" className="font-semibold text-blue hover:underline">Create a customer account</Link>
        </p>
      </form>
    </WholesaleAuthLayout>
  );
}
