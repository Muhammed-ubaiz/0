import { useState } from 'react';
import { CheckCircle2, Loader2, Mail, Phone, User } from 'lucide-react';
import { useAuth } from '../../context/auth';
import { rules } from '../../lib/validation';
import Button from '../ui/Button';
import Field from '../ui/Field';

/** Name and phone. The email is the sign-in address and can't be changed here. */
export default function AccountProfile() {
  const { user, account, saveDetails, resetPassword } = useAuth();
  const [values, setValues] = useState({ name: account.profile?.name || user.displayName || '', phone: account.profile?.phone ?? '' });
  const [errors, setErrors] = useState({});
  const [state, setState] = useState({ status: 'idle', message: '' });
  const [reset, setReset] = useState('');

  const change = (name) => (event) => {
    setValues((current) => ({ ...current, [name]: event.target.value }));
    setErrors((current) => ({ ...current, [name]: undefined }));
    if (state.status !== 'saving') setState({ status: 'idle', message: '' });
  };

  const submit = async (event) => {
    event.preventDefault();
    const found = {};
    if (values.name.trim().length < 2) found.name = 'Please enter your name.';
    if (values.phone.trim() && rules.phone(values.phone)) found.phone = rules.phone(values.phone);
    setErrors(found);
    if (Object.keys(found).length) return;
    setState({ status: 'saving', message: '' });
    try {
      await saveDetails(values);
      setState({ status: 'saved', message: '' });
    } catch (error) {
      setState({ status: 'error', message: error.message });
    }
  };

  const sendReset = async () => {
    setReset('sending');
    try {
      await resetPassword(user.email);
    } catch {
      // The same answer either way.
    }
    setReset('sent');
  };

  return (
    <div className="space-y-6">
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your name" icon={User} required autoComplete="name" value={values.name} onChange={change('name')} error={errors.name} />
          <Field label="Phone" icon={Phone} type="tel" inputMode="tel" autoComplete="tel" placeholder="050 123 4567" value={values.phone} onChange={change('phone')} error={errors.phone} hint="Used for delivery calls." />
          <Field label="Email" icon={Mail} type="email" value={user.email ?? ''} readOnly disabled className="sm:col-span-2" hint="Your sign-in address." />
        </div>
        {state.status === 'error' && <p role="alert" className="rounded-md border border-red/30 px-4 py-3 text-[14px] font-medium text-red">{state.message}</p>}
        {state.status === 'saved' && <p role="status" className="flex items-center gap-2 text-[14.5px] font-semibold text-navy"><CheckCircle2 size={18} className="text-blue" aria-hidden="true" /> Your details are saved.</p>}
        <Button type="submit" disabled={state.status === 'saving'}>
          {state.status === 'saving' && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
          {state.status === 'saving' ? 'Saving…' : 'Save details'}
        </Button>
      </form>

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
