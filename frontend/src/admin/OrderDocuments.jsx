import { useCallback, useEffect, useState } from 'react';
import { Download, FileText, Mail, Printer, RefreshCw, Send } from 'lucide-react';
import { saveBlob } from '../lib/api';
import { toast } from '../lib/toast';
import { EMAIL_TYPES, dateTime } from './lib';
import { useSession } from './useSession';
import { AButton, Badge, Card } from './ui';

// The queue's "sending" is shown as Pending: it either becomes Sent or Failed within seconds.
export const EmailStatus = ({ email }) => {
  if (email.status === 'sent') return <Badge tone="green">Sent</Badge>;
  if (email.status === 'failed') return <Badge tone="red">Failed</Badge>;
  return <Badge tone="amber">Pending</Badge>;
};

export function EmailRow({ email, onRetry, retrying }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-2 px-4 py-2.5 text-[13px]">
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2 font-semibold">{EMAIL_TYPES[email.type] ?? email.type} <EmailStatus email={email} /></span>
        <span className="block break-all text-[12px] text-ink/60">To {email.to?.join(', ') || '—'}{email.redirectedTo ? ` (test inbox ${email.redirectedTo})` : ''}</span>
        <span className="block text-[12px] text-ink/50">
          {dateTime(email.sentAt ?? email.updatedAt ?? email.createdAt)}
          {email.attempts > 1 && ` · ${email.attempts} attempts`}
          {email.attachments?.length ? ` · ${email.attachments.join(', ')}` : ''}
        </span>
        {email.status === 'failed' && email.lastError && <span className="mt-1 block rounded bg-[#fdeef0] px-2 py-1 text-[12px] text-[#8a0f18]">{email.lastError}{email.nextAttemptAt ? ` · next try ${dateTime(email.nextAttemptAt)}` : ''}</span>}
      </span>
      {onRetry && email.status !== 'sent' && (
        <AButton size="sm" variant="secondary" onClick={() => onRetry(email)} loading={retrying}><RefreshCw size={13} /> Retry</AButton>
      )}
    </li>
  );
}

/** One document (invoice or credit note) with download, print and resend. */
function DocumentRow({ order, kind, doc, writable }) {
  const { server, serverFile } = useSession();
  const [busy, setBusy] = useState('');
  const query = kind === 'credit_note' ? '?doc=credit-note' : '';
  const label = kind === 'credit_note' ? 'Credit note' : 'Invoice';
  const run = async (key, fn) => {
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      toast(err.unavailable ? 'The order server isn’t reachable, so the PDF can’t be made here.' : err.message, { tone: 'error' });
    } finally {
      setBusy('');
    }
  };
  const file = (inline) => serverFile(`/orders/${encodeURIComponent(order.id)}/invoice.pdf${query}${inline ? `${query ? '&' : '?'}inline=1` : ''}`);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line px-3 py-2.5">
      <span className="flex items-center gap-2.5 text-[13.5px]">
        <FileText size={17} className="text-blue" aria-hidden="true" />
        <span>
          <span className="block font-semibold">{label} {doc.number}</span>
          <span className="block text-[12px] text-ink/55">Issued {dateTime(doc.issuedAt)}</span>
        </span>
      </span>
      <span className="flex flex-wrap gap-1.5">
        <AButton size="sm" variant="secondary" loading={busy === 'download'} onClick={() => run('download', async () => saveBlob(await file(false), `${doc.number}.pdf`))}><Download size={13} /> Download</AButton>
        <AButton size="sm" variant="secondary" loading={busy === 'print'} onClick={() => run('print', async () => saveBlob(await file(true), `${doc.number}.pdf`, { open: true }))} title="Opens the PDF in a new tab; print it from there"><Printer size={13} /> Print</AButton>
        {writable && (
          <AButton size="sm" variant="secondary" loading={busy === 'resend'} onClick={() => run('resend', async () => {
            const result = await server(`/orders/${encodeURIComponent(order.id)}/invoice/resend`, { method: 'POST', body: { type: kind } });
            toast(result.status === 'sent' ? `${label} emailed to ${order.customer?.email}` : result.status === 'disabled' ? 'Invoice emails are switched off in Settings → Emails & invoices.' : `${label} email failed: ${result.error ?? 'see the email history below'}`, { tone: result.status === 'sent' ? 'success' : 'error' });
          })}><Send size={13} /> Resend</AButton>
        )}
      </span>
    </div>
  );
}

