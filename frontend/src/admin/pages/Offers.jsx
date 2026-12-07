import { useMemo, useState } from 'react';
import { Pencil, Percent, Plus, Trash2 } from 'lucide-react';
import { toast } from '../../lib/toast';
import { aed, date } from '../lib';
import Picker from '../Picker';
import { useAdminData, useSession } from '../useSession';
import { AButton, Badge, Card, Empty, ErrorNote, Input, Modal, PageHeader, Select, Table, TableSkeleton, Toggle, td } from '../ui';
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
    code: '', title: '', type: 'percent', value: '', minOrder: '', maxDiscount: '', usageLimit: '', channel: 'retail', active: true, products: [], categories: [],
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
      <p className="mt-3 rounded-md bg-mist p-3 text-[12.5px] text-ink/65">The discount is calculated and checked by the server at checkout: dates, usage limit, minimum order, channel and eligible products. It comes off the goods total; the delivery fee is unchanged.</p>
    </Modal>
  );
}

export default function Offers() {
  const { can, call } = useSession();
  const confirm = useConfirm();
  const { data, error, loading, reload } = useAdminData('/coupons');
  const catalogue = useAdminData('/products');
  const [editing, setEditing] = useState(null);
  const writable = can('offers.write');
  const coupons = useMemo(() => [...(data ?? [])].sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))), [data]);

  const remove = async (coupon) => {
    if (!(await confirm({ title: `Delete ${coupon.code}?`, message: 'Customers will no longer be able to use it. Past orders keep their discount.', danger: true, confirmLabel: 'Delete' }))) return;
    try {
      await call(`/coupons/${coupon.code}`, { method: 'DELETE' });
      toast('Coupon deleted');
      reload();
    } catch (err) {
      toast(err.message, { tone: 'error' });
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
                  <td className={`${td} font-mono`}>{coupon.used ?? 0}{coupon.usageLimit ? ` / ${coupon.usageLimit}` : ''}</td>
                  <td className={`${td} whitespace-nowrap text-ink/65`}>{coupon.startsAt || coupon.endsAt ? `${coupon.startsAt ? date(coupon.startsAt) : 'Now'} – ${coupon.endsAt ? date(coupon.endsAt) : 'no end'}` : 'Always'}</td>
                  <td className={`${td} capitalize`}>{coupon.channel === 'both' ? 'Retail + wholesale' : coupon.channel}{(coupon.products?.length || coupon.categories?.length) ? <span className="block text-[11.5px] normal-case text-ink/50">{coupon.products?.length ? `${coupon.products.length} products ` : ''}{coupon.categories?.length ? `${coupon.categories.length} categories` : ''}</span> : null}</td>
                  <td className={td}><Badge tone={tone}>{label}</Badge></td>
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
      {editing && <CouponDialog coupon={editing} products={(catalogue.data?.products ?? []).filter((p) => p.status === 'active')} categories={(catalogue.data?.categories ?? []).filter((c) => !c.parent)} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}
