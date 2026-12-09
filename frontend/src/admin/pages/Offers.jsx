import { useMemo, useState } from 'react';
import { History, Pencil, Percent, Plus, Trash2 } from 'lucide-react';
import { toast } from '../../lib/toast';
import { aed, date, dateTime } from '../lib';
import Picker from '../Picker';
import { useAdminData, useSession } from '../useSession';
import { AButton, Badge, Card, Drawer, Empty, ErrorNote, Input, Modal, PageHeader, Select, StatCard, Table, TableSkeleton, Toggle, td } from '../ui';
import { useConfirm } from '../hooks';

const toLocal = (iso) => (iso ? new Date(iso).toISOString().slice(0, 16) : '');

function state(coupon) {
  const now = new Date().toISOString();
  if (!coupon.active) return ['Inactive', 'neutral'];
  if (coupon.startsAt && coupon.startsAt > now) return ['Scheduled', 'amber'];
  if (coupon.endsAt && coupon.endsAt <= now) return ['Expired', 'red'];
  if (coupon.usageLimit && (coupon.used ?? 0) >= coupon.usageLimit) return ['Used up', 'red'];
  return ['Active', 'green'];
}

function CouponDialog({ coupon, products, categories, onClose, onSaved }) {
  const { call } = useSession();
  const editing = Boolean(coupon.code);
  const [form, setForm] = useState({
    code: '', title: '', type: 'percent', value: '', minOrder: '', maxDiscount: '', usageLimit: '', perCustomerLimit: '', channel: 'retail', active: true, products: [], categories: [],
    ...coupon,
    startsAt: toLocal(coupon.startsAt),
    endsAt: toLocal(coupon.endsAt),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (patch) => setForm((current) => ({ ...current, ...patch }));
  const bind = (key) => ({ value: form[key] ?? '', onChange: (event) => set({ [key]: event.target.value }) });

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const body = { ...form, startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null, endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null };
      await call(editing ? `/coupons/${coupon.code}` : '/coupons', { method: editing ? 'PUT' : 'POST', body });
      toast('Offer saved');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const eligible = products.filter((item) => form.channel === 'both' || (form.channel === 'retail' ? item.channel !== 'wholesale' : item.channel !== 'retail'));
  return (
    <Modal
      size="lg"
      title={editing ? `Edit ${coupon.code}` : 'New coupon'}
      onClose={onClose}
      footer={<>{error && <p role="alert" className="mr-auto self-center text-[13px] font-medium text-red">{error}</p>}<AButton variant="secondary" onClick={onClose}>Cancel</AButton><AButton onClick={save} loading={saving}>Save offer</AButton></>}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Coupon code" required disabled={editing} value={form.code} onChange={(event) => set({ code: event.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })} hint="Letters, numbers, - and _." />
        <Input label="Offer name (internal)" maxLength={80} {...bind('title')} />
        <Select label="Discount type" {...bind('type')}>
          <option value="percent">Percentage off</option>
          <option value="fixed">Fixed amount off (AED)</option>
        </Select>
        <Input label={form.type === 'percent' ? 'Discount (%)' : 'Discount (AED)'} required type="number" min="0" step="0.01" {...bind('value')} />
        <Input label="Minimum order value (AED)" type="number" min="0" step="0.01" {...bind('minOrder')} />
        <Input label="Maximum discount (AED)" type="number" min="0" step="0.01" hint="Caps a percentage discount." {...bind('maxDiscount')} />
        <Input label="Usage limit" type="number" min="1" step="1" hint="Total uses across all customers. Empty = unlimited." {...bind('usageLimit')} />
        <Input label="Uses per customer" type="number" min="1" step="1" hint="Per account and per email address. Empty = unlimited." {...bind('perCustomerLimit')} />
        <Select label="Applies to" {...bind('channel')}>
          <option value="retail">Retail purchases</option>
          <option value="wholesale">Wholesale purchases</option>
          <option value="both">Retail and wholesale</option>
        </Select>
        <Input label="Starts (optional)" type="datetime-local" {...bind('startsAt')} />
        <Input label="Expires (optional)" type="datetime-local" {...bind('endsAt')} />
        <div className="sm:col-span-2">
          <p className="mb-1 text-[13px] font-semibold text-ink/80">Applicable products</p>
          <Picker items={eligible.map((p) => ({ id: p.handle, label: `${p.title}${p.sku ? ` · ${p.sku}` : ''}` }))} value={form.products} onChange={(list) => set({ products: list })} placeholder="Any product (search to limit)" />
        </div>
        <div className="sm:col-span-2">
          <p className="mb-1 text-[13px] font-semibold text-ink/80">Applicable categories</p>
          <Picker items={categories.map((c) => ({ id: c.handle, label: c.name }))} value={form.categories} onChange={(list) => set({ categories: list })} placeholder="Any category (search to limit)" />
        </div>
        <div className="sm:col-span-2"><Toggle label="Active" description="Customers can use the code at checkout while it is active and within its dates." checked={form.active} onChange={(active) => set({ active })} /></div>
      </div>
      <p className="mt-3 rounded-md bg-mist p-3 text-[12.5px] text-ink/65">The discount is calculated and checked by the server at checkout: dates, usage limits (total and per customer), minimum order, channel and eligible products. It comes off the goods total, never below zero; delivery is unchanged and VAT follows the store settings. A use is counted when the order is placed and stays counted if the order is later cancelled.</p>
    </Modal>
  );
}

/** Every order that used a coupon, with the discount given. */
function UsageHistory({ coupon, onClose }) {
  const { data, error, loading } = useAdminData(`/coupons/${coupon.code}/uses`);
  const uses = data ?? [];
  const given = uses.reduce((sum, use) => sum + (use.discount || 0), 0);
  return (
    <Drawer title={`${coupon.code} usage`} subtitle={coupon.title || 'Coupon usage history'} onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <StatCard label="Times used" value={String(coupon.used ?? 0)} note={coupon.usageLimit ? `of ${coupon.usageLimit} allowed` : 'No total limit'} />
          <StatCard label="Discount given" value={aed(given)} note={coupon.perCustomerLimit ? `${coupon.perCustomerLimit} per customer` : 'No per-customer limit'} />
        </div>
        <ErrorNote error={error} />
        <Card title="Orders" bodyClass="p-0">
          {loading ? (
            <TableSkeleton columns={4} rows={3} />
          ) : uses.length ? (
            <Table head={['Order', 'Customer', 'Discount', 'Order total']} minWidth={520}>
              {uses.map((use) => (
                <tr key={use.id} className="hover:bg-mist/50">
                  <td className={td}><a href={`/admin/orders?open=${use.orderId}`} className="font-mono text-[12px] font-semibold text-blue hover:underline">{use.orderId}</a><span className="block text-[11.5px] text-ink/50">{dateTime(use.at)}</span></td>
                  <td className={td}><span className="block">{use.customerName}</span><span className="block text-[11.5px] text-ink/50">{use.customerEmail}</span></td>
                  <td className={`${td} font-mono text-success`}>−{aed(use.discount)}</td>
                  <td className={`${td} font-mono`}>{aed(use.totalAmount)}</td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty icon={History} title="Not used yet" text="Orders that use this code appear here." />
          )}
        </Card>
      </div>
    </Drawer>
  );
}

export default function Offers() {
  const { can, call } = useSession();
  const confirm = useConfirm();
  const { data, error, loading, reload } = useAdminData('/coupons');
  const catalogue = useAdminData('/products');
  const [editing, setEditing] = useState(null);
  const [history, setHistory] = useState(null);
  const [switching, setSwitching] = useState('');
  const writable = can('offers.write');
  const coupons = useMemo(() => [...(data ?? [])].sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))), [data]);

  const remove = async (coupon) => {
    if (!(await confirm({ title: `Delete ${coupon.code}?`, message: 'Customers will no longer be able to use it. Past orders keep their discount, and its usage history is kept. To pause a coupon instead, switch it off.', danger: true, confirmLabel: 'Delete' }))) return;
    try {
      await call(`/coupons/${coupon.code}`, { method: 'DELETE' });
      toast('Coupon deleted');
      reload();
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  };

  const toggle = async (coupon) => {
    setSwitching(coupon.code);
    try {
      await call(`/coupons/${coupon.code}`, { method: 'PATCH', body: { active: !coupon.active } });
      toast(coupon.active ? `${coupon.code} switched off` : `${coupon.code} switched on`);
      reload();
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setSwitching('');
    }
  };

  return (
    <>
      <PageHeader title="Offers & coupons" description="Discount codes customers enter at checkout." actions={writable && <AButton onClick={() => setEditing({})}><Plus size={16} /> New coupon</AButton>} />
      <ErrorNote error={error} onRetry={reload} />
      <Card bodyClass="p-0">
        {loading ? (
          <TableSkeleton columns={7} />
        ) : coupons.length ? (
          <Table head={['Code', 'Discount', 'Minimum order', 'Used', 'Valid', 'Applies to', 'Status', '']} minWidth={900}>
            {coupons.map((coupon) => {
              const [label, tone] = state(coupon);
              return (
                <tr key={coupon.code} className="hover:bg-mist/60">
                  <td className={td}><span className="font-mono font-semibold">{coupon.code}</span>{coupon.title && <span className="block text-[12px] text-ink/55">{coupon.title}</span>}</td>
                  <td className={`${td} whitespace-nowrap font-mono`}>{coupon.type === 'percent' ? `${coupon.value}%` : aed(coupon.value)}{coupon.maxDiscount ? <span className="block text-[11.5px] text-ink/50">max {aed(coupon.maxDiscount)}</span> : null}</td>
                  <td className={`${td} font-mono`}>{coupon.minOrder ? aed(coupon.minOrder) : '–'}</td>
                  <td className={`${td} font-mono`}>
                    <button type="button" onClick={() => setHistory(coupon)} className="inline-flex items-center gap-1 rounded px-1 font-semibold text-blue hover:underline" title="Usage history">
                      <History size={13} aria-hidden="true" />{coupon.used ?? 0}{coupon.usageLimit ? ` / ${coupon.usageLimit}` : ''}
                    </button>
                    {coupon.perCustomerLimit ? <span className="block text-[11.5px] text-ink/50">{coupon.perCustomerLimit} per customer</span> : null}
                  </td>
                  <td className={`${td} whitespace-nowrap text-ink/65`}>{coupon.startsAt || coupon.endsAt ? `${coupon.startsAt ? date(coupon.startsAt) : 'Now'} – ${coupon.endsAt ? date(coupon.endsAt) : 'no end'}` : 'Always'}</td>
                  <td className={`${td} capitalize`}>{coupon.channel === 'both' ? 'Retail + wholesale' : coupon.channel}{(coupon.products?.length || coupon.categories?.length) ? <span className="block text-[11.5px] normal-case text-ink/50">{coupon.products?.length ? `${coupon.products.length} products ` : ''}{coupon.categories?.length ? `${coupon.categories.length} categories` : ''}</span> : null}</td>
                  <td className={td}>
                    <div className="flex items-center gap-2">
                      {writable && (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(coupon.active)}
                          aria-label={`${coupon.code} ${coupon.active ? 'on' : 'off'}`}
                          disabled={switching === coupon.code}
                          onClick={() => toggle(coupon)}
                          className={`relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-50 ${coupon.active ? 'bg-navy' : 'bg-line'}`}
                        >
                          <span className={`absolute left-0.5 top-0.5 size-4 rounded-full bg-white shadow transition-transform ${coupon.active ? 'translate-x-4' : ''}`} />
                        </button>
                      )}
                      <Badge tone={tone}>{label}</Badge>
                    </div>
                  </td>
                  <td className={`${td} whitespace-nowrap text-right`}>
                    {writable && (
                      <>
                        <AButton variant="ghost" size="icon" onClick={() => setEditing(coupon)} aria-label={`Edit ${coupon.code}`}><Pencil size={15} /></AButton>
                        <AButton variant="ghost" size="icon" className="text-red" onClick={() => remove(coupon)} aria-label={`Delete ${coupon.code}`}><Trash2 size={15} /></AButton>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </Table>
        ) : (
          <Empty icon={Percent} title="No coupons yet" text="Create a code for a promotion; it can be limited by date, usage, products and channel." />
        )}
      </Card>
      {history && <UsageHistory coupon={history} onClose={() => setHistory(null)} />}
      {editing && <CouponDialog coupon={editing} products={(catalogue.data?.products ?? []).filter((p) => p.status === 'active')} categories={(catalogue.data?.categories ?? []).filter((c) => !c.parent)} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}
