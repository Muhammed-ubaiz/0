import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, LayoutDashboard, Loader2, Lock, LogOut, Mail } from 'lucide-react';
import Field from '../../components/ui/Field';
import Seo from '../../components/ui/Seo';
import { useAuth } from '../../context/auth';
import { toast } from '../../lib/alert';
import { safeReturn } from '../../lib/session';
import { isEmail } from '../../lib/validation';
import WholesaleAuthLayout, { Notice } from './WholesaleAuthLayout';

const primary = 'group flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-navy text-[15px] font-bold text-white shadow-lift transition-colors hover:bg-brand disabled:opacity-70';
const secondary = 'flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-navy/20 bg-white text-[15px] font-bold text-navy transition-colors hover:border-navy/40 hover:bg-mist';

/** Wholesale sign-in: wholesale accounts only (a customer account is signed out again). */
export default function WholesaleLogin() {
  const { user, account, signIn, resetPassword, signOut, isAuthConfigured } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [email, setEmail] = useState(state?.created ?? '');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState(null);

  const submit = async (event) => {
    event.preventDefault();
    if (!isEmail(email) || !password) {
      setMessage({ tone: 'error', text: 'Enter your email address and password.' });
      return;
    }
    setBusy('password');
    setMessage(null);
    try {
      await signIn(email.trim(), password, remember, 'wholesale');
      toast('You’re signed in');
      navigate(safeReturn(state?.from, '/wholesale/dashboard'), { replace: true });
    } catch (err) {
      setMessage({ tone: 'error', text: err.message });
    } finally {
      setBusy(null);
    }
  };

  const forgot = async () => {
    if (!isEmail(email)) {
      setMessage({ tone: 'info', text: 'Enter your email address first, then choose “Forgot password?” again.' });
      return;
    }
    setBusy('reset');
    try {
      await resetPassword(email.trim());
      setMessage({ tone: 'success', text: `If an account exists for ${email.trim()}, we’ve sent a link to reset your password.` });
    } catch (err) {
      setMessage({ tone: 'error', text: err.message });
    } finally {
      setBusy(null);
    }
  };

  // Already signed in in this browser (and not in the middle of signing in here).
  if (user && !busy) {
    const wholesale = account.type === 'wholesale';
    return (
      <WholesaleAuthLayout title={wholesale ? 'You’re signed in' : 'Customer account signed in'} intro={wholesale ? `Signed in as ${user.email}.` : undefined}>
        <Seo title="Wholesale sign in" noindex />
        <div className="space-y-3">
          {account.status !== 'ready' ? (
            <p className="flex items-center gap-2 text-[14.5px] text-ink/75"><Loader2 size={17} className="animate-spin" aria-hidden="true" /> Checking your account…</p>
          ) : wholesale ? (
            <Link to="/wholesale/dashboard" className={primary}><LayoutDashboard size={18} aria-hidden="true" /> Go to my wholesale dashboard</Link>
          ) : (
            <Notice>This browser is signed in to the customer account {user.email}. Wholesale accounts are separate: sign out first to use yours.</Notice>
          )}
          <button type="button" onClick={signOut} className={secondary}><LogOut size={17} aria-hidden="true" /> Sign out</button>
        </div>
      </WholesaleAuthLayout>
    );
  }

  return (
    <WholesaleAuthLayout title="Wholesale sign in" intro="Sign in to your business account for wholesale packs, prices and your orders.">
      <Seo title="Wholesale sign in" noindex />
      <form onSubmit={submit} noValidate className="space-y-4">
        {!isAuthConfigured && <Notice>Accounts are coming soon. Please order on WhatsApp in the meantime.</Notice>}
        {state?.created && !message && (
          <Notice tone={state.warning ? 'info' : 'success'}>
            {state.warning || (
              <>
                <strong>Your wholesale account is created.</strong> Sign in to follow your application.
                {state.verificationSent ? ` We’ve also sent a link to ${state.created} to confirm your email address.` : ''}
              </>
            )}
          </Notice>
        )}
        {message && <Notice tone={message.tone}>{message.text}</Notice>}

        <Field label="Business email" icon={Mail} type="email" inputMode="email" required autoComplete="email" placeholder="you@business.ae" value={email} onChange={(event) => setEmail(event.target.value)} />
        <div>
          <Field label="Password" icon={Lock} type="password" required autoComplete="current-password" placeholder="Your password" value={password} onChange={(event) => setPassword(event.target.value)} />
          <div className="mt-2 flex items-center justify-between">
            <label className="flex cursor-pointer items-center gap-2 text-[13.5px] text-ink/80">
              <input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} className="size-4 accent-blue" />
              Remember me
            </label>
            <button type="button" onClick={forgot} disabled={busy === 'reset'} className="text-[13px] font-semibold text-blue hover:text-navy hover:underline">
              {busy === 'reset' ? 'Sending…' : 'Forgot password?'}
            </button>
          </div>
        </div>

        <button type="submit" disabled={busy !== null} className={primary}>
          {busy === 'password' ? <><Loader2 size={18} className="animate-spin" aria-hidden="true" /> Signing in…</> : <>Sign in <ArrowRight size={18} className="transition-transform group-hover:translate-x-1" aria-hidden="true" /></>}
        </button>
      </form>

      <div className="mt-6 rounded-2xl bg-white p-4 ring-1 ring-line">
        <p className="text-[14.5px] font-bold text-navy">New to Ideal Pack Wholesale?</p>
        <p className="mt-0.5 text-[13.5px] text-ink/70">Apply with your shop details. Our team approves business accounts, usually within one working day.</p>
        <Link to="/wholesale/signup" className="mt-3 inline-flex items-center gap-1.5 text-[14px] font-bold text-blue hover:text-navy">Apply for a wholesale account <ArrowRight size={15} aria-hidden="true" /></Link>
      </div>
      <p className="mt-4 text-center text-[13.5px] text-ink/70">
        Shopping for yourself? <Link to="/login" className="font-semibold text-blue hover:underline">Customer sign in</Link>
      </p>
    </WholesaleAuthLayout>
  );
}
