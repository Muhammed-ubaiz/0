import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, FileText, Monitor, RefreshCw, Smartphone } from 'lucide-react';
import { saveBlob } from '../../lib/api';
import { toast } from '../../lib/alert';
import { EMAIL_TYPES } from '../lib';
import { EmailRow } from '../OrderDocuments';
import { useSession } from '../useSession';
import { AButton, Card, Empty, ErrorNote, Input, Select, Skeleton, Textarea, Toggle } from '../ui';

// The templates staff can switch off and preview, in the order customers meet them.
const TEMPLATES = [
  ['welcome', 'Welcome (new account)'],
  ['orderConfirmation', 'Order confirmation'],
  ['adminNewOrder', 'New order notification (staff)'],
  ['confirmed', 'Order confirmed'],
  ['processing', 'Order processing'],
  ['packed', 'Order packed'],
  ['shipped', 'Order shipped (with tracking)'],
  ['delivered', 'Order delivered'],
  ['delivery_failed', 'Delivery failed'],
  ['cancelled', 'Order cancelled'],
  ['returned', 'Order returned'],
  ['invoice', 'Invoice (PDF attached)'],
  ['enquiryAdmin', 'Enquiry notification (staff)'],
  ['wholesaleDecision', 'Wholesale approval or rejection'],
];

function ProviderStatus({ provider }) {
  if (!provider) return null;
  const ok = provider.configured;
  const Icon = ok ? CheckCircle2 : AlertTriangle;
  return (
    <div className={`flex items-start gap-2.5 rounded-lg px-3.5 py-3 text-[13px] ${ok ? 'bg-sky text-navy' : 'bg-[#fff4dc] text-[#5c3b00]'}`}>
      <Icon size={17} className="mt-px shrink-0" aria-hidden="true" />
      <div>
        {ok && provider.live && <p><strong>Sending with {provider.sending}</strong> from {provider.from}.</p>}
        {ok && !provider.live && <p><strong>Test mode:</strong> emails are saved to the server’s outbox folder and never sent.</p>}
        {!ok && <p><strong>Emails are not being sent.</strong> {provider.problem || 'No email provider is configured on the order server.'} They are kept as failed and can be retried once a provider is set up.</p>}
        {provider.redirectTo && <p className="mt-1">All emails go to the test inbox {provider.redirectTo} instead of customers.</p>}
        <p className="mt-1 text-[12px] opacity-80">The provider and its key are set on the server (EMAIL_PROVIDER, EMAIL_FROM and the provider key), never here.</p>
      </div>
    </div>
  );
}

