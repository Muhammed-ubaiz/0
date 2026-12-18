import { useState } from 'react';
import { CheckCircle2, KeyRound, Loader2, Lock } from 'lucide-react';
import { useAuth } from '../../context/auth';
import { showAlert, showError, toast } from '../../lib/alert';
import { newPassword } from '../../lib/validation';
import Button from '../ui/Button';
import Field from '../ui/Field';
import PasswordStrength from '../ui/PasswordStrength';

/** Change password (with the current one), or a reset link by email. Google accounts have no password here. */
export default function AccountPassword() {
  const { user, changePassword, resetPassword } = useAuth();
  const hasPassword = user.providerData.some((provider) => provider.providerId === 'password');
  const [values, setValues] = useState({ current: '', next: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [reset, setReset] = useState('');

  const bind = (name) => ({
    name,
    value: values[name],
    error: errors[name],
    onChange: (event) => {
      setValues((current) => ({ ...current, [name]: event.target.value }));
      setErrors((current) => ({ ...current, [name]: undefined }));
    },
  });

  const submit = async (event) => {
    event.preventDefault();
    const found = {};
    if (!values.current) found.current = 'Please enter your current password.';
    const weak = newPassword(values.next);
    if (weak) found.next = weak;
    else if (values.next === values.current) found.next = 'Please choose a password you haven’t used here.';
    if (values.confirm !== values.next) found.confirm = 'The two passwords don’t match.';
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      await changePassword(values.current, values.next);
      setValues({ current: '', next: '', confirm: '' });
      toast('Your password is changed');
    } catch (error) {
      if (/current password/.test(error.message)) setErrors({ current: error.message });
      else showError(error.message, 'Password not changed');
    } finally {
      setBusy(false);
    }
  };

  const sendReset = async () => {
    setReset('sending');
    try {
      await resetPassword(user.email);
      setReset('sent');
      showAlert({ tone: 'success', title: 'Check your email', text: `We’ve sent a password reset link to ${user.email}.` });
    } catch (error) {
      setReset('');
      showError(error.message, 'Reset link not sent');
    }
  };

  if (!hasPassword) {
    return (
      <p className="flex items-start gap-2.5 rounded-lg bg-mist p-4 text-[14px] text-ink/75">
        <KeyRound size={18} className="mt-0.5 shrink-0 text-blue" aria-hidden="true" />
        You sign in with Google, so there’s no password to change here. Your Google account’s security settings apply.
      </p>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Current password" icon={Lock} type="password" required autoComplete="current-password" {...bind('current')} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="New password" icon={Lock} type="password" required autoComplete="new-password" {...bind('next')} />
        <Field label="Confirm new password" icon={Lock} type="password" required autoComplete="new-password" {...bind('confirm')} />
      </div>
      <PasswordStrength value={values.next} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" disabled={busy}>
          {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
          {busy ? 'Changing…' : 'Change password'}
        </Button>
        {reset === 'sent' ? (
          <span role="status" className="flex items-center gap-1.5 text-[13.5px] font-semibold text-navy"><CheckCircle2 size={16} className="text-blue" aria-hidden="true" /> Reset link sent to {user.email}</span>
        ) : (
          <button type="button" onClick={sendReset} disabled={reset === 'sending'} className="text-[13.5px] font-semibold text-blue hover:text-navy">
            {reset === 'sending' ? 'Sending…' : 'Forgot your current password? Email me a reset link'}
          </button>
        )}
      </div>
    </form>
  );
}
