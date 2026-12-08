import { useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import { useAuth } from '../../context/auth';
import AccountId from '../AccountId';
import { beginAdminSignIn, endAdminSignIn } from '../adminSignIn';
import { useSession } from '../useSession';

// Every "wrong email or password" answer from Firebase gets the same message, so the form
// never reveals which emails have accounts.
const BAD_CREDENTIALS = new Set(['auth/invalid-credential', 'auth/invalid-login-credentials', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email', 'auth/missing-password']);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Staff sign-in. There is no sign-up here: admin access is granted by an admin
// (Settings → Team) or with backend/scripts/set-role.js.
export default function AdminLogin() {
  const { signIn, resetPassword, signOut } = useAuth();
  const { status, isAuthConfigured, user, error: sessionError } = useSession();
  const { state } = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  // After Firebase accepts the password, the server still checks the role before the dashboard opens.
  const checking = Boolean(user) && status === 'loading';
  const working = busy || checking;

  if (status === 'ready') return <Navigate to={state?.from?.startsWith('/admin') ? state.from : '/admin'} replace />;

  const submit = async (event) => {
    event.preventDefault();
    if (!form.email.trim() || !form.password) {
      setMessage({ tone: 'error', text: 'Enter your email and password.' });
      return;
    }
    if (!EMAIL.test(form.email.trim())) {
      setMessage({ tone: 'error', text: 'Invalid username or password' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      // An account without access (or whose check failed) is signed out first, so only the new attempt's result shows.
      if (status === 'denied' || status === 'error') await signOut();
      // Kept in memory only: a refresh or a new tab asks for the password again.
      beginAdminSignIn();
      endAdminSignIn(await signIn(form.email.trim(), form.password, 'memory'));
    } catch (error) {
      // Network, rate-limit and setup problems keep their own message so they can be fixed.
      setMessage({ tone: 'error', text: BAD_CREDENTIALS.has(error.code) ? 'Invalid username or password' : error.message });
      setForm((current) => ({ ...current, password: '' }));
    } finally {
      endAdminSignIn();
      setBusy(false);
    }
  };

  const forgot = async () => {
    if (!form.email.trim()) {
      setMessage({ tone: 'error', text: 'Enter your email first, then choose “Forgot password”.' });
      return;
    }
    try {
      await resetPassword(form.email.trim());
    } catch {
      // Same answer either way, so the form doesn't reveal which emails have accounts.
    }
    setMessage({ tone: 'info', text: 'If this email has an account, a password reset link is on its way.' });
  };

  const input = 'h-11 w-full rounded-md border border-line bg-white pl-10 pr-3 text-[14.5px] text-ink placeholder:text-ink/40 focus:border-blue focus:outline-none focus:ring-2 focus:ring-blue/15';

  return (
    <div className="grid min-h-screen place-items-center bg-mist p-4" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div className="w-full max-w-[400px]">
        <div className="rounded-xl border border-line bg-white p-7 shadow-card sm:p-8">
          <img src="/logo-original.png" width="303" height="72" alt="Ideal Pack" className="mx-auto h-10 w-auto" />
          <h1 className="mt-6 text-center font-sans text-[20px] font-bold tracking-normal text-ink">Sign in to the admin dashboard</h1>
          <p className="mt-1 text-center text-[13.5px] text-ink/60">For Ideal Pack staff only.</p>

          {!isAuthConfigured && (
            <p role="alert" className="mt-5 rounded-md border border-[#f2a600]/40 bg-[#fff4dc] px-3 py-2.5 text-[13px] text-[#6b4500]">
              Sign-in is not set up on this site yet: add the Firebase web keys (VITE_FIREBASE_API_KEY, VITE_FIREBASE_APP_ID) and rebuild.
            </p>
          )}
          {(status === 'denied' || status === 'error') && !message && !busy && (
            <div role="alert" className="mt-5 rounded-md border border-red/30 bg-[#fdecee] px-3 py-2.5 text-[13px] text-[#8a0f18]">
              {status === 'denied'
                ? `${user?.email ?? 'This account'} doesn’t have admin access yet. An admin can give it a role in Settings → Team, using this account ID:`
                : sessionError}{' '}
              {status === 'denied' && <AccountId uid={user?.uid} />}
              <button type="button" className="mt-1 font-semibold underline" onClick={() => signOut()}>Use another account</button>
            </div>
          )}
          {message && (
            <p role={message.tone === 'error' ? 'alert' : 'status'} className={`mt-5 flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px] ${message.tone === 'error' ? 'bg-[#fdecee] text-[#8a0f18]' : 'bg-sky text-brand'}`}>
              <AlertCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {message.text}
            </p>
          )}

          <form onSubmit={submit} noValidate className="mt-5 space-y-4">
            <div>
              <label htmlFor="admin-email" className="mb-1 block text-[13px] font-semibold text-ink/80">Email address</label>
              <span className="relative block">
                <Mail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/40" aria-hidden="true" />
                <input id="admin-email" type="email" autoComplete="username" value={form.email} onChange={(event) => { setForm({ ...form, email: event.target.value }); setMessage(null); }} className={input} />
              </span>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label htmlFor="admin-password" className="text-[13px] font-semibold text-ink/80">Password</label>
                <button type="button" onClick={forgot} className="text-[12.5px] font-semibold text-blue hover:text-brand">Forgot password?</button>
              </div>
              <span className="relative block">
                <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/40" aria-hidden="true" />
                <input id="admin-password" type={show ? 'text' : 'password'} autoComplete="current-password" value={form.password} onChange={(event) => { setForm({ ...form, password: event.target.value }); setMessage(null); }} className={`${input} pr-11`} />
                <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded text-ink/50 hover:bg-mist hover:text-ink">
                  {show ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </span>
            </div>
            <button type="submit" disabled={working || !isAuthConfigured} aria-busy={working} className="flex h-11 w-full items-center justify-center gap-2 rounded-md bg-brand text-[14.5px] font-bold text-white transition-colors hover:bg-navy disabled:opacity-60">
              {working && <Loader2 size={17} className="animate-spin" aria-hidden="true" />}
              {checking ? 'Checking access…' : busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        </div>
        <p className="mt-4 text-center text-[12.5px] text-ink/50">Access is managed by your store’s admin.</p>
      </div>
    </div>
  );
}
