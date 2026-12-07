import { useMemo, useState } from 'react';
import { Download, Users } from 'lucide-react';
import { toast } from '../../lib/toast';
import { aed, date, dateTime, downloadCsv, number } from '../lib';
import { useAdminData, useSession } from '../useSession';
import { AButton, Badge, Card, Drawer, Empty, ErrorNote, FilterSelect, PageHeader, Pagination, SearchInput, StatusBadge, Table, TableSkeleton, td } from '../ui';
import { useConfirm, usePaged } from '../hooks';

const accountBadge = (customer) => (customer.guest ? <Badge>Guest</Badge> : customer.disabled ? <Badge tone="red">Disabled</Badge> : <Badge tone="green">Active</Badge>);

export default function Customers() {
  const { can, call } = useSession();
  const confirm = useConfirm();
  const { data, error, loading, reload } = useAdminData('/customers');
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [open, setOpen] = useState(null);

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (data ?? []).filter((customer) => (!type || customer.type === type) && (!term || `${customer.name} ${customer.email} ${customer.phone} ${customer.business?.name ?? ''}`.toLowerCase().includes(term)));
  }, [data, query, type]);
  const paged = usePaged(rows, 25);

  const setDisabled = async (customer, disabled) => {
    if (!(await confirm({ title: disabled ? 'Disable this account?' : 'Enable this account?', message: disabled ? `${customer.email} will be signed out and can’t sign in until enabled again. Their orders are kept.` : `${customer.email} will be able to sign in again.`, danger: disabled, confirmLabel: disabled ? 'Disable' : 'Enable' }))) return;
    try {
      await call(`/customers/${customer.uid}`, { method: 'PATCH', body: { disabled } });
      toast(disabled ? 'Account disabled' : 'Account enabled');
      setOpen(null);
      reload();
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  };

  return (
    <>
      <PageHeader
        title="Customers"
        description="Accounts and guest buyers, with their orders. Personal details are visible to admins and order managers only."
        actions={can('customers.write') && <AButton variant="secondary" disabled={!rows.length} onClick={() => downloadCsv('customers.csv', rows, [
          { label: 'Name', value: (c) => c.name }, { label: 'Email', value: (c) => c.email }, { label: 'Phone', value: (c) => c.phone }, { label: 'Type', value: (c) => c.type },
          { label: 'Business', value: (c) => c.business?.name ?? '' }, { label: 'Registered', value: (c) => c.registeredAt ?? '' }, { label: 'Orders', value: (c) => c.orders.length }, { label: 'Total spent', value: (c) => c.totalSpent },
        ])}><Download size={15} /> Export</AButton>}
      />
      <ErrorNote error={error} onRetry={reload} />
      <Card bodyClass="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <SearchInput value={query} onChange={(value) => { setQuery(value); paged.setPage(1); }} placeholder="Name, email, phone or business" className="min-w-[220px] flex-1" />
          <FilterSelect label="Customer type" value={type} onChange={setType}>
            <option value="">All customers</option>
            <option value="retail">Retail</option>
            <option value="business">Business</option>
          </FilterSelect>
        </div>
        {loading ? (
          <TableSkeleton columns={7} />
        ) : (
          <>
            <Table head={['Customer', 'Phone', 'Registered', 'Type', 'Orders', 'Total spent', 'Account']} minWidth={900}>
              {paged.rows.map((customer) => (
                <tr key={customer.key} className="cursor-pointer hover:bg-mist/60" onClick={() => setOpen(customer)}>
                  <td className={td}><span className="block font-semibold">{customer.name || '—'}</span><span className="block text-[12px] text-ink/55">{customer.email}</span></td>
                  <td className={`${td} whitespace-nowrap`}>{customer.phone || '–'}</td>
                  <td className={`${td} whitespace-nowrap text-ink/60`}>{date(customer.registeredAt)}</td>
                  <td className={td}>{customer.type === 'business' ? <Badge tone="navy">Business</Badge> : <Badge tone="blue">Retail</Badge>}</td>
                  <td className={`${td} font-mono`}>{number(customer.orders.length)}</td>
                  <td className={`${td} font-mono`}>{aed(customer.totalSpent)}</td>
                  <td className={td}>{accountBadge(customer)}</td>
                </tr>
              ))}
            </Table>
            {!rows.length && <Empty icon={Users} title={data?.length ? 'No customers match' : 'No customers yet'} />}
            <Pagination {...paged} onChange={paged.setPage} />
          </>
        )}
      </Card>

      {open && (
        <Drawer
          title={open.name || open.email}
          subtitle={open.email}
          onClose={() => setOpen(null)}
          footer={can('customers.write') && open.uid && <AButton variant={open.disabled ? 'primary' : 'danger'} onClick={() => setDisabled(open, !open.disabled)}>{open.disabled ? 'Enable account' : 'Disable account'}</AButton>}
        >
          <div className="space-y-4">
            <Card title="Details">
              <dl className="grid grid-cols-2 gap-3 text-[13.5px]">
                <div><dt className="text-ink/55">Phone</dt><dd>{open.phone || '–'}</dd></div>
                <div><dt className="text-ink/55">Registered</dt><dd>{date(open.registeredAt)}</dd></div>
                <div><dt className="text-ink/55">Account</dt><dd>{accountBadge(open)}</dd></div>
                <div><dt className="text-ink/55">Total spent</dt><dd className="font-mono">{aed(open.totalSpent)}</dd></div>
              </dl>
              {open.business && (
                <div className="mt-3 rounded-md bg-mist p-3 text-[13px]">
                  <p className="font-semibold">{open.business.name}</p>
                  <p className="text-ink/65">{open.business.address}, {open.business.area}, {open.business.emirate}</p>
                </div>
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
                      <td className={td}><StatusBadge status={order.status} /></td>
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
