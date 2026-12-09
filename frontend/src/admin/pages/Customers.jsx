import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Ban, Check, Repeat, Store, UserCheck, UserPlus, Users, Wallet, X } from 'lucide-react';
import { toast } from '../../lib/toast';
import ExportMenu from '../ExportMenu';
import { aed, date, dateTime, number, statusLabel } from '../lib';
import { useAdminData, useSession } from '../useSession';
import { AButton, Badge, Card, Drawer, Empty, ErrorNote, FilterSelect, Input, PageHeader, Pagination, SearchInput, StatCard, StatusBadge, Table, TableSkeleton, td } from '../ui';
import { useConfirm, usePaged } from '../hooks';

const accountBadge = (customer) => (customer.guest ? <Badge>Guest</Badge> : customer.disabled ? <Badge tone="red">Blocked</Badge> : <Badge tone="green">Active</Badge>);
const WHOLESALE = { pending: ['amber', 'Request pending'], approved: ['green', 'Approved'], rejected: ['red', 'Not approved'] };
const wholesaleBadge = (customer) => {
  const [tone, label] = WHOLESALE[customer.wholesale?.status] ?? [];
  return label ? <Badge tone={tone}>{label}</Badge> : <span className="text-ink/40">–</span>;
};

/** Block or unblock online ordering for a registered customer (admins). */
function AccountStatus({ customer, onChanged }) {
  const { call } = useSession();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const blocked = customer.disabled;
  const change = async () => {
    const ok = await confirm(blocked
      ? { title: 'Unblock this customer?', message: `${customer.email} can order online again.`, confirmLabel: 'Unblock' }
      : { title: 'Block online ordering?', message: `${customer.email} won’t be able to place orders online, signed in or as a guest with this email. Their past orders stay. They can still contact you.`, danger: true, confirmLabel: 'Block ordering' });
    if (!ok) return;
    setBusy(true);
    try {
      await call(`/customers/${customer.uid}`, { method: 'PATCH', body: { blocked: !blocked } });
      toast(blocked ? 'Customer unblocked' : 'Online ordering blocked');
      onChanged(!blocked);
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mr-auto flex flex-wrap items-center gap-3">
      <AButton variant={blocked ? 'secondary' : 'danger'} size="sm" onClick={change} loading={busy}>
        {blocked ? <UserCheck size={14} /> : <Ban size={14} />} {blocked ? 'Unblock ordering' : 'Block ordering'}
      </AButton>
      <p className="text-[12px] text-ink/55">To disable the sign-in itself, use Firebase → Authentication → Users.</p>
    </div>
  );
}

/** A customer's wholesale request: their shop details, and approve or reject (admins). */
function WholesaleReview({ customer, onChanged }) {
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
    <Card title="Wholesale account" actions={wholesaleBadge(customer)}>
      <dl className="grid grid-cols-2 gap-3 text-[13.5px]">
        <div className="col-span-2"><dt className="text-ink/55">Business</dt><dd className="font-semibold">{w.businessName}</dd></div>
        <div><dt className="text-ink/55">Contact</dt><dd>{w.contactName || '–'}</dd></div>
        <div><dt className="text-ink/55">Phone</dt><dd>{w.phone || '–'}</dd></div>
        <div className="col-span-2"><dt className="text-ink/55">Shop address</dt><dd>{[w.address, w.area, w.emirate].filter(Boolean).join(', ')}</dd></div>
        {w.tradeLicense && <div><dt className="text-ink/55">Trade licence</dt><dd>{w.tradeLicense}</dd></div>}
        <div><dt className="text-ink/55">Requested</dt><dd>{dateTime(w.requestedAt)}</dd></div>
        {w.reviewedAt && <div className="col-span-2"><dt className="text-ink/55">Last decision</dt><dd>{dateTime(w.reviewedAt)} · {w.reviewedBy}{w.note ? ` · “${w.note}”` : ''}</dd></div>}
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
        <p className="mt-3 text-[12.5px] text-ink/55">Only admins can approve wholesale accounts.</p>
      )}
    </Card>
  );
}

const loyaltyBadge = (customer) => (customer.loyalty === 'returning' ? <Badge tone="green">Returning</Badge> : customer.loyalty === 'new' ? <Badge tone="blue">New</Badge> : <Badge>No purchases</Badge>);

