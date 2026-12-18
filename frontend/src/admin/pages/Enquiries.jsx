import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Inbox, Mail, MessageCircle, Phone } from 'lucide-react';
import { toast } from '../../lib/alert';
import { dateTime, downloadCsv, statusLabel } from '../lib';
import { useAdminData, useSession } from '../useSession';
import { AButton, Badge, Card, Drawer, Empty, ErrorNote, FilterSelect, PageHeader, Pagination, SearchInput, Select, StatusBadge, Table, TableSkeleton, Tabs, Textarea, td } from '../ui';
import { usePaged } from '../hooks';

const STATUSES = ['new', 'in_progress', 'replied', 'closed'];
const TYPE_LABEL = { contact: 'Contact form', wholesale: 'Wholesale / quote', customization: 'Custom printing', newsletter: 'Newsletter' };
// Quote-list enquiries from the wholesale page start with "Quote request:".
const kindOf = (item) => (item.type === 'wholesale' && /^Quote request:/.test(item.message ?? '') ? 'Request a quote' : item.type === 'wholesale' ? 'Bulk order request' : TYPE_LABEL[item.type] ?? item.type);
const digits = (value) => String(value ?? '').replace(/[^\d]/g, '').replace(/^0/, '971');

function EnquiryDrawer({ enquiry, onClose, onChanged }) {
  const { call, can } = useSession();
  const [status, setStatus] = useState(enquiry.status);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      const updated = await call(`/enquiries/${enquiry.id}`, { method: 'PATCH', body: { status, note } });
      toast('Enquiry updated');
      setNote('');
      onChanged(updated);
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer title={enquiry.name ?? enquiry.email} subtitle={`${kindOf(enquiry)} · ${dateTime(enquiry.createdAt)}`} onClose={onClose}>
      <div className="space-y-4">
        <Card title="Contact">
          <p className="text-[13.5px] font-semibold">{enquiry.name}</p>
          {enquiry.details?.business && <p className="text-[13px] text-ink/70">{enquiry.details.business}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <AButton variant="secondary" size="sm" to={undefined} onClick={() => (window.location.href = `mailto:${enquiry.email}?subject=${encodeURIComponent('Your enquiry to Ideal Pack')}`)}><Mail size={14} /> {enquiry.email}</AButton>
            {enquiry.phone && <AButton variant="secondary" size="sm" onClick={() => (window.location.href = `tel:${enquiry.phone}`)}><Phone size={14} /> {enquiry.phone}</AButton>}
            {enquiry.phone && <AButton variant="secondary" size="sm" onClick={() => window.open(`https://wa.me/${digits(enquiry.phone)}`, '_blank', 'noopener')}><MessageCircle size={14} /> WhatsApp</AButton>}
          </div>
        </Card>
        {enquiry.message && (
          <Card title="Message">
            <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink/80">{enquiry.message}</p>
          </Card>
        )}
        {can('enquiries.write') && (
          <Card title="Status and notes">
            <Select label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
              {STATUSES.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
            </Select>
            <Textarea className="mt-3" label="Add an internal note" rows={3} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} hint="Only staff see notes." />
            <AButton className="mt-3" onClick={save} loading={busy} disabled={status === enquiry.status && !note.trim()}>Save</AButton>
          </Card>
        )}
        {(enquiry.notes ?? []).length > 0 && (
          <Card title="Notes">
            <ul className="space-y-3">
              {[...enquiry.notes].reverse().map((item, index) => (
                <li key={index} className="rounded-md bg-mist p-3 text-[13.5px]">
                  <p className="whitespace-pre-wrap">{item.text}</p>
                  <p className="mt-1 text-[12px] text-ink/50">{item.by} · {dateTime(item.at)}</p>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </Drawer>
  );
}

export default function Enquiries() {
  const { data, error, loading, reload, setData } = useAdminData('/enquiries');
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState('enquiries');
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [openId, setOpenId] = useState(null);
  const status = params.get('status') ?? '';

  const all = useMemo(() => data ?? [], [data]);
  const newsletter = all.filter((item) => item.type === 'newsletter');
  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return all.filter((item) => item.type !== 'newsletter' && (!status || item.status === status) && (!type || item.type === type) && (!term || `${item.name} ${item.email} ${item.phone} ${item.message} ${item.details?.business ?? ''}`.toLowerCase().includes(term)));
  }, [all, query, status, type]);
  const paged = usePaged(tab === 'newsletter' ? newsletter : rows, 25);
  const open = all.find((item) => item.id === openId);

  return (
    <>
      <PageHeader
        title="Enquiries"
        description="Contact messages, wholesale quotes and bulk order requests from the store."
        actions={<AButton variant="secondary" onClick={() => downloadCsv(`${tab}.csv`, tab === 'newsletter' ? newsletter : rows, tab === 'newsletter'
          ? [{ label: 'Email', value: (i) => i.email }, { label: 'Signed up', value: (i) => i.createdAt }, { label: 'Unsubscribed', value: (i) => i.unsubscribedAt ?? '' }]
          : [{ label: 'ID', value: (i) => i.id }, { label: 'Date', value: (i) => i.createdAt }, { label: 'Type', value: kindOf }, { label: 'Name', value: (i) => i.name }, { label: 'Business', value: (i) => i.details?.business ?? '' }, { label: 'Email', value: (i) => i.email }, { label: 'Phone', value: (i) => i.phone }, { label: 'Status', value: (i) => i.status }, { label: 'Message', value: (i) => i.message }])}><Download size={15} /> Export</AButton>}
      />
      <ErrorNote error={error} onRetry={reload} />
      <Card bodyClass="p-0">
        <div className="px-3 pt-1"><Tabs tabs={[['enquiries', 'Enquiries', rows.length], ['newsletter', 'Newsletter sign-ups', newsletter.length]]} value={tab} onChange={(value) => { setTab(value); paged.setPage(1); }} /></div>
        {tab === 'enquiries' && (
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
            <SearchInput value={query} onChange={setQuery} placeholder="Name, email, phone or message" className="min-w-[220px] flex-1" />
            <FilterSelect label="Status" value={status} onChange={(value) => setParams(value ? { status: value } : {}, { replace: true })}>
              <option value="">All statuses</option>
              {STATUSES.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
            </FilterSelect>
            <FilterSelect label="Type" value={type} onChange={setType}>
              <option value="">All types</option>
              <option value="contact">Contact form</option>
              <option value="wholesale">Wholesale, quotes and bulk orders</option>
              <option value="customization">Custom printing</option>
            </FilterSelect>
          </div>
        )}
        {loading ? (
          <TableSkeleton columns={5} />
        ) : tab === 'newsletter' ? (
          <>
            <Table head={['Email', 'Signed up', 'Subscription']} minWidth={520}>
              {paged.rows.map((item) => (
                <tr key={item.id}>
                  <td className={td}>{item.email}</td>
                  <td className={`${td} text-ink/60`}>{dateTime(item.createdAt)}</td>
                  <td className={`${td} ${item.unsubscribedAt ? 'text-red' : 'text-success'}`}>{item.unsubscribedAt ? `Unsubscribed ${dateTime(item.unsubscribedAt)}` : 'Subscribed'}</td>
                </tr>
              ))}
            </Table>
            {!newsletter.length && <Empty title="No sign-ups yet" />}
            <Pagination {...paged} onChange={paged.setPage} />
          </>
        ) : (
          <>
            <Table head={['From', 'Type', 'Message', 'Received', 'Status']} minWidth={860}>
              {paged.rows.map((item) => (
                <tr key={item.id} className="cursor-pointer hover:bg-mist/60" onClick={() => setOpenId(item.id)}>
                  <td className={td}><span className="block font-semibold">{item.name}</span><span className="block text-[12px] text-ink/55">{item.details?.business || item.email}</span></td>
                  <td className={td}><Badge tone={item.type === 'wholesale' ? 'navy' : 'blue'}>{kindOf(item)}</Badge></td>
                  <td className={`${td} max-w-md`}><span className="line-clamp-2 text-ink/70">{item.message}</span></td>
                  <td className={`${td} whitespace-nowrap text-ink/60`}>{dateTime(item.createdAt)}</td>
                  <td className={td}><StatusBadge status={item.status} /></td>
                </tr>
              ))}
            </Table>
            {!rows.length && <Empty icon={Inbox} title={all.length ? 'No enquiries match' : 'No enquiries yet'} />}
            <Pagination {...paged} onChange={paged.setPage} />
          </>
        )}
      </Card>
      {open && <EnquiryDrawer key={open.id + (open.updatedAt ?? '')} enquiry={open} onClose={() => setOpenId(null)} onChanged={(updated) => setData((list) => list.map((item) => (item.id === updated.id ? updated : item)))} />}
    </>
  );
}
