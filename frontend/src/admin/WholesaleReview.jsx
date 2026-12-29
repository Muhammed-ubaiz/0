import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { toast } from '../lib/alert';
import { dateTime } from './lib';
import { useSession } from './useSession';
import { AButton, Badge, Card, Input } from './ui';
import { WHOLESALE } from './wholesale';

/** A customer's wholesale status as a badge, or a dash when they never applied. */
export function WholesaleBadge({ customer }) {
  const [tone, label] = WHOLESALE[customer.wholesale?.status] ?? [];
  return label ? <Badge tone={tone}>{label}</Badge> : <span className="text-ink/40">–</span>;
}

/** A customer's wholesale request: their shop details, and approve or reject (admins). */
export default function WholesaleReview({ customer, onChanged }) {
  const { call, can } = useSession();
  const w = customer.wholesale ?? { status: 'none' };
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  if (!w.businessName) return null;
  const decide = async (status) => {
    setBusy(status);
    try {
      const saved = await call(`/customers/${customer.uid}/wholesale`, { method: 'PATCH', body: { status, note } });
      toast(status === 'approved' ? 'Wholesale account approved' : 'Wholesale request rejected');
      onChanged(saved);
      setNote('');
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setBusy('');
    }
  };
  return (
    <Card title="Wholesale account" actions={<WholesaleBadge customer={customer} />}>
      <dl className="grid grid-cols-2 gap-3 text-[13.5px]">
        <div className="col-span-2"><dt className="text-ink/65">Business</dt><dd className="font-semibold">{w.businessName}</dd></div>
        <div><dt className="text-ink/65">Contact</dt><dd>{w.contactName || '–'}</dd></div>
        <div><dt className="text-ink/65">Phone</dt><dd>{w.phone || '–'}</dd></div>
        <div className="col-span-2"><dt className="text-ink/65">Shop address</dt><dd>{[w.address, w.area, w.emirate].filter(Boolean).join(', ')}</dd></div>
        {w.tradeLicense && <div><dt className="text-ink/65">Trade licence</dt><dd>{w.tradeLicense}</dd></div>}
        <div><dt className="text-ink/65">Requested</dt><dd>{dateTime(w.requestedAt)}</dd></div>
        {w.reviewedAt && <div className="col-span-2"><dt className="text-ink/65">Last decision</dt><dd>{dateTime(w.reviewedAt)} · {w.reviewedBy}{w.note ? ` · “${w.note}”` : ''}</dd></div>}
      </dl>
      {can('customers.write') && customer.uid ? (
        <div className="mt-4 border-t border-line pt-4">
          <Input label="Note to the customer (optional)" maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} hint="Shown on their account page, for example why a request wasn’t approved." />
          <div className="mt-3 flex flex-wrap gap-2">
            {w.status !== 'approved' && <AButton onClick={() => decide('approved')} loading={busy === 'approved'} disabled={Boolean(busy)}><Check size={15} /> Approve wholesale</AButton>}
            {w.status !== 'rejected' && <AButton variant="secondary" onClick={() => decide('rejected')} loading={busy === 'rejected'} disabled={Boolean(busy)}><X size={15} /> {w.status === 'approved' ? 'Remove wholesale access' : 'Reject'}</AButton>}
          </div>
        </div>
      ) : (
        <p className="mt-3 text-[12.5px] text-ink/65">Only admins can approve wholesale accounts.</p>
      )}
    </Card>
  );
}
