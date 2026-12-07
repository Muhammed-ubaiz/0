import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Boxes, Download, History, SlidersHorizontal } from 'lucide-react';
import { toast } from '../../lib/toast';
import { dateTime, downloadCsv, number, stockState } from '../lib';
import { useAdminData, useSession } from '../useSession';
import { AButton, Card, Drawer, Empty, ErrorNote, FilterSelect, Input, Modal, PageHeader, Pagination, SearchInput, Select, StatCard, StatusBadge, Table, TableSkeleton, Tabs, td } from '../ui';
import { usePaged } from '../hooks';

const STATE_LABEL = { ok: 'In stock', low: 'Low stock', out: 'Out of stock', untracked: 'Not tracked' };

function AdjustDialog({ product, onClose, onDone }) {
  const { call } = useSession();
  const [form, setForm] = useState({ mode: 'add', quantity: '', reason: '', lowStockThreshold: String(product.lowStockThreshold ?? 10) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = product.stock ?? 0;
  const qty = Number(form.quantity) || 0;
  const after = form.mode === 'set' ? qty : form.mode === 'add' ? current + qty : current - qty;

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await call('/inventory/adjust', { method: 'POST', body: { handle: product.handle, ...form, quantity: Number(form.quantity) } });
      toast(`Stock updated: ${number(after)}`);
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Adjust stock"
      size="sm"
      onClose={onClose}
      footer={<>{error && <p role="alert" className="mr-auto self-center text-[13px] font-medium text-red">{error}</p>}<AButton variant="secondary" onClick={onClose}>Cancel</AButton><AButton onClick={save} loading={busy} disabled={form.quantity === '' || form.reason.trim().length < 2 || after < 0}>Save</AButton></>}
    >
      <p className="text-[14px] font-semibold">{product.title}</p>
      <p className="text-[13px] text-ink/60">Now: {product.stock == null ? 'not tracked' : `${number(current)} in stock`}</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Select label="Change" value={form.mode} onChange={(event) => setForm({ ...form, mode: event.target.value })}>
          <option value="add">Add stock</option>
          <option value="remove">Remove stock</option>
          <option value="set">Set exact count</option>
        </Select>
        <Input label="Quantity" type="number" min="0" step="1" value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} />
        <Input className="col-span-2" label="Reason" required placeholder="Supplier delivery, stock count, damaged…" maxLength={200} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} />
        <Input label="Low stock threshold" type="number" min="0" value={form.lowStockThreshold} onChange={(event) => setForm({ ...form, lowStockThreshold: event.target.value })} />
      </div>
      <p className={`mt-3 rounded-md px-3 py-2 text-[13px] ${after < 0 ? 'bg-[#fdecee] text-[#b3141f]' : 'bg-mist text-ink/70'}`}>
        {after < 0 ? `You can remove at most ${number(current)}.` : `New stock: ${number(after)}`}
      </p>
    </Modal>
  );
}

function MovementList({ movements }) {
  if (!movements?.length) return <Empty icon={History} title="No stock changes yet" />;
  return (
    <Table head={['When', 'Product', 'Change', 'Stock', 'Reason', 'By']} minWidth={760}>
      {movements.map((move) => (
        <tr key={move.id}>
          <td className={`${td} whitespace-nowrap text-ink/60`}>{dateTime(move.at)}</td>
          <td className={`${td} font-mono text-[12px]`}>{move.sku || move.handle}</td>
          <td className={`${td} font-mono font-semibold ${move.change < 0 ? 'text-[#b3141f]' : 'text-success'}`}>{move.change > 0 ? '+' : ''}{number(move.change)}</td>
          <td className={`${td} font-mono text-ink/70`}>{number(move.before)} → {number(move.after)}</td>
          <td className={td}>{move.reason}{move.ref && <span className="block font-mono text-[11.5px] text-ink/50">{move.ref}</span>}</td>
          <td className={`${td} text-ink/60`}>{move.by}</td>
        </tr>
      ))}
    </Table>
  );
}

