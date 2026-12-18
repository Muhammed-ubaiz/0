import { useMemo, useRef, useState } from 'react';
import { Copy, Database, Download, MoreHorizontal, Package, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { imageUrl } from '../../lib/catalog';
import { originalPrice, roundAED } from '../../lib/productData';
import { toast } from '../../lib/alert';
import { aed, countsAsRevenue, dateTime, downloadCsv, number, parseCsv, stockState } from '../lib';
import { useSalesOrders } from '../useSalesOrders';
import ProductForm from '../ProductForm';
import { useAdminData, useSession } from '../useSession';
import { AButton, Card, Empty, ErrorNote, FilterSelect, Input, Modal, PageHeader, Pagination, SearchInput, StatusBadge, Table, TableSkeleton, td } from '../ui';
import { useConfirm, useDismiss, usePaged } from '../hooks';

/** Raise or lower the prices of the selected products by a percentage, with a preview. */
function PriceDialog({ count, target, sample, onClose, onApply }) {
  const [percent, setPercent] = useState('');
  const [busy, setBusy] = useState(false);
  const value = Number(percent);
  const valid = percent !== '' && Number.isFinite(value) && value !== 0 && value >= -90 && value <= 500;
  const current = target === 'wholesale' ? sample?.wholesale?.price : sample?.price;
  const next = valid && current != null ? Math.max(0.01, roundAED((current * (100 + value)) / 100)) : null;

  const apply = async (event) => {
    event.preventDefault();
    if (!valid) return;
    setBusy(true);
    await onApply(value);
    setBusy(false);
  };

  return (
    <Modal
      title={`Change ${target} prices`}
      size="sm"
      onClose={onClose}
      footer={
        <>
          <AButton variant="secondary" onClick={onClose}>Cancel</AButton>
          <AButton type="submit" form="bulk-price" loading={busy} disabled={!valid}>Update {count} {count === 1 ? 'product' : 'products'}</AButton>
        </>
      }
    >
      <form id="bulk-price" onSubmit={apply} className="space-y-3 text-[13.5px] text-ink/75">
        <Input
          label="Change by (%)"
          type="number"
          step="0.01"
          min="-90"
          max="500"
          autoFocus
          value={percent}
          onChange={(event) => setPercent(event.target.value)}
          hint="Use a minus sign to lower prices, for example -5. Between −90% and +500%."
        />
        <p>
          {target === 'wholesale'
            ? 'The wholesale price and every quantity tier change by this amount.'
            : 'The selling price changes, and on sale items the regular price too, so the discount stays the same.'}{' '}
          Prices are rounded to the nearest fils. Products without a {target} price are skipped.
        </p>
        {next != null && (
          <p className="rounded-md bg-mist px-3 py-2">
            Example, {sample.title}: <span className="font-mono">{aed(current)}</span> → <span className="font-mono font-bold text-navy">{aed(next)}</span>
          </p>
        )}
      </form>
    </Modal>
  );
}

// CSV columns, in the order of the export. Import reads the same headers.
const CSV = [
  ['handle', (p) => p.handle], ['title', (p) => p.title], ['sku', (p) => p.sku], ['channel', (p) => p.channel], ['status', (p) => p.status],
  ['category', (p) => p.category], ['subcategory', (p) => p.subcategory ?? ''],
  ['regularPrice', (p) => originalPrice(p) ?? p.price], ['salePrice', (p) => (originalPrice(p) ? p.price : '')],
  ['stock', (p) => p.stock ?? ''], ['lowStockThreshold', (p) => p.lowStockThreshold ?? ''], ['size', (p) => p.size ?? ''], ['material', (p) => p.material ?? ''],
  ['color', (p) => p.color ?? ''], ['packQuantity', (p) => p.packQuantity ?? ''], ['featured', (p) => (p.flags?.featured ? 'yes' : '')],
  ['bestSeller', (p) => (p.flags?.bestSeller ? 'yes' : '')], ['newArrival', (p) => (p.flags?.newArrival ? 'yes' : '')],
  ['wholesalePrice', (p) => p.wholesale?.price ?? ''], ['moq', (p) => p.wholesale?.moq ?? ''], ['cartonQty', (p) => p.wholesale?.cartonQty ?? ''],
  ['unitsPerCarton', (p) => p.wholesale?.unitsPerCarton ?? ''], ['tiers', (p) => (p.wholesale?.tiers ?? []).map((t) => `${t.minQty}:${t.price}`).join('|')],
  ['variants', (p) => (p.variants?.length ? JSON.stringify(p.variants.map(({ name, sku, price, packQuantity, stock }) => ({ name, sku: sku ?? '', price: price ?? null, packQuantity: packQuantity ?? null, stock: stock ?? null }))) : '')],
  ['images', (p) => (p.images ?? []).join('|')], ['shortDescription', (p) => p.shortDescription ?? ''], ['description', (p) => p.description ?? ''],
  ['seoTitle', (p) => p.seo?.title ?? ''], ['seoDescription', (p) => p.seo?.description ?? ''],
];

const yes = (value) => /^(yes|true|1|y)$/i.test(String(value ?? '').trim());

const list = (text) => text?.split('|').map((part) => part.trim()).filter(Boolean);

/** The variants column holds JSON. Text that isn't JSON is passed on, and the check explains it. */
function readVariants(text) {
  if (!text) return text === undefined ? undefined : [];
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** A CSV row in the shape the product API expects, which checks every field. A column that isn't in the file stays undefined: the product keeps what it has. */
function rowToProduct(row) {
  const flag = (value) => (value === undefined ? undefined : yes(value));
  return {
    handle: row.handle, title: row.title, sku: row.sku, channel: row.channel || undefined, status: row.status || undefined, category: row.category, subcategory: row.subcategory,
    regularPrice: row.regularPrice, salePrice: row.salePrice, stock: row.stock, lowStockThreshold: row.lowStockThreshold, size: row.size, material: row.material,
    color: row.color, packQuantity: row.packQuantity, variants: readVariants(row.variants),
    flags: { featured: flag(row.featured), bestSeller: flag(row.bestSeller), newArrival: flag(row.newArrival) },
    images: list(row.images), shortDescription: row.shortDescription, description: row.description,
    seo: { title: row.seoTitle, description: row.seoDescription },
    wholesale: {
      price: row.wholesalePrice, moq: row.moq, cartonQty: row.cartonQty, unitsPerCarton: row.unitsPerCarton,
      tiers: list(row.tiers)?.map((part) => { const [minQty, price] = part.split(':'); return { minQty, price }; }),
    },
  };
}

function ImportDialog({ onClose, onDone }) {
  const { call } = useSession();
  const [rows, setRows] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const file = useRef(null);

  const read = async (chosen) => {
    if (!chosen) return;
    if (chosen.size > 5 * 1024 * 1024) return toast('The file is larger than 5 MB.', { tone: 'error' });
    const parsed = parseCsv(await chosen.text()).map(rowToProduct);
    setRows(parsed);
    setBusy(true);
    try {
      setResult(await call('/products/import', { method: 'POST', body: { rows: parsed, dryRun: true }, timeout: 60000 }));
    } catch (error) {
      setResult({ errors: [{ row: '–', error: error.message }] });
    } finally {
      setBusy(false);
    }
  };

  const commit = async () => {
    setBusy(true);
    try {
      const done = await call('/products/import', { method: 'POST', body: { rows }, timeout: 120000 });
      toast(`Imported ${done.imported} products`);
      onDone();
    } catch (error) {
      toast(error.message, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const ok = result && !result.errors?.length;
  return (
    <Modal
      title="Import products from CSV"
      onClose={onClose}
      footer={<><AButton variant="secondary" onClick={onClose}>Cancel</AButton><AButton onClick={commit} disabled={!ok} loading={busy && ok}>Import {result?.valid ?? ''} products</AButton></>}
    >
      <p className="text-[13.5px] text-ink/70">Use the same columns as the export. Rows with an existing slug update that product; new slugs create products. Columns you leave out of the file stay as they are. Nothing is saved until every row passes the checks.</p>
      <AButton variant="secondary" className="mt-3" onClick={() => file.current?.click()} loading={busy && !result}><Upload size={15} /> Choose CSV file</AButton>
      <input ref={file} type="file" accept=".csv,text/csv" className="sr-only" tabIndex={-1} onChange={(event) => read(event.target.files[0])} />
      {result && (
        <div className="mt-4 rounded-md border border-line p-3 text-[13.5px]">
          {ok ? (
            <p className="font-semibold text-success">All {result.valid} rows passed: {result.creates} new, {result.updates} updates.</p>
          ) : (
            <>
              <p className="font-semibold text-red">{result.errors.length} {result.errors.length === 1 ? 'row needs' : 'rows need'} fixing before import:</p>
              <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto font-mono text-[12.5px]">
                {result.errors.slice(0, 200).map((item, index) => <li key={index}>Row {item.row}: {item.error}</li>)}
              </ul>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

function RowMenu({ product, onEdit, onDuplicate, onArchive, onDelete, canDelete }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const item = 'flex w-full items-center gap-2 px-3 py-2 text-left text-[13.5px] hover:bg-mist';
  return (
    <div ref={ref} className="relative">
      <AButton variant="ghost" size="icon" onClick={() => setOpen(!open)} aria-label={`Actions for ${product.title}`} aria-expanded={open}><MoreHorizontal size={17} /></AButton>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-1 w-44 overflow-hidden rounded-md border border-line bg-white py-1 shadow-panel">
          <button type="button" className={item} onClick={() => { setOpen(false); onEdit(); }}><Pencil size={14} /> Edit</button>
          <button type="button" className={item} onClick={() => { setOpen(false); onDuplicate(); }}><Copy size={14} /> Duplicate</button>
          {product.status !== 'archived' && <button type="button" className={item} onClick={() => { setOpen(false); onArchive(); }}><Package size={14} /> Archive</button>}
          {canDelete && <button type="button" className={`${item} text-red`} onClick={() => { setOpen(false); onDelete(); }}><Trash2 size={14} /> Delete permanently</button>}
        </div>
      )}
    </div>
  );
}

/** One product's sales, from real orders: every order line, newest first. */
function SalesHistory({ product, sales, onClose }) {
  const lines = sales?.lines ?? [];
  return (
    <Modal title={`Sales history: ${product.title}`} onClose={onClose} size="lg">
      <div className="mb-3 grid grid-cols-3 gap-3 text-[13px]">
        <div className="rounded-md border border-line p-3"><p className="text-ink/65">Units sold</p><p className="font-mono text-[17px] font-bold">{number(sales?.quantity ?? 0)}</p></div>
        <div className="rounded-md border border-line p-3"><p className="text-ink/65">Revenue</p><p className="font-mono text-[17px] font-bold">{aed(sales?.revenue ?? 0)}</p></div>
        <div className="rounded-md border border-line p-3"><p className="text-ink/65">Orders</p><p className="font-mono text-[17px] font-bold">{number(lines.length)}</p></div>
      </div>
      {lines.length ? (
        <Table head={['Order', 'Date', 'Type', 'Quantity', 'Line total']} minWidth={520}>
          {lines.map((line) => (
            <tr key={`${line.id}-${line.mode}`}>
              <td className={`${td} font-mono text-[12px]`}><a href={`/admin/orders?open=${line.id}`} className="font-semibold text-blue hover:underline">{line.id}</a></td>
              <td className={`${td} whitespace-nowrap text-ink/65`}>{dateTime(line.createdAt)}</td>
              <td className={`${td} capitalize`}>{line.mode ?? 'retail'}</td>
              <td className={`${td} font-mono`}>{number(line.quantity)}</td>
              <td className={`${td} font-mono`}>{aed(line.lineTotal)}</td>
            </tr>
          ))}
        </Table>
      ) : (
        <p className="py-6 text-center text-[13.5px] text-ink/65">No sales data available for this product.</p>
      )}
    </Modal>
  );
}

export default function Products({ channel }) {
  const { can, call } = useSession();
  const confirm = useConfirm();
  const { data, error, loading, reload } = useAdminData('/products');
  // Units sold per product, from real orders (cancelled and returned left out).
  const showSales = can('orders.read');
  const salesOrders = useSalesOrders({ enabled: showSales });
  const [history, setHistory] = useState(null);
  const sold = useMemo(() => {
    const map = new Map();
    salesOrders.data.filter(countsAsRevenue).forEach((order) => (order.items ?? []).forEach((line) => {
      const row = map.get(line.handle) ?? { quantity: 0, revenue: 0, lines: [] };
      row.quantity += line.quantity || 0;
      row.revenue += line.lineTotal || 0;
      row.lines.push({ id: order.id, createdAt: order.createdAt, mode: line.mode, quantity: line.quantity, lineTotal: line.lineTotal });
      map.set(line.handle, row);
    }));
    return map;
  }, [salesOrders.data]);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [stock, setStock] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('updated');
  const [selected, setSelected] = useState(new Set());
  const [editing, setEditing] = useState(null); // product, 'new' or null
  const [importing, setImporting] = useState(false);
  const [importingCatalogue, setImportingCatalogue] = useState(false);
  const [repricing, setRepricing] = useState(false);
  const wholesale = channel === 'wholesale';
  const writable = can('products.write');

  const categories = data?.categories ?? [];
  const catName = (handle) => categories.find((item) => item.handle === handle)?.name ?? handle;
  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    const list = (data?.products ?? []).filter((product) => {
      if (wholesale ? product.channel === 'retail' : product.channel === 'wholesale') return false;
      if (category && product.category !== category && product.subcategory !== category) return false;
      if (stock && stockState(product) !== stock) return false;
      if (status ? product.status !== status : product.status === 'archived') return false;
      return !term || `${product.title} ${product.sku} ${product.handle}`.toLowerCase().includes(term);
    });
    const price = (product) => (wholesale ? (product.wholesale?.price ?? product.price) : product.price);
    const sorters = {
      updated: (a, b) => String(b.updatedAt ?? '').localeCompare(String(a.updatedAt ?? '')) || a.title.localeCompare(b.title),
      name: (a, b) => a.title.localeCompare(b.title),
      'price-asc': (a, b) => price(a) - price(b),
      'price-desc': (a, b) => price(b) - price(a),
      stock: (a, b) => (a.stock ?? Infinity) - (b.stock ?? Infinity),
      best: (a, b) => (sold.get(b.handle)?.quantity ?? 0) - (sold.get(a.handle)?.quantity ?? 0) || a.title.localeCompare(b.title),
      least: (a, b) => (sold.get(a.handle)?.quantity ?? 0) - (sold.get(b.handle)?.quantity ?? 0) || a.title.localeCompare(b.title),
    };
    return list.sort(sorters[sort]);
  }, [data, wholesale, query, category, stock, status, sort, sold]);
  const paged = usePaged(rows, 25);

  const toggle = (handle) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(handle)) next.delete(handle);
    else next.add(handle);
    return next;
  });
  const allOnPage = paged.rows.length > 0 && paged.rows.every((product) => selected.has(product.handle));

  const run = async (label, fn) => {
    try {
      const result = await fn();
      toast(typeof label === 'function' ? label(result) : label);
      reload();
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  };

  const bulk = async (action, extra = {}) => {
    const handles = [...selected];
    const destructive = action === 'delete';
    if (destructive && !(await confirm({ title: `Delete ${handles.length} products?`, message: 'They are removed from the database and the store. Orders keep their own copy of the lines. This cannot be undone. Archiving hides them instead.', danger: true, confirmLabel: 'Delete permanently' }))) return;
    if (action === 'archive' && !(await confirm({ title: `Archive ${handles.length} products?`, message: 'They disappear from the store but stay here, and can be made active again.', confirmLabel: 'Archive' }))) return;
    const said = (result) => (result?.skipped ? `Updated ${result.count} products. ${result.skipped} skipped: their stock is counted, so change it on each product.` : `Updated ${result?.count ?? handles.length} products`);
    await run(said, () => call('/products/bulk', { method: 'POST', body: { handles, action, ...extra } }));
    setSelected(new Set());
  };

  const exportCsv = () =>
    downloadCsv(`${channel}-products-${new Date().toISOString().slice(0, 10)}.csv`, rows, CSV.map(([label, value]) => ({ label, value })));

  const importCatalogue = async () => {
    if (!(await confirm({ title: 'Import the catalogue into the database?', message: 'This copies the 377 bundled products and their categories into the database once, so they can be edited here. Existing database records are not overwritten.', confirmLabel: 'Import catalogue' }))) return;
    setImportingCatalogue(true);
    await run('Catalogue imported', () => call('/catalogue/import', { method: 'POST', timeout: 120000 }));
    setImportingCatalogue(false);
  };

  const title = wholesale ? 'Wholesale products' : 'Retail products';
  return (
    <>
      <PageHeader
        title={title}
        description={wholesale ? 'Bulk packs on the wholesale page, with wholesale prices, MOQ and carton details.' : 'Products in the retail store. Products sold in both stores appear on both pages.'}
        actions={
          <>
            <AButton variant="secondary" onClick={exportCsv} disabled={!rows.length}><Download size={15} /> Export</AButton>
            {writable && data?.inDatabase && <AButton variant="secondary" onClick={() => setImporting(true)}><Upload size={15} /> Import</AButton>}
            {writable && data?.inDatabase && <AButton onClick={() => setEditing('new')}><Plus size={16} /> Add product</AButton>}
          </>
        }
      />
      <ErrorNote error={error} onRetry={reload} />
      {data && !data.inDatabase && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#f2a600]/40 bg-[#fff4dc] p-4 text-[13.5px] text-[#5c3b00]">
          <p className="flex items-start gap-2"><Database size={17} className="mt-0.5 shrink-0" aria-hidden="true" /> The store is showing the bundled catalogue. Import it into the database once to edit, add or remove products here.</p>
          {can('catalogue.import') ? <AButton onClick={importCatalogue} loading={importingCatalogue}>Import catalogue</AButton> : <span className="font-semibold">Ask an admin to import it.</span>}
        </div>
      )}

      <Card bodyClass="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <SearchInput value={query} onChange={(value) => { setQuery(value); paged.setPage(1); }} placeholder="Search name, SKU or slug" className="min-w-[200px] flex-1" />
          <FilterSelect label="Category" value={category} onChange={setCategory}>
            <option value="">All categories</option>
            {categories.map((item) => <option key={item.handle} value={item.handle}>{item.parent ? '— ' : ''}{item.name}</option>)}
          </FilterSelect>
          <FilterSelect label="Stock" value={stock} onChange={setStock}>
            <option value="">All stock</option>
            <option value="ok">In stock</option>
            <option value="low">Low stock</option>
            <option value="out">Out of stock</option>
            <option value="untracked">Not tracked</option>
          </FilterSelect>
          <FilterSelect label="Status" value={status} onChange={setStatus}>
            <option value="">Active and draft</option>
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="archived">Archived</option>
          </FilterSelect>
          <FilterSelect label="Sort" value={sort} onChange={setSort}>
            <option value="updated">Recently updated</option>
            <option value="name">Name A–Z</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
            <option value="stock">Stock: lowest first</option>
            {showSales && <option value="best">Best-selling</option>}
            {showSales && <option value="least">Least-selling</option>}
          </FilterSelect>
        </div>

        {selected.size > 0 && writable && (
          <div className="flex flex-wrap items-center gap-2 border-b border-line bg-sky px-3 py-2 text-[13px]">
            <span className="font-semibold text-brand">{selected.size} selected</span>
            <AButton size="sm" variant="secondary" onClick={() => bulk('activate')}>Make active</AButton>
            <AButton size="sm" variant="secondary" onClick={() => bulk('draft')}>Make draft</AButton>
            <AButton size="sm" variant="secondary" onClick={() => bulk('archive')}>Archive</AButton>
            <AButton size="sm" variant="secondary" onClick={() => bulk('feature')}>Feature</AButton>
            <AButton size="sm" variant="secondary" onClick={() => bulk('unfeature')}>Unfeature</AButton>
            <AButton size="sm" variant="secondary" onClick={() => setRepricing(true)}>Change prices</AButton>
            <FilterSelect label="Change sales channel" value="" onChange={(value) => value && bulk(value)}>
              <option value="">Sold in…</option>
              <option value="channel-retail">Retail only</option>
              <option value="channel-wholesale">Wholesale only</option>
              <option value="channel-both">Both</option>
            </FilterSelect>
            <FilterSelect label="Move to category" value="" onChange={(value) => value && bulk('category', { category: value })}>
              <option value="">Move to…</option>
              {categories.filter((item) => !item.parent).map((item) => <option key={item.handle} value={item.handle}>{item.name}</option>)}
            </FilterSelect>
            <FilterSelect label="Stock" value="" onChange={(value) => value && bulk(value)}>
              <option value="">Stock…</option>
              <option value="in-stock">Mark in stock</option>
              <option value="out-of-stock">Mark out of stock</option>
            </FilterSelect>
            {can('products.delete') && <AButton size="sm" variant="danger" onClick={() => bulk('delete')}>Delete</AButton>}
            <AButton size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</AButton>
          </div>
        )}

        {loading ? (
          <TableSkeleton columns={6} />
        ) : (
          <>
            <Table
              head={[
                writable ? <input type="checkbox" aria-label="Select all on this page" checked={allOnPage} onChange={() => setSelected((current) => { const next = new Set(current); paged.rows.forEach((p) => (allOnPage ? next.delete(p.handle) : next.add(p.handle))); return next; })} className="size-4 accent-[var(--color-brand)]" /> : '',
                'Product', 'Category', wholesale ? 'Wholesale price' : 'Price', wholesale ? 'MOQ' : 'Sold in', 'Stock', ...(showSales ? ['Units sold'] : []), 'Status', '',
              ]}
              minWidth={860}
            >
              {paged.rows.map((product) => {
                const state = stockState(product);
                return (
                  <tr key={product.handle} className="hover:bg-mist/60">
                    <td className={`${td} w-10`}>
                      {writable && <input type="checkbox" checked={selected.has(product.handle)} onChange={() => toggle(product.handle)} aria-label={`Select ${product.title}`} className="size-4 accent-[var(--color-brand)]" />}
                    </td>
                    <td className={td}>
                      <button type="button" onClick={() => setEditing(product)} className="flex min-w-0 items-center gap-3 text-left">
                        {product.image ? <img src={imageUrl(product.image, 96)} alt="" width="40" height="40" loading="lazy" className="size-10 shrink-0 rounded border border-line bg-white object-contain p-0.5" /> : <span className="grid size-10 shrink-0 place-items-center rounded border border-line bg-mist text-ink/40" aria-hidden="true"><Package size={16} /></span>}
                        <span className="min-w-0">
                          <span className="line-clamp-1 font-semibold text-ink hover:text-blue">{product.title}</span>
                          <span className="block font-mono text-[11.5px] text-ink/65">{product.sku || product.handle}</span>
                        </span>
                      </button>
                    </td>
                    <td className={`${td} whitespace-nowrap text-ink/70`}>{catName(product.category)}</td>
                    <td className={`${td} whitespace-nowrap font-mono`}>
                      {wholesale ? aed(product.wholesale?.price ?? product.price) : aed(product.price)}
                      {!wholesale && originalPrice(product) && <s className="ml-1.5 text-[12px] text-ink/65">{aed(product.compare_at_price)}</s>}
                      {wholesale && product.wholesale?.tiers?.length > 0 && <span className="block text-[11.5px] text-ink/65">{product.wholesale.tiers.length} tiers</span>}
                    </td>
                    <td className={`${td} whitespace-nowrap`}>{wholesale ? `${product.wholesale?.moq ?? 1} packs` : <span className="capitalize">{product.channel === 'both' ? 'Retail + wholesale' : 'Retail'}</span>}</td>
                    <td className={td}><StatusBadge status={state} label={state === 'untracked' ? 'Not tracked' : state === 'out' ? 'Out of stock' : number(product.stock)} /></td>
                    {showSales && (
                      <td className={`${td} whitespace-nowrap`}>
                        <button type="button" onClick={() => setHistory(product)} className="font-mono font-semibold text-blue hover:underline" title="Sales history">{number(sold.get(product.handle)?.quantity ?? 0)}</button>
                      </td>
                    )}
                    <td className={td}><StatusBadge status={product.status} /></td>
                    <td className={`${td} w-12 text-right`}>
                      {writable && data.inDatabase && (
                        <RowMenu
                          product={product}
                          canDelete={can('products.delete')}
                          onEdit={() => setEditing(product)}
                          onDuplicate={() => run('Product duplicated as a draft', () => call(`/products/${product.handle}/duplicate`, { method: 'POST' }))}
                          onArchive={async () => (await confirm({ title: 'Archive this product?', message: `${product.title} will be hidden from the store. You can make it active again later.`, confirmLabel: 'Archive' })) && run('Product archived', () => call(`/products/${product.handle}`, { method: 'DELETE' }))}
                          onDelete={async () => (await confirm({ title: 'Delete permanently?', message: `${product.title} will be removed from the database. This cannot be undone.`, danger: true, confirmLabel: 'Delete' })) && run('Product deleted', () => call(`/products/${product.handle}?permanent=true`, { method: 'DELETE' }))}
                        />
                      )}
                    </td>
                  </tr>
                );
              })}
            </Table>
            {!rows.length && <Empty title="No products match" text="Try another search or filter." />}
            <Pagination {...paged} onChange={paged.setPage} />
          </>
        )}
      </Card>

      {editing && (
        <ProductForm
          product={editing === 'new' ? null : editing}
          channel={channel}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
      {history && <SalesHistory product={history} sales={sold.get(history.handle)} onClose={() => setHistory(null)} />}
      {repricing && (
        <PriceDialog
          count={selected.size}
          target={wholesale ? 'wholesale' : 'retail'}
          sample={(data?.products ?? []).find((product) => selected.has(product.handle))}
          onClose={() => setRepricing(false)}
          onApply={async (percent) => {
            const handles = [...selected];
            try {
              const result = await call('/products/bulk', { method: 'POST', body: { handles, action: 'price', percent, target: wholesale ? 'wholesale' : 'retail' } });
              toast(`Prices updated on ${result.count} ${result.count === 1 ? 'product' : 'products'}`);
              setRepricing(false);
              setSelected(new Set());
              reload();
            } catch (err) {
              toast(err.message, { tone: 'error' });
            }
          }}
        />
      )}
      {importing && <ImportDialog onClose={() => setImporting(false)} onDone={() => { setImporting(false); reload(); }} />}
    </>
  );
}