/** The order panel's invoice and email section. Everything here comes from the order server. */
export default function OrderDocuments({ order, onChanged }) {
  const { server, can } = useSession();
  const writable = can('orders.write');
  const [state, setState] = useState({ status: 'loading', emails: [], error: null });
  const [busy, setBusy] = useState('');

  const load = useCallback(() => server(`/emails?orderId=${encodeURIComponent(order.id)}`).then(
    (data) => setState({ status: 'ready', emails: data.emails, error: null }),
    (error) => setState({ status: 'error', emails: [], error }),
  ), [server, order.id]);
  useEffect(() => {
    load();
  }, [load, order.updatedAt, order.invoice?.number, order.creditNote?.number]);

  const issue = async () => {
    setBusy('issue');
    try {
      const result = await server(`/orders/${encodeURIComponent(order.id)}/invoice`, { method: 'POST' });
      toast(result.email?.status === 'sent' ? `Invoice ${result.invoice.number} issued and emailed` : `Invoice ${result.invoice.number} issued`);
      onChanged({ ...order, invoice: result.invoice });
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setBusy('');
    }
  };

  const retry = async (email) => {
    setBusy(email.id);
    try {
      const result = await server(`/emails/${encodeURIComponent(email.id)}/retry`, { method: 'POST' });
      toast(result.status === 'sent' ? 'Email sent' : `Still failing: ${result.error ?? 'see the error below'}`, { tone: result.status === 'sent' ? 'success' : 'error' });
      load();
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setBusy('');
    }
  };

  const offline = state.status === 'error' && state.error?.unavailable;
  const canIssue = writable && !order.invoice?.number && !['pending', 'cancelled', 'returned'].includes(order.orderStatus);

  return (
    <Card title="Invoice and emails">
      <div className="space-y-3">
        {offline && (
          <p className="rounded-lg bg-[#fff4dc] px-3 py-2 text-[12.5px] text-[#5c3b00]">
            Invoices and emails need the order server, which isn’t reachable from here. On the free Firebase plan the server isn’t deployed yet; they work once it is.
          </p>
        )}
        {order.invoice?.number && <DocumentRow order={order} kind="invoice" doc={order.invoice} writable={writable} />}
        {order.creditNote?.number && <DocumentRow order={order} kind="credit_note" doc={order.creditNote} writable={writable} />}
        {!order.invoice?.number && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-mist px-3 py-2.5 text-[12.5px] text-ink/70">
            <span>
              {['cancelled', 'returned'].includes(order.orderStatus)
                ? 'This order was not invoiced.'
                : 'The invoice is issued and emailed automatically when the order is delivered or marked paid.'}
            </span>
            {canIssue && !offline && <AButton size="sm" onClick={issue} loading={busy === 'issue'}><FileText size={13} /> Issue invoice now</AButton>}
          </div>
        )}

        <div>
          <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wide text-ink/50"><Mail size={13} aria-hidden="true" /> Email history</p>
          {state.status === 'loading' && <p className="text-[13px] text-ink/50">Loading…</p>}
          {state.status === 'error' && !offline && <p className="text-[13px] text-red">{state.error.message}</p>}
          {state.status === 'ready' && (state.emails.length ? (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {state.emails.map((email) => <EmailRow key={email.id} email={email} onRetry={writable ? retry : null} retrying={busy === email.id} />)}
            </ul>
          ) : <p className="text-[13px] text-ink/50">No emails for this order yet.</p>)}
        </div>
      </div>
    </Card>
  );
}
