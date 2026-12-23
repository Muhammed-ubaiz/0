import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Info, ShieldCheck } from 'lucide-react';
import { contact } from '../../data/site';
import { showAlert } from '../../lib/alert';
import { api } from '../../lib/api';
import { isEmail } from '../../lib/validation';

// Addresses this browser has already signed up, so a second sign-up says so instead of adding a duplicate.
const KEY = 'idealpack_newsletter';
const signedUp = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
};
const remember = (email) => {
  try {
    localStorage.setItem(KEY, JSON.stringify([...new Set([...signedUp(), email])].slice(-10)));
  } catch {
    // Storage blocked: nothing to remember.
  }
};

/**
 * Newsletter sign-up on a dark background (the footer and the homepage band). Saves the address as a
 * newsletter enquiry through the order server; when that can't be reached it says how to sign up by email.
 */
export default function NewsletterForm({ className = '', privacy = 'short', button = 'light' }) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [state, setState] = useState('idle'); // idle | sending | done | already | error
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    const address = email.trim().toLowerCase();
    if (!isEmail(address)) {
      setError('Please enter a valid email address.');
      return;
    }
    setError('');
    if (signedUp().includes(address)) {
      setState('already');
      return;
    }
    setState('sending');
    try {
      await api('/api/inquiries', { method: 'POST', body: { type: 'newsletter', email: address } });
      remember(address);
      setState('done');
      showAlert({ tone: 'success', title: 'Thanks, you’re on the list' });
    } catch {
      setState('error');
      showAlert({ tone: 'error', title: 'Sign-up failed', text: `We couldn’t sign you up online. Email ${contact.email} and we’ll add you.` });
    }
  };

  if (state === 'done' || state === 'already') {
    return (
      <p role="status" className={`flex items-center gap-2 text-[15px] font-semibold text-white ${className}`}>
        {state === 'done' ? <Check size={18} aria-hidden="true" /> : <Info size={18} aria-hidden="true" />}
        {state === 'done' ? 'Thanks, you’re on the list.' : 'This email is already subscribed. Thank you!'}
      </p>
    );
  }

  return (
    <form onSubmit={submit} noValidate className={`w-full ${className}`}>
      <div className="flex gap-2 rounded-full bg-white p-1.5 shadow-[0_8px_24px_-12px_rgb(0_0_0/0.4)]">
        <label htmlFor={id} className="sr-only">Email address</label>
        <input
          id={id}
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setError('');
            if (state === 'error') setState('idle');
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || state === 'error' ? `${id}-message` : undefined}
          placeholder="Enter your email address"
          className="h-11 min-w-0 flex-1 rounded-full bg-transparent pl-4 text-[15px] text-ink outline-none placeholder:text-ink/50"
        />
        <button
          type="submit"
          disabled={state === 'sending'}
          className={`h-11 shrink-0 rounded-full px-5 text-[14px] font-bold transition-colors disabled:opacity-60 sm:px-6 ${
            button === 'light' ? 'bg-sky text-navy hover:bg-[#d6e5f7]' : 'bg-brand text-white hover:bg-navy'
          }`}
        >
          {state === 'sending' ? 'Subscribing…' : 'Subscribe'}
        </button>
      </div>
      {(error || state === 'error') && (
        <p id={`${id}-message`} role="alert" className="mt-2 text-[13.5px] text-white/90">
          {error || (
            <>
              We couldn’t sign you up online. Email{' '}
              <a href={`mailto:${contact.email}?subject=Newsletter`} className="font-semibold underline">{contact.email}</a> and we’ll add you.
            </>
          )}
        </p>
      )}
      <p className="mt-2.5 flex items-center gap-1.5 text-[12.5px] text-white/65">
        <ShieldCheck size={14} aria-hidden="true" />
        {privacy === 'short' ? 'We respect your privacy.' : 'We respect your privacy. No spam.'}{' '}
        <Link to="/unsubscribe" className="underline hover:text-white">Unsubscribe</Link> anytime.
      </p>
    </form>
  );
}