export default function Customers() {
  const { can } = useSession();
  const { data, error, loading, reload, setData } = useAdminData('/customers');
  const [params, setParams] = useSearchParams();
  const wholesale = params.get('wholesale') ?? '';
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [loyalty, setLoyalty] = useState('');
  const [open, setOpen] = useState(null);

  const list = useMemo(() => data ?? [], [data]);
  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return list.filter((customer) => (!type || customer.type === type) && (!loyalty || customer.loyalty === loyalty) && (!wholesale || customer.wholesale?.status === wholesale)
      && (!term || `${customer.name} ${customer.email} ${customer.phone} ${customer.business?.name ?? ''}`.toLowerCase().includes(term)));
  }, [list, query, type, loyalty, wholesale]);
  const pendingCount = list.filter((c) => c.wholesale?.status === 'pending').length;
  const paged = usePaged(rows, 25);
  const spent = list.reduce((sum, customer) => sum + (customer.totalSpent || 0), 0);

  const columns = [
    { label: 'Name', value: (c) => c.name }, { label: 'Email', value: (c) => c.email }, { label: 'Phone', value: (c) => c.phone },
    { label: 'Type', value: (c) => (c.type === 'business' ? 'Business' : 'Retail') }, { label: 'Business', value: (c) => c.business?.name ?? '' }, { label: 'Wholesale', value: (c) => WHOLESALE[c.wholesale?.status]?.[1] ?? '' },
    { label: 'Customer', value: (c) => ({ returning: 'Returning', new: 'New', none: 'No purchases' })[c.loyalty] },
    { label: 'Registered', value: (c) => c.registeredAt?.slice(0, 10) ?? '' }, { label: 'Last order', value: (c) => c.lastOrderAt?.slice(0, 10) ?? '' },
    { label: 'Purchases', type: 'number', value: (c) => c.purchases }, { label: 'Total spent (AED)', type: 'number', value: (c) => (c.totalSpent ?? 0).toFixed(2), pdf: (c) => aed(c.totalSpent) },
    { label: 'Shipping addresses', value: (c) => (c.addresses ?? []).join(' | ') },
  ];

  return (
    <>
      <PageHeader
        title="Customers"
        description="Accounts and guest buyers, with their orders. Personal details are visible to admins and order managers only."
        actions={can('customers.write') && <ExportMenu filename="customers" title="Customer report" subtitle={`${number(rows.length)} customers`} rows={rows} columns={columns} summary={[['Customers', number(rows.length)], ['Total spent', aed(rows.reduce((s, c) => s + (c.totalSpent || 0), 0))]]} />}
      />
      <ErrorNote error={error} onRetry={reload} />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label="Total customers" value={loading ? '…' : number(list.length)} note={`${number(list.filter((c) => c.wholesale?.status === 'approved').length)} approved wholesale`} icon={Users} />
        <StatCard label="New customers" value={loading ? '…' : number(list.filter((c) => c.loyalty === 'new').length)} note="One purchase so far" icon={UserPlus} />
        <StatCard label="Returning customers" value={loading ? '…' : number(list.filter((c) => c.loyalty === 'returning').length)} note="Two or more purchases" icon={Repeat} />
        <StatCard label="Wholesale requests" value={loading ? '…' : number(pendingCount)} note="Waiting for approval" icon={Store} tone={pendingCount ? 'amber' : 'blue'} to="/admin/customers?wholesale=pending" />
        <StatCard label="Total spent" value={loading ? '…' : aed(spent)} note="Cancelled and returned left out" icon={Wallet} />
      </div>
      <Card bodyClass="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <SearchInput value={query} onChange={(value) => { setQuery(value); paged.setPage(1); }} placeholder="Name, email, phone or business" className="min-w-[220px] flex-1" />
          <FilterSelect label="Customer type" value={type} onChange={(value) => { setType(value); paged.setPage(1); }}>
            <option value="">All customers</option>
            <option value="retail">Retail</option>
            <option value="business">Business</option>
          </FilterSelect>
          <FilterSelect label="New or returning" value={loyalty} onChange={(value) => { setLoyalty(value); paged.setPage(1); }}>
            <option value="">New and returning</option>
            <option value="new">New</option>
            <option value="returning">Returning</option>
            <option value="none">No purchases</option>
          </FilterSelect>
          <FilterSelect label="Wholesale" value={wholesale} onChange={(value) => { setParams(value ? { wholesale: value } : {}, { replace: true }); paged.setPage(1); }}>
            <option value="">Any wholesale status</option>
            <option value="pending">Requests to review</option>
            <option value="approved">Approved</option>
            <option value="rejected">Not approved</option>
          </FilterSelect>
        </div>
        {loading ? (
          <TableSkeleton columns={8} />
        ) : (
          <>
            <Table head={['Customer', 'Phone', 'Registered', 'Type', 'Wholesale', 'Customer', 'Purchases', 'Total spent', 'Account']} minWidth={1100}>
              {paged.rows.map((customer) => (
                <tr key={customer.key} className="cursor-pointer hover:bg-mist/60" onClick={() => setOpen(customer)}>
                  <td className={td}><span className="block font-semibold">{customer.name || '—'}</span><span className="block text-[12px] text-ink/55">{customer.email}</span></td>
                  <td className={`${td} whitespace-nowrap`}>{customer.phone || '–'}</td>
                  <td className={`${td} whitespace-nowrap text-ink/60`}>{date(customer.registeredAt)}</td>
                  <td className={td}>{customer.type === 'business' ? <Badge tone="navy">Business</Badge> : <Badge tone="blue">Retail</Badge>}</td>
                  <td className={td}>{wholesaleBadge(customer)}</td>
                  <td className={td}>{loyaltyBadge(customer)}</td>
                  <td className={`${td} font-mono`}>{number(customer.purchases)}</td>
                  <td className={`${td} font-mono`}>{aed(customer.totalSpent)}</td>
                  <td className={td}>{accountBadge(customer)}</td>
                </tr>
              ))}
            </Table>
            {!rows.length && <Empty icon={Users} title={list.length ? 'No customers match' : 'No customers yet'} text={list.length ? undefined : 'Customers appear here once they create an account or place an order.'} />}
            <Pagination {...paged} onChange={paged.setPage} />
          </>
        )}
      </Card>

      {open && (
        <Drawer
          title={open.name || open.email}
          subtitle={open.email}
          onClose={() => setOpen(null)}
          footer={can('customers.write') && open.uid && (
            <AccountStatus
              customer={open}
              onChanged={(blocked) => {
                const next = { ...open, disabled: blocked };
                setOpen(next);
                setData((current) => (current ?? []).map((c) => (c.key === open.key ? next : c)));
              }}
            />
          )}
        >
          <div className="space-y-4">
            <Card title="Profile">
              <dl className="grid grid-cols-2 gap-3 text-[13.5px]">
                <div><dt className="text-ink/55">Email</dt><dd className="break-all">{open.email || '–'}</dd></div>
                <div><dt className="text-ink/55">Phone</dt><dd>{open.phone || '–'}</dd></div>
                <div><dt className="text-ink/55">Registered</dt><dd>{date(open.registeredAt)}</dd></div>
                <div><dt className="text-ink/55">Last order</dt><dd>{date(open.lastOrderAt)}</dd></div>
                <div><dt className="text-ink/55">Purchases</dt><dd className="font-mono">{number(open.purchases)} {loyaltyBadge(open)}</dd></div>
                <div><dt className="text-ink/55">Total spent</dt><dd className="font-mono">{aed(open.totalSpent)}</dd></div>
                <div><dt className="text-ink/55">Account</dt><dd>{accountBadge(open)}</dd></div>
              </dl>
            </Card>
            <WholesaleReview
              customer={open}
              onChanged={(saved) => {
                const next = { ...open, wholesale: saved };
                setOpen(next);
                setData((current) => (current ?? []).map((c) => (c.key === open.key ? next : c)));
              }}
            />
            <Card title={`Shipping addresses (${(open.addresses ?? []).length})`}>
              {(open.addresses ?? []).length ? (
                <ul className="space-y-2 text-[13.5px]">{open.addresses.map((address) => <li key={address} className="rounded-md border border-line px-3 py-2">{address}</li>)}</ul>
              ) : (
                <p className="text-[13.5px] text-ink/55">No delivery address yet.</p>
              )}
            </Card>
            <Card title={`Order history (${open.orders.length})`} bodyClass="p-0">
              {open.orders.length ? (
                <Table head={['Order', 'Date', 'Type', 'Total', 'Status']} minWidth={480}>
                  {open.orders.map((order) => (
                    <tr key={order.id}>
                      <td className={`${td} font-mono text-[12px]`}><a href={`/admin/orders?open=${order.id}`} className="font-semibold text-blue hover:underline">{order.id}</a></td>
                      <td className={`${td} whitespace-nowrap text-ink/60`}>{dateTime(order.createdAt)}</td>
                      <td className={`${td} capitalize`}>{order.channel}</td>
                      <td className={`${td} font-mono`}>{aed(order.totalAmount)}</td>
                      <td className={td}><StatusBadge status={order.status} label={statusLabel(order.status)} /></td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <p className="px-4 py-6 text-center text-[13.5px] text-ink/55">No orders yet.</p>
              )}
            </Card>
          </div>
        </Drawer>
      )}
    </>
  );
}
