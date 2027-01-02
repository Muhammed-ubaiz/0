import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileDown, ShoppingCart } from 'lucide-react';
import ExportMenu from '../ExportMenu';
import OrderDocuments from '../OrderDocuments';
import { siteInfo, contact } from '../../data/site';
import { toast } from '../../lib/alert';
import { NEXT_STATUS, ORDER_STATUSES, aed, dateTime, inRange, orderChannel, statusLabel } from '../lib';
import { useAdminData, useSession } from '../useSession';
import { AButton, Badge, Card, Drawer, Empty, ErrorNote, FilterSelect, Input, PageHeader, Pagination, SearchInput, Select, StatusBadge, Table, TableSkeleton, td } from '../ui';
import { useConfirm, usePaged } from '../hooks';

const PAYMENT = { cash_on_delivery: 'Cash on delivery', bank_transfer: 'Bank transfer', card: 'Card (Stripe)' };
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Opens a printable order summary in a new window (all values escaped). The numbered invoice is a PDF from the order server (OrderDocuments). */
function printInvoice(order) {
  const win = window.open('', '_blank', 'noopener=no,width=820,height=900');
  if (!win) return toast('Allow pop-ups to print the invoice.', { tone: 'error' });
  const rows = (order.items ?? [])
    .map((line) => `<tr><td>${escapeHtml(line.title)}${line.mode === 'wholesale' ? ' <small>(wholesale)</small>' : ''}<br><small>${escapeHtml(line.sku ?? '')}</small></td><td class="r">${line.quantity}</td><td class="r">${aed(line.price)}</td><td class="r">${aed(line.lineTotal)}</td></tr>`)
    .join('');
  const a = order.shippingAddress ?? {};
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${escapeHtml(order.id)}</title>
  <style>body{font:14px/1.5 Inter,Arial,sans-serif;color:#172033;margin:40px}h1{font-size:22px;margin:0}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{padding:8px;border-bottom:1px solid #e5e7eb;text-align:left;vertical-align:top}.r{text-align:right}.muted{color:#667085}.grid{display:flex;justify-content:space-between;gap:24px;margin-top:24px}.tot td{border:0;padding:4px 8px}.big{font-size:16px;font-weight:700}@media print{.no-print{display:none}}</style></head><body>
  <div class="grid" style="margin-top:0"><div><h1>${escapeHtml(siteInfo.companyName)}</h1><div class="muted">${escapeHtml(contact.address)}<br>${escapeHtml(contact.phone)} · ${escapeHtml(contact.email)}</div></div>
  <div style="text-align:right"><h1>Invoice</h1><div>${escapeHtml(order.id)}</div><div class="muted">${escapeHtml(dateTime(order.createdAt))}</div></div></div>
  <div class="grid"><div><strong>Bill to</strong><br>${escapeHtml(order.customer?.name)}${order.business ? `<br>${escapeHtml(order.business.name)}` : ''}<br>${escapeHtml(order.customer?.email)}<br>${escapeHtml(order.customer?.phone)}</div>
  <div><strong>Deliver to</strong><br>${escapeHtml(a.buildingVilla)}<br>${escapeHtml(a.address)}<br>${escapeHtml(a.city)}, ${escapeHtml(a.emirate)}</div>
  <div><strong>Payment</strong><br>${escapeHtml(PAYMENT[order.paymentMethod] ?? order.paymentMethod)}<br>Status: ${escapeHtml(statusLabel(order.paymentStatus))}</div></div>
  <table><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">Total</th></tr></thead><tbody>${rows}</tbody></table>
  <table style="width:320px;margin-left:auto" class="tot"><tr><td>Subtotal</td><td class="r">${aed(order.subtotal)}</td></tr>${order.discount ? `<tr><td>Discount (${escapeHtml(order.coupon)})</td><td class="r">−${aed(order.discount)}</td></tr>` : ''}<tr><td>Delivery</td><td class="r">${order.deliveryFee ? aed(order.deliveryFee) : 'Free'}</td></tr>${order.vatIncluded > 0 ? `<tr><td>VAT ${escapeHtml(order.vatRate ?? 5)}%${order.pricesIncludeVat === false ? '' : ' (included)'}</td><td class="r">${aed(order.vatIncluded)}</td></tr>` : ''}<tr class="big"><td>Total</td><td class="r">${aed(order.totalAmount)}</td></tr><tr><td class="muted">VAT included</td><td class="r muted">${aed(order.vatIncluded)}</td></tr></table>
  <p class="muted" style="margin-top:40px">Thank you for your order.</p><p class="muted no-print">To save as a PDF: in the print window, choose “Save as PDF” as the printer (Ctrl+P opens it again).</p></body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 300);
}

