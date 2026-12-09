import { useState } from 'react';
import { BadgeCheck, CircleAlert, Clock, Loader2, Send, Store } from 'lucide-react';
import { useAuth } from '../../context/auth';
import { businessRules, emptyBusiness, validate } from '../../lib/validation';
import Button from '../ui/Button';
import BusinessFields from './BusinessFields';

const FIELD_ORDER = ['businessName', 'phone', 'area', 'address'];
const when = (iso) => (iso ? new Date(iso).toLocaleDateString('en-AE', { dateStyle: 'medium' }) : '');

function Details({ wholesale }) {
  return (
    <dl className="mt-4 grid gap-x-6 gap-y-2 rounded-md border border-line p-4 text-[14px] sm:grid-cols-2">
      <div><dt className="text-ink/60">Business</dt><dd className="font-semibold text-navy">{wholesale.businessName}</dd></div>
      <div><dt className="text-ink/60">Phone</dt><dd>{wholesale.phone}</dd></div>
      <div className="sm:col-span-2"><dt className="text-ink/60">Shop address</dt><dd>{[wholesale.address, wholesale.area, wholesale.emirate].filter(Boolean).join(', ')}</dd></div>
      {wholesale.tradeLicense && <div><dt className="text-ink/60">Trade licence</dt><dd>{wholesale.tradeLicense}</dd></div>}
    </dl>
  );
}

function RequestForm({ initial, onSent }) {
  const { user, saveBusiness } = useAuth();
  const [values, setValues] = useState(() => ({ ...emptyBusiness, contactName: user.displayName ?? '', ...(initial ?? {}) }));
  const [errors, setErrors] = useState({});
  const [state, setState] = useState({ status: 'idle', message: '' });

  const submit = async (event) => {
    event.preventDefault();
    const found = validate(values, businessRules);
    setErrors(found);
    const first = FIELD_ORDER.find((name) => found[name]);
    if (first) {
      event.currentTarget.elements.namedItem(first)?.focus();
      return;
    }
    setState({ status: 'saving', message: '' });
    try {
      await saveBusiness(values);
      onSent?.();
    } catch (error) {
      setState({ status: 'error', message: error.message || 'We couldn’t send your request. Please try again.' });
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <BusinessFields
        values={values}
        errors={errors}
        onChange={(name, value) => {
          setValues((current) => ({ ...current, [name]: value }));
          if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
          if (state.status !== 'saving') setState({ status: 'idle', message: '' });
        }}
      />
      {state.status === 'error' && <p role="alert" className="mt-4 rounded-md border border-red/30 px-4 py-3 text-[14px] font-medium text-red">{state.message}</p>}
      <Button type="submit" size="lg" className="mt-5" disabled={state.status === 'saving'}>
        {state.status === 'saving' ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <Send size={17} aria-hidden="true" />}
        {state.status === 'saving' ? 'Sending…' : 'Request a wholesale account'}
      </Button>
    </form>
  );
}

/** Wholesale access: request it with shop details; our team approves it. */
export default function AccountWholesale({ onApproved }) {
  const { account, withdrawWholesale } = useAuth();
  const wholesale = account.profile?.wholesale ?? { status: 'none' };
  const [withdrawing, setWithdrawing] = useState(false);
  const [error, setError] = useState('');

  if (wholesale.status === 'approved') {
    return (
      <div>
        <p className="flex items-center gap-2 rounded-md bg-sky px-4 py-3 text-[14.5px] font-semibold text-blue"><BadgeCheck size={19} aria-hidden="true" /> Your wholesale account is approved. Wholesale prices are unlocked.</p>
        <Details wholesale={wholesale} />
        <div className="mt-4 flex flex-wrap gap-2">
          <Button to="/wholesale">Shop wholesale packs</Button>
          <Button variant="outline" to="/contact">Change business details</Button>
        </div>
      </div>
    );
  }

  if (wholesale.status === 'pending') {
    return (
      <div>
        <p className="flex items-start gap-2 rounded-md bg-[#fff4dc] px-4 py-3 text-[14.5px] text-[#6b4500]">
          <Clock size={19} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span><span className="font-bold">Request received {when(wholesale.requestedAt)}.</span> Our team checks wholesale requests within one working day. You can keep shopping retail meanwhile.</span>
        </p>
        <Details wholesale={wholesale} />
        {error && <p role="alert" className="mt-3 text-[14px] font-medium text-red">{error}</p>}
        <Button
          variant="outline"
          className="mt-4"
          disabled={withdrawing}
          onClick={async () => {
            setWithdrawing(true);
            setError('');
            try {
              await withdrawWholesale();
            } catch (err) {
              setError(err.message);
            } finally {
              setWithdrawing(false);
            }
          }}
        >
          {withdrawing ? 'Withdrawing…' : 'Withdraw request'}
        </Button>
      </div>
    );
  }

  return (
    <div>
      {wholesale.status === 'rejected' ? (
        <p className="mb-5 flex items-start gap-2 rounded-md border border-red/25 bg-[#fdecee]/50 px-4 py-3 text-[14.5px] text-ink/80">
          <CircleAlert size={19} className="mt-0.5 shrink-0 text-red" aria-hidden="true" />
          <span><span className="font-bold text-navy">We couldn’t approve your last request.</span>{wholesale.note ? ` ${wholesale.note}` : ''} Check your details and send it again, or contact us.</span>
        </p>
      ) : (
        <p className="mb-5 flex items-start gap-2 text-[14.5px] leading-relaxed text-ink/75">
          <Store size={19} className="mt-0.5 shrink-0 text-blue" aria-hidden="true" />
          Wholesale packs and prices are for businesses. Send your shop details and our team will approve your account.
        </p>
      )}
      <RequestForm initial={wholesale.status === 'rejected' ? wholesale : null} onSent={onApproved} />
    </div>
  );
}