function Preview() {
  const { server, serverFile } = useSession();
  const [key, setKey] = useState('orderConfirmation');
  const [width, setWidth] = useState(600);
  const [view, setView] = useState('html');
  const [state, setState] = useState({ status: 'loading' });
  useEffect(() => {
    let cancelled = false;
    server(`/emails/preview/${key}`).then(
      (email) => !cancelled && setState({ status: 'ready', email }),
      (error) => !cancelled && setState({ status: 'error', error }),
    );
    return () => {
      cancelled = true;
    };
  }, [server, key]);

  const samplePdf = async () => {
    try {
      saveBlob(await serverFile('/invoices/sample.pdf'), 'invoice-sample.pdf', { open: true });
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  };

  return (
    <Card title="Template previews" actions={<AButton size="sm" variant="secondary" onClick={samplePdf}><FileText size={13} /> Sample invoice PDF</AButton>}>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Select label="Template" value={key} onChange={(event) => { setKey(event.target.value); setState({ status: 'loading' }); }} className="min-w-56">
          {TEMPLATES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select>
        <span className="flex gap-1" role="group" aria-label="Preview width">
          <AButton size="sm" variant={width === 600 ? 'primary' : 'secondary'} onClick={() => setWidth(600)} aria-pressed={width === 600}><Monitor size={13} /> Desktop</AButton>
          <AButton size="sm" variant={width === 375 ? 'primary' : 'secondary'} onClick={() => setWidth(375)} aria-pressed={width === 375}><Smartphone size={13} /> Phone</AButton>
          <AButton size="sm" variant={view === 'text' ? 'primary' : 'secondary'} onClick={() => setView(view === 'text' ? 'html' : 'text')} aria-pressed={view === 'text'}><Eye size={13} /> Plain text</AButton>
        </span>
      </div>
      <p className="mb-2 text-[12px] text-ink/65">Sample data only; previews are never sent.</p>
      {state.status === 'loading' && <Skeleton className="h-96" />}
      {state.status === 'error' && <ErrorNote error={state.error} />}
      {state.status === 'ready' && (
        <div className="overflow-x-auto rounded-lg border border-line bg-mist p-3">
          <p className="mb-2 text-[13px]"><span className="text-ink/65">Subject:</span> <strong>{state.email.subject}</strong></p>
          {view === 'html' ? (
            <iframe title={`Preview: ${state.email.subject}`} srcDoc={state.email.html} sandbox="" className="mx-auto block h-[640px] rounded border border-line bg-white" style={{ width }} />
          ) : (
            <pre className="mx-auto max-w-[600px] whitespace-pre-wrap rounded border border-line bg-white p-4 font-mono text-[12.5px] leading-relaxed">{state.email.text}</pre>
          )}
        </div>
      )}
    </Card>
  );
}

function EmailLog({ writable }) {
  const { server } = useSession();
  const [state, setState] = useState({ status: 'loading', emails: [] });
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState('');
  const load = useCallback(() => server('/emails').then((data) => setState({ status: 'ready', emails: data.emails }), (error) => setState({ status: 'error', error, emails: [] })), [server]);
  useEffect(() => {
    load();
  }, [load]);

  const act = async (key, fn) => {
    setBusy(key);
    try {
      await fn();
      load();
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setBusy('');
    }
  };
  const shown = state.emails.filter((email) => !filter || (filter === 'pending' ? !['sent', 'failed'].includes(email.status) : email.status === filter));
  const failed = state.emails.filter((email) => email.status === 'failed').length;

  return (
    <Card
      title="Email history"
      bodyClass="p-0"
      actions={
        <span className="flex gap-1.5">
          <Select aria-label="Filter emails" value={filter} onChange={(event) => setFilter(event.target.value)} className="h-8">
            <option value="">All</option>
            <option value="sent">Sent</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed{failed ? ` (${failed})` : ''}</option>
          </Select>
          {writable && <AButton size="sm" variant="secondary" loading={busy === 'process'} onClick={() => act('process', async () => { const { results } = await server('/emails/process', { method: 'POST' }); toast(results.length ? `Retried ${results.length}: ${results.filter((r) => r.status === 'sent').length} sent` : 'No failed emails are due for a retry yet'); })}><RefreshCw size={13} /> Retry due</AButton>}
        </span>
      }
    >
      {state.status === 'loading' && <div className="p-4"><Skeleton className="h-40" /></div>}
      {state.status === 'error' && <div className="p-4"><ErrorNote error={state.error} onRetry={load} /></div>}
      {state.status === 'ready' && (shown.length ? (
        <ul className="divide-y divide-line">
          {shown.map((email) => (
            <EmailRow
              key={email.id}
              email={{ ...email, type: email.type }}
              retrying={busy === email.id}
              onRetry={writable ? (row) => act(row.id, async () => { const result = await server(`/emails/${encodeURIComponent(row.id)}/retry`, { method: 'POST' }); toast(result.status === 'sent' ? 'Email sent' : `Still failing: ${result.error}`, { tone: result.status === 'sent' ? 'success' : 'error' }); }) : null}
            />
          ))}
        </ul>
      ) : <Empty title="No emails" text={filter ? 'Nothing with this status.' : 'Emails appear here as orders, enquiries and accounts come in.'} />)}
      <p className="border-t border-line px-4 py-2 text-[11.5px] text-ink/65">Latest 300 · {Object.keys(EMAIL_TYPES).length} email types · failed emails are retried automatically (up to 5 times, with growing gaps) whenever staff update an order or open this list.</p>
    </Card>
  );
}

/** Settings → Emails & invoices. Everything here is stored and checked by the order server. */
export default function EmailSettings() {
  const { server, can } = useSession();
  const writable = can('settings.write');
  const [state, setState] = useState({ status: 'loading' });
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const load = useCallback(() => server('/notification-settings').then((data) => setState({ status: 'ready', ...data }), (error) => setState({ status: 'error', error })), [server]);
  useEffect(() => {
    load();
  }, [load]);

  if (state.status === 'loading') return <Skeleton className="h-96" />;
  if (state.status === 'error') {
    return state.error.unavailable ? (
      <Empty icon={AlertTriangle} title="The order server isn’t reachable" text="Emails and invoices are created by the order server. On the free Firebase plan it isn’t deployed yet, so these settings can only be changed where the server runs (locally, or after the production deployment)." />
    ) : <ErrorNote error={state.error} onRetry={load} />;
  }

  const form = draft ?? state.settings;
  const setEmail = (patch) => setDraft({ ...form, email: { ...form.email, ...patch } });
  const setInvoice = (patch) => setDraft({ ...form, invoice: { ...form.invoice, ...patch } });
  const invoiceField = (key) => ({ value: form.invoice[key] ?? '', onChange: (event) => setInvoice({ [key]: event.target.value }) });

  const save = async () => {
    setSaving(true);
    try {
      const saved = await server('/notification-settings', { method: 'PUT', body: form });
      setState({ status: 'ready', ...saved });
      setDraft(null);
      toast('Email and invoice settings saved');
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <ProviderStatus provider={state.provider} />
      <fieldset disabled={!writable} className="space-y-4">
        <Card title="Company details on invoices">
          {!form.invoice.trn && (
            <p className="mb-3 rounded-lg bg-[#fff4dc] px-3 py-2 text-[12.5px] text-[#5c3b00]">
              No Tax Registration Number (TRN) is set, so documents are titled “Invoice”, not “Tax Invoice”, and say why. Add your TRN only if the business is registered for VAT with the Federal Tax Authority.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Registered company name" placeholder="As on the trade licence" {...invoiceField('legalName')} hint="Leave empty to use the store name." />
            <Input label="Tax Registration Number (TRN)" inputMode="numeric" placeholder="15 digits" {...invoiceField('trn')} />
            <Textarea label="Registered address" rows={2} {...invoiceField('address')} hint="Leave empty to use the store address." className="sm:col-span-2" />
            <Input label="Trade licence number" {...invoiceField('tradeLicence')} />
            <Input label="Website on invoices" placeholder="https://" {...invoiceField('website')} />
            <Input label="Invoice number prefix" {...invoiceField('prefix')} hint="For example INV gives INV-000001. Numbers never repeat." />
            <Input label="Credit note prefix" {...invoiceField('creditPrefix')} />
            <Textarea label="Note at the bottom of invoices" rows={2} {...invoiceField('footer')} className="sm:col-span-2" hint="For example bank details or return terms." />
          </div>
        </Card>

        <Card title="Emails">
          <Toggle checked={form.email.enabled} onChange={(enabled) => setEmail({ enabled })} label="Send transactional emails" description="Order, account, enquiry and invoice emails. Newsletter emails are separate and not sent from here." />
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Input label="Sender name" placeholder="Ideal Pack" value={form.email.fromName} onChange={(event) => setEmail({ fromName: event.target.value })} hint="The sender address itself is set on the server." />
            <Input label="Reply-to address" type="email" placeholder="Store email" value={form.email.replyTo} onChange={(event) => setEmail({ replyTo: event.target.value })} />
            <Textarea label="Staff notification addresses" rows={2} value={(form.email.adminRecipients ?? []).join(', ')} onChange={(event) => setEmail({ adminRecipients: event.target.value })} hint="New orders and enquiries. Up to 5, separated by commas. Empty uses the store email." className="sm:col-span-2" />
          </div>
          <p className="mb-1 mt-4 text-[12px] font-bold uppercase tracking-wide text-ink/65">Which emails go out</p>
          <div className="grid gap-x-6 sm:grid-cols-2">
            {TEMPLATES.map(([key, label]) => (
              <Toggle key={key} checked={form.email.templates[key] !== false} onChange={(on) => setEmail({ templates: { ...form.email.templates, [key]: on } })} label={label} />
            ))}
          </div>
          <p className="mt-2 text-[12px] text-ink/65">Password reset emails are sent by Firebase Authentication (“Forgot password?” on the sign-in pages).</p>
        </Card>
      </fieldset>
      {writable && (
        <div className="flex justify-end gap-2">
          {draft && <AButton variant="secondary" onClick={() => setDraft(null)}>Discard changes</AButton>}
          <AButton onClick={save} loading={saving} disabled={!draft}>Save email and invoice settings</AButton>
        </div>
      )}
      <Preview />
      <EmailLog writable={can('orders.write')} />
    </div>
  );
}