export default function Inventory() {
  const { can } = useSession();
  const { data, error, loading, reload } = useAdminData('/products');
  const [tab, setTab] = useState('stock');
  const movements = useAdminData(tab === 'history' ? '/inventory/movements' : null);
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [adjusting, setAdjusting] = useState(null);
  const [historyFor, setHistoryFor] = useState(null);
  const productHistory = useAdminData(historyFor ? `/inventory/movements?handle=${encodeURIComponent(historyFor.handle)}` : null);
  const stock = params.get('stock') ?? '';
  const writable = can('inventory.write') && data?.inDatabase;

  const live = useMemo(() => (data?.products ?? []).filter((product) => product.status !== 'archived'), [data]);
  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return live
      .filter((product) => (!stock || stockState(product) === stock) && (!type || product.channel === type) && (!term || `${product.title} ${product.sku}`.toLowerCase().includes(term)))
      .sort((a, b) => (a.stock ?? Infinity) - (b.stock ?? Infinity));
  }, [live, query, stock, type]);
  const paged = usePaged(rows, 30);
  const count = (state) => live.filter((product) => stockState(product) === state).length;

  return (
    <>
      <PageHeader
        title="Inventory"
        description="Stock is tracked for products with a stock quantity. Orders take stock automatically and can never oversell; cancellations put it back."
        actions={<AButton variant="secondary" disabled={!rows.length} onClick={() => downloadCsv('inventory.csv', rows, [
          { label: 'SKU', value: (p) => p.sku }, { label: 'Product', value: (p) => p.title }, { label: 'Type', value: (p) => p.channel },
          { label: 'Stock', value: (p) => p.stock ?? 'not tracked' }, { label: 'Low stock threshold', value: (p) => p.lowStockThreshold }, { label: 'Status', value: (p) => STATE_LABEL[stockState(p)] },
        ])}><Download size={15} /> Export</AButton>}
      />
      <ErrorNote error={error} onRetry={reload} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {['ok', 'low', 'out', 'untracked'].map((state) => (
          <button key={state} type="button" onClick={() => setParams(stock === state ? {} : { stock: state }, { replace: true })} className={`rounded-lg text-left ${stock === state ? 'ring-2 ring-brand' : ''}`}>
            <StatCard label={STATE_LABEL[state]} value={loading ? '…' : number(count(state))} icon={Boxes} tone={state === 'out' ? 'red' : state === 'low' ? 'amber' : 'blue'} />
          </button>
        ))}
      </div>

      <Card bodyClass="p-0">
        <div className="px-3 pt-1"><Tabs tabs={[['stock', 'Stock levels'], ['history', 'Movement history']]} value={tab} onChange={setTab} /></div>
        {tab === 'stock' ? (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
              <SearchInput value={query} onChange={(value) => { setQuery(value); paged.setPage(1); }} placeholder="Search product or SKU" className="min-w-[200px] flex-1" />
              <FilterSelect label="Stock status" value={stock} onChange={(value) => setParams(value ? { stock: value } : {}, { replace: true })}>
                <option value="">All stock</option>
                {Object.entries(STATE_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </FilterSelect>
              <FilterSelect label="Product type" value={type} onChange={setType}>
                <option value="">All types</option>
                <option value="retail">Retail</option>
                <option value="wholesale">Wholesale</option>
                <option value="both">Both</option>
              </FilterSelect>
            </div>
            {loading ? (
              <TableSkeleton columns={6} />
            ) : (
              <>
                <Table head={['SKU', 'Product', 'Type', 'Available', 'Low at', 'Status', '']} minWidth={820}>
                  {paged.rows.map((product) => (
                    <tr key={product.handle} className="hover:bg-mist/60">
                      <td className={`${td} font-mono text-[12px] text-ink/65`}>{product.sku || '–'}</td>
                      <td className={td}><span className="line-clamp-1 font-semibold">{product.title}</span></td>
                      <td className={`${td} capitalize`}>{product.channel}</td>
                      <td className={`${td} font-mono font-semibold`}>{product.stock == null ? '–' : number(product.stock)}</td>
                      <td className={`${td} font-mono text-ink/60`}>{product.lowStockThreshold}</td>
                      <td className={td}><StatusBadge status={stockState(product)} label={STATE_LABEL[stockState(product)]} /></td>
                      <td className={`${td} whitespace-nowrap text-right`}>
                        <AButton variant="ghost" size="sm" onClick={() => setHistoryFor(product)}><History size={14} /> History</AButton>
                        {writable && <AButton variant="secondary" size="sm" onClick={() => setAdjusting(product)}><SlidersHorizontal size={14} /> Adjust</AButton>}
                      </td>
                    </tr>
                  ))}
                </Table>
                {!rows.length && <Empty title="No products match" />}
                <Pagination {...paged} onChange={paged.setPage} />
              </>
            )}
          </>
        ) : movements.loading ? (
          <TableSkeleton columns={6} />
        ) : (
          <MovementList movements={movements.data} />
        )}
      </Card>

      {adjusting && <AdjustDialog product={adjusting} onClose={() => setAdjusting(null)} onDone={() => { setAdjusting(null); reload(); }} />}
      {historyFor && (
        <Drawer title="Stock history" subtitle={historyFor.title} onClose={() => setHistoryFor(null)}>
          <Card bodyClass="p-0">{productHistory.loading ? <TableSkeleton columns={5} rows={4} /> : <MovementList movements={productHistory.data} />}</Card>
        </Drawer>
      )}
    </>
  );
}