function OrderDrawer({ order, onClose, onChanged }) {
  const { call, can } = useSession();
  const confirm = useConfirm();
  const writable = can('orders.write');
  const [status, setStatus] = useState('');
  const [note, setNote] = useState('');
  const [tracking, setTracking] = useState({ carrier: order.tracking?.carrier ?? '', number: order.tracking?.number ?? '', url: order.tracking?.url ?? '' });
  const [payment, setPayment] = useState({ status: order.paymentStatus, reference: order.paymentReference ?? '' });
  const [busy, setBusy] = useState('');
  const next = NEXT_STATUS[order.orderStatus] ?? [];

  const patch = async (key, body, message) => {
    setBusy(key);
    try {
      const updated = await call(`/orders/${order.id}`, { method: 'PATCH', body });
      const n = updated.notification;
      if (!n) toast(message);
      else if (!n.ok) toast(`${message}. ${n.unavailable ? 'The order server isn’t reachable, so no email was sent.' : `No email was sent: ${n.error}`}`, { tone: 'error' });
      else {
        const sent = (n.emails ?? []).filter((email) => email.status === 'sent').length;
        const failed = (n.emails ?? []).filter((email) => email.status === 'failed').length;
        toast([message, sent && 'customer emailed', n.invoice && !order.invoice && `invoice ${n.invoice.number} issued`, n.creditNote && !order.creditNote && `credit note ${n.creditNote.number} issued`, failed && `${failed} email failed (see Invoice and emails)`].filter(Boolean).join(' · '), { tone: failed ? 'error' : 'success' });
      }
      onChanged(updated);
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setBusy('');
    }
  };

  const updateStatus = async () => {
    if (['cancelled', 'returned'].includes(status) && !(await confirm({ title: `Mark this order ${status}?`, message: 'Tracked stock goes back to inventory. This cannot be undone.', danger: true, confirmLabel: `Mark ${status}`, cancelLabel: 'Go back' }))) return;
    await patch('status', { status, note }, `Order marked ${status}`);
    setStatus('');
    setNote('');
  };

  const a = order.shippingAddress ?? {};
  return (
    <Drawer
      title={`Order ${order.id}`}
      subtitle={dateTime(order.createdAt)}
      onClose={onClose}
      footer={<AButton variant="secondary" onClick={() => printInvoice(order)} title="A printable summary of the order (not the numbered invoice)"><FileDown size={15} /> Order summary</AButton>}
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <StatusBadge status={order.orderStatus} />
          <StatusBadge status={order.paymentStatus} label={`Payment ${statusLabel(order.paymentStatus).toLowerCase()}`} />
          <Badge tone={orderChannel(order) === 'retail' ? 'blue' : 'navy'}><span className="capitalize">{orderChannel(order)}</span></Badge>
        </div>

        <Card title="Items" bodyClass="p-0">
          <ul className="divide-y divide-line">
            {(order.items ?? []).map((line) => (
              <li key={`${line.handle}-${line.mode}-${line.variantId ?? ''}`} className="flex items-start justify-between gap-3 px-4 py-2.5 text-[13.5px]">
                <span className="min-w-0">
                  <span className="block font-semibold">{line.title}</span>
                  <span className="block text-[12px] text-ink/65">{line.sku} · {line.quantity} × {aed(line.price)}{line.mode === 'wholesale' ? ' · wholesale' : ''}</span>
                </span>
                <span className="shrink-0 font-mono">{aed(line.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <dl className="space-y-1 border-t border-line px-4 py-3 text-[13.5px]">
            <div className="flex justify-between"><dt className="text-ink/65">Subtotal</dt><dd className="font-mono">{aed(order.subtotal)}</dd></div>
            {order.discount > 0 && <div className="flex justify-between text-success"><dt>Coupon {order.coupon}</dt><dd className="font-mono">−{aed(order.discount)}</dd></div>}
            <div className="flex justify-between"><dt className="text-ink/65">Delivery</dt><dd className="font-mono">{order.deliveryFee ? aed(order.deliveryFee) : 'Free'}</dd></div>
            {order.pricesIncludeVat === false && <div className="flex justify-between"><dt className="text-ink/65">VAT ({order.vatRate}%)</dt><dd className="font-mono">{aed(order.vatIncluded)}</dd></div>}
            <div className="flex justify-between text-[15px] font-bold"><dt>Total</dt><dd className="font-mono">{aed(order.totalAmount)}</dd></div>
            {order.vatIncluded > 0 && order.pricesIncludeVat !== false && <p className="text-right text-[12px] text-ink/65">Includes {order.vatRate ?? 5}% VAT of {aed(order.vatIncluded)}</p>}
          </dl>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2">
          <Card title="Customer">
            <p className="text-[13.5px] font-semibold">{order.customer?.name}</p>
            {order.business && <p className="text-[13px] text-ink/70">{order.business.name}</p>}
            <p className="text-[13px] text-ink/70"><a href={`mailto:${order.customer?.email}`} className="hover:underline">{order.customer?.email}</a></p>
            <p className="text-[13px] text-ink/70"><a href={`tel:${order.customer?.phone}`} className="hover:underline">{order.customer?.phone}</a></p>
            {order.customerUid ? <Badge className="mt-2" tone="blue">Signed-in customer</Badge> : <Badge className="mt-2">Guest checkout</Badge>}
          </Card>
          <Card title="Delivery address">
            <p className="text-[13.5px] leading-relaxed">{a.buildingVilla && <>{a.buildingVilla}<br /></>}{a.address}<br />{a.city}, {a.emirate}</p>
            {order.billingAddress && <p className="mt-3 border-t border-line pt-3 text-[13.5px] leading-relaxed"><span className="font-semibold text-navy">Bill to</span><br />{order.billingAddress.name}<br />{order.billingAddress.buildingVilla && <>{order.billingAddress.buildingVilla}<br /></>}{order.billingAddress.address}<br />{order.billingAddress.city}, {order.billingAddress.emirate}</p>}
            {order.notes && <p className="mt-2 rounded bg-mist p-2 text-[12.5px] text-ink/70">Note: {order.notes}</p>}
          </Card>
        </div>

        <OrderDocuments order={order} onChanged={onChanged} />

        {writable && next.length > 0 && (
          <Card title="Update status">
            <div className="grid gap-3 sm:grid-cols-[180px_1fr_auto] sm:items-end">
              <Select label="New status" value={status} onChange={(event) => setStatus(event.target.value)}>
                <option value="">Choose…</option>
                {next.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
              </Select>
              <Input label="Note (optional)" value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} />
              <AButton onClick={updateStatus} disabled={!status} loading={busy === 'status'}>Update</AButton>
            </div>
            <p className="mt-2 text-[12px] text-ink/65">Only the next steps from “{statusLabel(order.orderStatus)}” are offered.</p>
          </Card>
        )}

        {writable && (
          <Card title="Tracking">
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label="Carrier" value={tracking.carrier} onChange={(event) => setTracking({ ...tracking, carrier: event.target.value })} />
              <Input label="Tracking number" value={tracking.number} onChange={(event) => setTracking({ ...tracking, number: event.target.value })} />
              <Input label="Tracking link" placeholder="https://" value={tracking.url} onChange={(event) => setTracking({ ...tracking, url: event.target.value })} />
            </div>
            <AButton className="mt-3" variant="secondary" onClick={() => patch('tracking', { tracking }, 'Tracking saved')} loading={busy === 'tracking'}>Save tracking</AButton>
          </Card>
        )}

        {writable && (
          <Card title="Payment">
            <p className="text-[13px] text-ink/65">{PAYMENT[order.paymentMethod] ?? order.paymentMethod}. Mark it paid only once the money is received: {order.paymentMethod === 'bank_transfer' ? 'a bank transfer needs its reference.' : 'cash is collected at delivery, so mark the order delivered first or enter the receipt number.'}</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-[180px_1fr_auto] sm:items-end">
              <Select label="Payment status" value={payment.status} onChange={(event) => setPayment({ ...payment, status: event.target.value })}>
                <option value="pending">Pending</option>
                <option value="paid">Paid</option>
                <option value="failed">Failed</option>
                <option value="refunded">Refunded</option>
              </Select>
              <Input label="Reference" value={payment.reference} onChange={(event) => setPayment({ ...payment, reference: event.target.value })} maxLength={120} />
              <AButton variant="secondary" onClick={() => patch('payment', { paymentStatus: payment.status, paymentReference: payment.reference }, 'Payment updated')} disabled={payment.status === order.paymentStatus} loading={busy === 'payment'}>Save</AButton>
            </div>
          </Card>
        )}

        <Card title="History">
          <ol className="space-y-2.5 text-[13px]">
            {[...(order.statusHistory ?? [{ status: 'pending', at: order.createdAt, by: 'customer' }])].reverse().map((entry, index) => (
              <li key={index} className="flex gap-3">
                <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" aria-hidden="true" />
                <span>
                  <span className="font-semibold">{entry.status ? statusLabel(entry.status) : `Payment ${entry.payment}`}</span>
                  <span className="text-ink/65"> · {dateTime(entry.at)} · {entry.by}</span>
                  {entry.note && <span className="block text-ink/70">{entry.note}</span>}
                </span>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </Drawer>
  );
}

export default function Orders() {
  const { data, error, loading, reload, setData } = useAdminData('/orders');
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const status = params.get('status') ?? '';
  const openId = params.get('open');
  const setParam = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (data ?? []).filter((order) => {
      if (status && order.orderStatus !== status) return false;
      if (type && orderChannel(order) !== type) return false;
      if ((from || to) && !inRange(order.createdAt, from, to)) return false;
      return !term || `${order.id} ${order.customer?.name} ${order.customer?.email} ${order.customer?.phone}`.toLowerCase().includes(term);
    });
  }, [data, query, status, type, from, to]);
  const paged = usePaged(rows, 25);
  const open = (data ?? []).find((order) => order.id === openId);

  const exportColumns = [
      { label: 'Order ID', value: (o) => o.id }, { label: 'Date', value: (o) => o.createdAt }, { label: 'Customer', value: (o) => o.customer?.name },
      { label: 'Email', value: (o) => o.customer?.email }, { label: 'Phone', value: (o) => o.customer?.phone }, { label: 'Type', value: orderChannel },
      { label: 'Items', value: (o) => (o.items ?? []).map((l) => `${l.quantity} x ${l.sku || l.handle}`).join('; ') }, { label: 'Subtotal (AED)', type: 'number', value: (o) => o.subtotal },
      { label: 'Discount (AED)', type: 'number', value: (o) => o.discount ?? 0 }, { label: 'Delivery (AED)', type: 'number', value: (o) => o.deliveryFee }, { label: 'Total (AED)', type: 'number', value: (o) => o.totalAmount },
      { label: 'Payment method', value: (o) => o.paymentMethod }, { label: 'Payment status', value: (o) => o.paymentStatus }, { label: 'Order status', value: (o) => o.orderStatus },
      { label: 'Emirate', value: (o) => o.shippingAddress?.emirate }, { label: 'Tracking', value: (o) => o.tracking?.number ?? '' },
  ];

  const dateInput = 'h-10 rounded-md border border-line bg-white px-2 text-[13.5px]';
  return (
    <>
      <PageHeader title="Orders" description="Every order placed on the store." actions={<ExportMenu filename={`orders-${new Date().toISOString().slice(0, 10)}`} title="Order report" subtitle={[status && statusLabel(status), from && `from ${from}`, to && `to ${to}`].filter(Boolean).join(' · ') || 'All orders'} rows={rows} columns={exportColumns} summary={[['Orders', String(rows.length)], ['Value', aed(rows.reduce((s, o) => s + (o.totalAmount || 0), 0))]]} />} />
      <ErrorNote error={error} onRetry={reload} />
      <Card bodyClass="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
          <SearchInput value={query} onChange={(value) => { setQuery(value); paged.setPage(1); }} placeholder="Order ID, name, email or phone" className="min-w-[220px] flex-1" />
          <FilterSelect label="Status" value={status} onChange={(value) => setParam('status', value)}>
            <option value="">All statuses</option>
            {ORDER_STATUSES.map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
          </FilterSelect>
          <FilterSelect label="Type" value={type} onChange={setType}>
            <option value="">Retail and wholesale</option>
            <option value="retail">Retail</option>
            <option value="wholesale">Wholesale</option>
            <option value="mixed">Mixed</option>
          </FilterSelect>
          <input type="date" aria-label="From date" value={from} onChange={(event) => setFrom(event.target.value)} className={dateInput} />
          <input type="date" aria-label="To date" value={to} onChange={(event) => setTo(event.target.value)} className={dateInput} />
        </div>
        {loading ? (
          <TableSkeleton columns={8} />
        ) : (
          <>
            <Table head={['Order', 'Customer', 'Date', 'Type', 'Products', 'Total', 'Payment', 'Status', 'Deliver to']} minWidth={1080}>
              {paged.rows.map((order) => (
                <tr key={order.id} className="cursor-pointer hover:bg-mist/60" onClick={() => setParam('open', order.id)}>
                  <td className={`${td} font-mono text-[12.5px]`}><button type="button" className="font-semibold text-blue hover:underline" onClick={(event) => { event.stopPropagation(); setParam('open', order.id); }}>{order.id}</button></td>
                  <td className={td}><span className="block font-semibold">{order.customer?.name}</span><span className="block text-[12px] text-ink/65">{order.customer?.email}</span></td>
                  <td className={`${td} whitespace-nowrap text-ink/65`}>{dateTime(order.createdAt)}</td>
                  <td className={td}><Badge tone={orderChannel(order) === 'retail' ? 'blue' : 'navy'}><span className="capitalize">{orderChannel(order)}</span></Badge></td>
                  <td className={`${td} text-ink/70`}>{(order.items ?? []).reduce((sum, line) => sum + line.quantity, 0)} items</td>
                  <td className={`${td} whitespace-nowrap font-mono font-semibold`}>{aed(order.totalAmount)}</td>
                  <td className={td}><StatusBadge status={order.paymentStatus} /></td>
                  <td className={td}><StatusBadge status={order.orderStatus} /></td>
                  <td className={`${td} text-ink/65`}>{order.shippingAddress?.emirate}</td>
                </tr>
              ))}
            </Table>
            {!rows.length && <Empty icon={ShoppingCart} title={data?.length ? 'No orders match these filters' : 'No orders yet'} text={data?.length ? 'Try another status, type or date.' : 'Orders placed on the store appear here.'} />}
            <Pagination {...paged} onChange={paged.setPage} />
          </>
        )}
      </Card>
      {open && <OrderDrawer key={open.id + open.updatedAt} order={open} onClose={() => setParam('open', '')} onChanged={(updated) => setData((list) => list.map((order) => (order.id === updated.id ? { ...order, ...updated, id: order.id } : order)))} />}
    </>
  );
}
