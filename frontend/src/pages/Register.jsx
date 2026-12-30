import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Mail, Phone, Store, User } from 'lucide-react';
import AuthShell, { AuthNotice } from '../components/layout/AuthShell';
import Button from '../components/ui/Button';
import Field from '../components/ui/Field';
import PasswordStrength from '../components/ui/PasswordStrength';
import Seo from '../components/ui/Seo';
import { useAuth } from '../context/auth';
import { showAlert, showError } from '../lib/alert';
import { safeReturn } from '../lib/session';
import { newPassword, rules, validate } from '../lib/validation';

const CHECKS = {
  name: rules.name,
  email: rules.email,
  phone: rules.phone,
  password: newPassword,
  confirm: (value, values) => (value && value === values.password ? '' : 'The two passwords don’t match.'),
  terms: (value) => (value ? '' : 'Please accept the terms to create an account.'),
};
// In the order they appear, so the first problem gets focus.
const FIELD_ORDER = ['name', 'email', 'phone', 'password', 'confirm', 'terms'];

export default function Register() {
  const { user, account, register, isAuthConfigured } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', confirm: '', terms: false });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  // A wholesale account signed in here goes to the home page, never to a customer page.
  if (user && !busy) return <Navigate to={account.type === 'wholesale' ? '/' : safeReturn(state?.from, '/account')} replace />;

  const change = (name, value) => {
    setForm((current) => ({ ...current, [name]: value }));
    if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
  };
  const bind = (name) => ({ name, value: form[name], error: errors[name], onChange: (event) => change(name, event.target.value) });

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const found = validate(form, CHECKS);
    setErrors(found);
    const first = FIELD_ORDER.find((name) => found[name]);
    if (first) {
      event.currentTarget.querySelector(`[name="${first}"]`)?.focus();
      return;
    }
    setBusy(true);
    try {
      const { verificationSent } = await register({ name: form.name.trim(), email: form.email.trim(), password: form.password, phone: form.phone.trim() });
      showAlert({
        tone: 'success',
        title: 'Account created',
        // null: the server doesn't send confirmation emails yet.
        text: verificationSent === null ? 'You’re signed in.' : verificationSent ? `We’ve sent a link to ${form.email.trim()} to confirm your email address.` : 'We couldn’t send the link to confirm your email address. You can send it again from Profile in your account.',
      });
      navigate(safeReturn(state?.from, '/account'), { replace: true });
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
    <AuthShell title="Create your account" intro="Save your details, keep your cart and follow your orders.">
      <Seo title="Create an account" noindex />
      {!isAuthConfigured && <AuthNotice>Accounts are coming soon. Please order on WhatsApp in the meantime.</AuthNotice>}
      <form onSubmit={submit} noValidate className="space-y-4 short:space-y-3">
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

          {/* Wholesale buyers have their own, separate account. */}
          <Link to="/wholesale/signup" className="group flex items-start gap-3 rounded-md border border-navy/15 px-3.5 py-2.5 transition-colors hover:border-blue/50">
            <Store size={16} className="mt-1 shrink-0 text-blue" aria-hidden="true" />
            <span className="flex-1">
              <span className="block text-[14.5px] font-bold text-navy">Buying for a business?</span>
              <span className="mt-0.5 block text-[13px] leading-snug text-ink/75">Apply for a separate wholesale account for wholesale packs and prices.</span>
            </span>
            <ArrowRight size={16} className="mt-1 shrink-0 text-blue transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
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
