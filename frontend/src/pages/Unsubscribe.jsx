import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Loader2, MailX } from 'lucide-react';
import Button from '../components/ui/Button';
import Seo from '../components/ui/Seo';
import { contact } from '../data/site';
import { api } from '../lib/api';
import { isEmail } from '../lib/validation';

/** Newsletter opt-out. /unsubscribe?email=… fills in the address, for links in newsletter emails. */
export default function Unsubscribe() {
  const [params] = useSearchParams();
  const [email, setEmail] = useState(() => params.get('email') ?? '');
  const [state, setState] = useState('idle');
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    if (!isEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    setError('');
    setState('sending');
    try {
      await api('/api/newsletter/unsubscribe', { method: 'POST', body: { email: email.trim() } });
      setState('done');
    } catch (err) {
      setState('idle');
      setError(err?.status === 429 ? 'Too many tries. Please wait a few minutes.' : `We couldn’t update your subscription right now. Please try again, or email ${contact.email}.`);
    }
  };

  return (
    <>
      <Seo title="Unsubscribe from the newsletter" noindex />
      <div className="shell flex justify-center py-14 lg:py-20">
        <div className="w-full max-w-md rounded-xl border border-line bg-white p-6 text-center shadow-card sm:p-8">
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-sky text-brand">
            {state === 'done' ? <Check size={26} aria-hidden="true" /> : <MailX size={26} aria-hidden="true" />}
          </span>
          <h1 className="mt-4 text-[24px] font-bold text-navy">{state === 'done' ? 'You’re unsubscribed' : 'Unsubscribe'}</h1>
          {state === 'done' ? (
            <>
              <p role="status" className="mt-2 text-[15px] text-ink/75">You won’t receive our newsletter at <span className="font-semibold text-navy">{email.trim()}</span>. Emails about your orders still arrive as usual.</p>
              <Button to="/" className="mt-6">Back to the store</Button>
            </>
          ) : (
            <form onSubmit={submit} noValidate className="mt-5 text-left">
              <p className="mb-4 text-center text-[15px] text-ink/75">Enter your email address to stop receiving the Ideal Pack newsletter.</p>
              <label htmlFor="unsubscribe-email" className="mb-1.5 block text-[14px] font-semibold text-navy">Email address</label>
              <input
                id="unsubscribe-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'unsubscribe-error' : undefined}
                className={`h-11 w-full rounded-md border px-3 text-[15px] focus:border-blue focus:outline-none ${error ? 'border-red' : 'border-line'}`}
              />
              {error && <p id="unsubscribe-error" role="alert" className="mt-1.5 text-[13.5px] text-red">{error}</p>}
              <Button type="submit" className="mt-4 w-full" disabled={state === 'sending'}>
                {state === 'sending' && <Loader2 size={16} className="animate-spin" aria-hidden="true" />} Unsubscribe
              </Button>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
