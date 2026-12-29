import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BadgeCheck, Clock, Store, XCircle } from 'lucide-react';
import ExportMenu from '../ExportMenu';
import { date, dateTime, number } from '../lib';
import { useAdminData, useSession } from '../useSession';
import { Card, Drawer, Empty, ErrorNote, PageHeader, Pagination, SearchInput, StatCard, Table, TableSkeleton, Tabs, td } from '../ui';
import { usePaged } from '../hooks';
import WholesaleReview, { WholesaleBadge } from '../WholesaleReview';
import { WHOLESALE } from '../wholesale';

const TABS = ['pending', 'approved', 'rejected', 'all'];
const TAB_LABELS = { pending: 'To review', approved: 'Approved', rejected: 'Not approved', all: 'All' };

/** Wholesale applications: businesses that sent their shop details, to approve or reject. */
export default function WholesaleApplications() {
  const { can } = useSession();
  const { data, error, loading, reload, setData } = useAdminData('/customers');
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('status')) ? params.get('status') : 'pending';
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(null);

  // Everyone who ever sent shop details (a withdrawn request has none left to review).
  const applications = useMemo(() => (data ?? []).filter((c) => c.wholesale?.businessName && WHOLESALE[c.wholesale.status]), [data]);
  const count = (status) => applications.filter((c) => c.wholesale.status === status).length;
  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return applications
      .filter((c) => (tab === 'all' || c.wholesale.status === tab)
        && (!term || `${c.wholesale.businessName} ${c.name} ${c.email} ${c.wholesale.phone ?? ''} ${c.wholesale.area ?? ''} ${c.wholesale.emirate ?? ''}`.toLowerCase().includes(term)))
      // Oldest request first when reviewing, newest first otherwise.
      .sort((a, b) => String(a.wholesale.requestedAt ?? '').localeCompare(String(b.wholesale.requestedAt ?? '')) * (tab === 'pending' ? 1 : -1));
  }, [applications, tab, query]);
  const paged = usePaged(rows, 25);
  const pending = count('pending');

  const columns = [
    { label: 'Business', value: (c) => c.wholesale.businessName }, { label: 'Contact', value: (c) => c.wholesale.contactName || c.name },
    { label: 'Email', value: (c) => c.email }, { label: 'Phone', value: (c) => c.wholesale.phone || c.phone },
    { label: 'Emirate', value: (c) => c.wholesale.emirate ?? '' }, { label: 'Area', value: (c) => c.wholesale.area ?? '' },
    { label: 'Shop address', value: (c) => c.wholesale.address ?? '' }, { label: 'Trade licence', value: (c) => c.wholesale.tradeLicense ?? '' },
    { label: 'Requested', value: (c) => c.wholesale.requestedAt?.slice(0, 10) ?? '' }, { label: 'Status', value: (c) => WHOLESALE[c.wholesale.status][1] },
  ];

  return (
    <>
      <PageHeader
        title="Wholesale applications"
        description="Businesses that applied for wholesale prices. Approving an application unlocks wholesale packs on their account straight away."
        actions={can('customers.write') && <ExportMenu filename="wholesale-applications" title="Wholesale applications" subtitle={`${number(rows.length)} applications`} rows={rows} columns={columns} summary={[['Applications', number(rows.length)]]} />}
      />
      <ErrorNote error={error} onRetry={reload} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="To review" value={loading ? '…' : number(pending)} note="Waiting for a decision" icon={Clock} tone={pending ? 'amber' : 'blue'} />
        <StatCard label="Approved" value={loading ? '…' : number(count('approved'))} note="Can buy wholesale" icon={BadgeCheck} tone="green" />
        <StatCard label="Not approved" value={loading ? '…' : number(count('rejected'))} note="Rejected or access removed" icon={XCircle} tone="red" />
        <StatCard label="All applications" value={loading ? '…' : number(applications.length)} note="Withdrawn requests left out" icon={Store} />
      </div>
      <Card bodyClass="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <Tabs
            tabs={TABS.map((key) => [key, TAB_LABELS[key], loading ? null : key === 'all' ? applications.length : count(key)])}
            value={tab}
            onChange={(key) => { setParams(key === 'pending' ? {} : { status: key }, { replace: true }); paged.setPage(1); }}
          />
          <SearchInput value={query} onChange={(value) => { setQuery(value); paged.setPage(1); }} placeholder="Business, name, email, phone or area" className="min-w-[220px] flex-1" />
        </div>
        {loading ? (
          <TableSkeleton columns={6} />
        ) : (
          <>
            <Table head={['Business', 'Contact', 'Phone', 'Location', 'Requested', 'Status']} minWidth={860}>
              {paged.rows.map((customer) => {
                const w = customer.wholesale;
                return (
                  <tr key={customer.key} className="cursor-pointer hover:bg-mist/60" onClick={() => setOpen(customer)}>
                    <td className={td}><span className="block font-semibold">{w.businessName}</span>{w.tradeLicense && <span className="block text-[12px] text-ink/65">Licence {w.tradeLicense}</span>}</td>
                    <td className={td}><span className="block">{w.contactName || customer.name || '—'}</span><span className="block text-[12px] text-ink/65">{customer.email}</span></td>
                    <td className={`${td} whitespace-nowrap`}>{w.phone || customer.phone || '–'}</td>
                    <td className={td}>{[w.area, w.emirate].filter(Boolean).join(', ') || '–'}</td>
                    <td className={`${td} whitespace-nowrap text-ink/65`} title={dateTime(w.requestedAt)}>{date(w.requestedAt)}</td>
                    <td className={td}><WholesaleBadge customer={customer} /></td>
                  </tr>
                );
              })}
            </Table>
            {!rows.length && (
              <Empty
                icon={Store}
                title={applications.length ? (tab === 'pending' && !query ? 'Nothing to review' : 'No applications match') : 'No applications yet'}
                text={applications.length ? undefined : 'Businesses appear here when they apply at /wholesale/register or from their account.'}
              />
            )}
            <Pagination {...paged} onChange={paged.setPage} />
          </>
        )}
      </Card>

      {open && (
        <Drawer title={open.wholesale.businessName} subtitle={open.email} onClose={() => setOpen(null)}>
          <div className="space-y-4">
            <WholesaleReview
              customer={open}
              onChanged={(saved) => {
                const next = { ...open, wholesale: saved };
                setOpen(next);
                setData((current) => (current ?? []).map((c) => (c.key === open.key ? next : c)));
              }}
            />
            <Card title="Customer">
              <dl className="grid grid-cols-2 gap-3 text-[13.5px]">
                <div><dt className="text-ink/65">Name</dt><dd>{open.name || '–'}</dd></div>
                <div><dt className="text-ink/65">Email</dt><dd className="break-all">{open.email || '–'}</dd></div>
                <div><dt className="text-ink/65">Registered</dt><dd>{date(open.registeredAt)}</dd></div>
                <div><dt className="text-ink/65">Purchases</dt><dd className="font-mono">{number(open.purchases)}</dd></div>
              </dl>
            </Card>
          </div>
        </Drawer>
      )}
    </>
  );
}
