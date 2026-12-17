import { useState } from 'react';
import { CheckCircle2, Loader2, Mail, Phone, User } from 'lucide-react';
import { useAuth } from '../../context/auth';
import { showAlert, showError, toast } from '../../lib/alert';
import { rules } from '../../lib/validation';
import Button from '../ui/Button';
import Field from '../ui/Field';

/** Name and phone. The email is the sign-in address and can't be changed here. */
export default function AccountProfile() {
  const { user, account, saveDetails, resetPassword, sendVerification } = useAuth();
  const [values, setValues] = useState({ name: account.profile?.name || user.displayName || '', phone: account.profile?.phone ?? '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [reset, setReset] = useState('');
  const [verify, setVerify] = useState('');

  const change = (name) => (event) => {
    setValues((current) => ({ ...current, [name]: event.target.value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
  };

  const submit = async (event) => {
    event.preventDefault();
    const found = {};
    if (values.name.trim().length < 2) found.name = 'Please enter your name.';
    if (values.phone.trim() && rules.phone(values.phone)) found.phone = rules.phone(values.phone);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      await saveDetails(values);
      toast('Your details are saved');
    } catch (error) {
      showError(error.message, 'Details not saved');
    } finally {
      setSaving(false);
    }
  };

  const sendReset = async () => {
    setReset('sending');
    try {
      await resetPassword(user.email);
    } catch (error) {
      setReset('');
      showError(error.message, 'Reset link not sent');
      return;
    }
    setReset('sent');
    showAlert({ tone: 'success', title: 'Check your email', text: `We’ve sent a password reset link to ${user.email}.` });
  };

  const confirmEmail = async () => {
    setVerify('sending');
    try {
      await sendVerification();
      setVerify('sent');
    } catch (error) {
      setVerify('');
      showError(error.message, 'Confirmation link not sent');
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your name" icon={User} required autoComplete="name" value={values.name} onChange={change('name')} error={errors.name} />
          <Field label="Phone" icon={Phone} type="tel" inputMode="tel" autoComplete="tel" placeholder="050 123 4567" value={values.phone} onChange={change('phone')} error={errors.phone} hint="Used for delivery calls." />
          <Field label="Email" icon={Mail} type="email" value={user.email ?? ''} readOnly disabled className="sm:col-span-2" hint="Your sign-in address." />
        </div>
        <Button type="submit" disabled={saving}>
          {saving && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
          {saving ? 'Saving…' : 'Save details'}
        </Button>
      </form>

      {!user.emailVerified && (
        <div className="rounded-md border border-line p-4">
          <p className="text-[14.5px] font-semibold text-navy">Confirm your email</p>
          <p className="mt-1 text-[14px] text-ink/70">Open the link we emailed you to confirm {user.email}, then refresh this page.</p>
          {verify === 'sent' ? (
            <p role="status" className="mt-3 flex items-center gap-2 text-[14px] font-semibold text-navy"><CheckCircle2 size={17} className="text-blue" aria-hidden="true" /> We’ve sent a new link.</p>
          ) : (
            <Button size="sm" variant="outline" className="mt-3" onClick={confirmEmail} disabled={verify === 'sending'}>
              {verify === 'sending' ? 'Sending…' : 'Send the link again'}
            </Button>
          )}
        </div>
      )}

      <div className="rounded-md border border-line p-4">
        <p className="text-[14.5px] font-semibold text-navy">Password</p>
        <p className="mt-1 text-[14px] text-ink/70">We’ll email you a secure link to set a new password.</p>
        {reset === 'sent' ? (
          <p role="status" className="mt-3 flex items-center gap-2 text-[14px] font-semibold text-navy"><CheckCircle2 size={17} className="text-blue" aria-hidden="true" /> Check {user.email} for the reset link.</p>
        ) : (
          <Button size="sm" variant="outline" className="mt-3" onClick={sendReset} disabled={reset === 'sending'}>
            {reset === 'sending' ? 'Sending…' : 'Email me a reset link'}
          </Button>
        )}
      </div>
    </div>
  );
}
