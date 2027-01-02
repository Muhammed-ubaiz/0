// Invoices and credit notes.
//
// An invoice is issued once per order, at the tax point (see notifications.js), and saved in
// `invoices/{number}` as a frozen snapshot: the seller's details at the time, the buyer, every
// line and every amount exactly as stored on the order when it was placed. Current product
// prices are never read. The PDF is always redrawn from that snapshot, so a resent or
// re-downloaded invoice is identical to the first.
//
// Numbers come from a counter read and advanced in the same transaction that saves the
// invoice, so they are sequential and unique even when two are issued at the same moment.
// A cancelled or returned order that was already invoiced gets a credit note (its own number
// series) for the full amount; the invoice itself is never changed or deleted.
import { roundAED } from './productData.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import { InvalidRequest } from './orders.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOGO = path.join(__dirname, '..', 'assets', 'logo.png');
const round = (value) => roundAED(value ?? 0);
export const TYPES = { invoice: { counter: 'invoice', field: 'invoice', defaultPrefix: 'INV' }, credit_note: { counter: 'credit_note', field: 'creditNote', defaultPrefix: 'CN' } };

/** The seller as printed on the invoice: from the admin's invoice settings, falling back to the store's contact details. */
export function sellerDetails(site = {}, invoiceSettings = {}) {
  return {
    name: invoiceSettings.legalName || site.companyName || 'Ideal Pack',
    tradeName: site.companyName || '',
    address: invoiceSettings.address || site.address || '',
    phone: site.phone || '',
    email: site.email || '',
    website: invoiceSettings.website || '',
    trn: invoiceSettings.trn || '',
    tradeLicence: invoiceSettings.tradeLicence || '',
    footer: invoiceSettings.footer || '',
  };
}

const addressLines = (a = {}) => [a.buildingVilla, a.address, [a.area || a.city, a.emirate].filter(Boolean).join(', ')].filter(Boolean);
const deliveredAt = (order) => [...(order.statusHistory ?? [])].reverse().find((entry) => entry.status === 'delivered')?.at ?? null;

/** The invoice record for an order: every amount copied from the stored order. */
export function buildDocument({ order, seller, number, type = 'invoice', issuedAt, relatesTo = null, reason = '' }) {
  const total = round(order.totalAmount);
  const vat = round(order.vatIncluded);
  return {
    number,
    type,
    orderId: order.orderId ?? order.id,
    customerUid: order.customerUid ?? null,
    issuedAt,
    supplyDate: type === 'invoice' ? deliveredAt(order) ?? issuedAt : issuedAt,
    relatesTo,
    reason,
    seller,
    buyer: {
      name: order.customer?.name ?? '',
      businessName: order.business?.name ?? '',
      email: order.customer?.email ?? '',
      phone: order.customer?.phone ?? '',
      billingName: order.billingAddress?.name ?? '',
      // The billing address given at checkout; otherwise a wholesale customer's approved business address, or the delivery address.
      billingAddress: order.billingAddress ? addressLines(order.billingAddress) : order.business?.address ? addressLines({ address: order.business.address, area: order.business.area, emirate: order.business.emirate }) : addressLines(order.shippingAddress),
      deliveryAddress: addressLines(order.shippingAddress),
    },
    lines: (order.items ?? []).map((line) => ({ description: line.title, sku: line.sku ?? '', mode: line.mode ?? 'retail', quantity: line.quantity, unitPrice: round(line.price), amount: round(line.lineTotal) })),
    totals: {
      subtotal: round(order.subtotal),
      discount: round(order.discount),
      coupon: order.coupon ?? null,
      delivery: round(order.deliveryFee),
      vatRate: Number(order.vatRate ?? 0),
      vat,
      pricesIncludeVat: order.pricesIncludeVat !== false,
      taxable: round(total - vat),
      total,
      currency: order.currency ?? 'AED',
    },
    payment: { method: order.paymentMethod ?? '', status: order.paymentStatus ?? 'pending', reference: order.paymentReference ?? '' },
    channel: order.channel ?? 'retail',
  };
}

const formatNumber = (prefix, n) => `${prefix}-${String(n).padStart(6, '0')}`;

/**
 * Issues an invoice or credit note for an order, once. Returns { document, created }.
 * Reading the order again inside the transaction means a second request returns the
 * document the first one issued, instead of issuing another.
 */
export async function issueDocument(store, { orderId, type = 'invoice', seller, prefix, reason = '', now = new Date() }) {
  const spec = TYPES[type];
  if (!spec) throw new InvalidRequest('Unknown document type.');
  const cleanPrefix = String(prefix || spec.defaultPrefix).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || spec.defaultPrefix;
  return store.transaction(async (tx) => {
    const order = await tx.get('orders', orderId);
    if (!order) throw new InvalidRequest('Order not found.', 404);
    if (order[spec.field]?.number) {
      const existing = await tx.get('invoices', order[spec.field].number);
      return { document: existing, created: false };
    }
    if (type === 'credit_note' && !order.invoice?.number) throw new InvalidRequest('Only an invoiced order can get a credit note.', 409);
    const counter = await tx.get('counters', spec.counter);
    const next = Number(counter?.next ?? 1);
    const number = formatNumber(cleanPrefix, next);
    const issuedAt = now.toISOString();
    const document = buildDocument({ order: { ...order, orderId: order.orderId ?? orderId }, seller, number, type, issuedAt, relatesTo: type === 'credit_note' ? order.invoice.number : null, reason });
    tx.set('counters', spec.counter, { next: next + 1, updatedAt: issuedAt });
    tx.create('invoices', number, document);
    tx.update('orders', orderId, { [spec.field]: { number, issuedAt }, updatedAt: issuedAt });
    return { document, created: true };
  });
}

// ---- PDF ----------------------------------------------------------------------------------

const C = { navy: '#00234d', blue: '#005cb9', red: '#e52330', ink: '#172033', muted: '#5b6472', line: '#d9dee5', mist: '#f5f7fa' };
const PAYMENT = { cash_on_delivery: 'Cash on delivery', bank_transfer: 'Bank transfer', card: 'Card (Stripe)' };
const PAYMENT_STATUS = { pending: 'Pending', paid: 'Paid', refunded: 'Refunded', failed: 'Failed' };
const money = (value) => Number(value ?? 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Dubai' }) : '');
// The built-in PDF fonts cover Western European text; anything else would print as garbage.
const pdfText = (value) => String(value ?? '').replace(/[−–—]/g, '-').replace(/[^\x20-\x7e -ÿ‘’“”•€]/g, '?');

export function documentTitle(document) {
  const tax = Boolean(document.seller?.trn);
  if (document.type === 'credit_note') return tax ? 'TAX CREDIT NOTE' : 'CREDIT NOTE';
  return tax ? 'TAX INVOICE' : 'INVOICE';
}

/** Draws the invoice or credit note as an A4 PDF. Resolves with the file as a Buffer. */
export function renderPdf(document, { compress = true } = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, compress, bufferPages: true, info: { Title: `${documentTitle(document)} ${document.number}`, Author: pdfText(document.seller.name), Subject: `Order ${document.orderId}` } });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = 40;
    const right = doc.page.width - 40;
    const width = right - left;
    const credit = document.type === 'credit_note';
    const { seller, buyer, totals } = document;

    // Header: logo and seller on the left, title and numbers on the right.
    doc.rect(0, 0, doc.page.width, 4).fill(C.red);
    if (fs.existsSync(LOGO)) doc.image(LOGO, left, 30, { width: 140 });
    doc.fillColor(C.navy).font('Helvetica-Bold').fontSize(19).text(documentTitle(document), left, 30, { width, align: 'right' });
    const meta = [
      [credit ? 'Credit note no.' : 'Invoice no.', document.number],
      ['Date of issue', day(document.issuedAt)],
      !credit && document.supplyDate && day(document.supplyDate) !== day(document.issuedAt) && ['Date of supply', day(document.supplyDate)],
      credit && ['Original invoice', document.relatesTo],
      ['Order reference', document.orderId],
    ].filter(Boolean);
    let y = 58;
    meta.forEach(([label, value]) => {
      doc.font('Helvetica').fontSize(9).fillColor(C.muted).text(label, left + width - 250, y, { width: 120, align: 'right' });
      doc.font('Helvetica-Bold').fillColor(C.ink).text(pdfText(value), left + width - 125, y, { width: 125, align: 'right' });
      y += 13;
    });

    y = Math.max(y, 80) + 14;
    doc.font('Helvetica-Bold').fontSize(10.5).fillColor(C.navy).text(pdfText(seller.name), left, y);
    doc.font('Helvetica').fontSize(9).fillColor(C.ink);
    const sellerLines = [seller.tradeName && seller.tradeName !== seller.name && `Trading as ${seller.tradeName}`, seller.address, [seller.phone, seller.email].filter(Boolean).join('  ·  '), seller.website, seller.trn && `TRN: ${seller.trn}`, seller.tradeLicence && `Trade licence: ${seller.tradeLicence}`].filter(Boolean);
    sellerLines.forEach((line) => doc.text(pdfText(line), left, doc.y, { width: 300 }));

    // Buyer, delivery and payment.
    y = doc.y + 16;
    const col = (width - 24) / 3;
    const block = (title, lines, x) => {
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(C.muted).text(title.toUpperCase(), x, y, { width: col, characterSpacing: 0.6 });
      doc.font('Helvetica').fontSize(9.5).fillColor(C.ink);
      lines.filter(Boolean).forEach((line, index) => doc.font(index === 0 ? 'Helvetica-Bold' : 'Helvetica').text(pdfText(line), x, doc.y + 1, { width: col }));
      return doc.y;
    };
    const ends = [
      block('Bill to', [buyer.billingName || buyer.businessName || buyer.name, (buyer.billingName || buyer.businessName) !== buyer.name && (buyer.billingName || buyer.businessName) && buyer.name, ...buyer.billingAddress, buyer.email, buyer.phone], left),
      block('Deliver to', [buyer.name, ...buyer.deliveryAddress], left + col + 12),
      block('Payment', [PAYMENT[document.payment.method] ?? document.payment.method, `Status: ${PAYMENT_STATUS[document.payment.status] ?? document.payment.status}`, document.payment.reference && `Ref: ${document.payment.reference}`], left + (col + 12) * 2),
    ];
    y = Math.max(...ends) + 18;

    // Lines.
    const cols = [
      { key: 'description', label: 'Description', width: width - 330, align: 'left' },
      { key: 'sku', label: 'SKU', width: 80, align: 'left' },
      { key: 'quantity', label: 'Qty', width: 40, align: 'right' },
      { key: 'unitPrice', label: `Unit price (${totals.currency})`, width: 80, align: 'right' },
      { key: 'vatRate', label: 'VAT', width: 40, align: 'right' },
      { key: 'amount', label: `Amount (${totals.currency})`, width: 90, align: 'right' },
    ];
    const header = () => {
      doc.rect(left, y, width, 20).fill(C.navy);
      let x = left;
      cols.forEach((c) => {
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#ffffff').text(c.label, x + 6, y + 6, { width: c.width - 12, align: c.align });
        x += c.width;
      });
      y += 20;
    };
    header();
    document.lines.forEach((line, index) => {
      const description = `${line.description}${line.mode === 'wholesale' ? ' (wholesale)' : ''}`;
      doc.font('Helvetica').fontSize(9);
      const height = Math.max(18, doc.heightOfString(pdfText(description), { width: cols[0].width - 12 }) + 8);
      if (y + height > doc.page.height - 200) {
        doc.addPage();
        y = 40;
        header();
      }
      if (index % 2 === 1) doc.rect(left, y, width, height).fill(C.mist);
      const values = { description, sku: line.sku, quantity: String(line.quantity), unitPrice: money(line.unitPrice), vatRate: `${totals.vatRate}%`, amount: money(line.amount) };
      let x = left;
      cols.forEach((c) => {
        doc.font('Helvetica').fontSize(9).fillColor(C.ink).text(pdfText(values[c.key]), x + 6, y + 4, { width: c.width - 12, align: c.align });
        x += c.width;
      });
      y += height;
    });
    doc.moveTo(left, y).lineTo(right, y).lineWidth(0.6).strokeColor(C.line).stroke();

    // Totals: every figure from the stored order.
    y += 10;
    const rows = [
      ['Subtotal', money(totals.subtotal)],
      totals.discount > 0 && [`Discount${totals.coupon ? ` (${totals.coupon})` : ''}`, `-${money(totals.discount)}`],
      ['Delivery', totals.delivery > 0 ? money(totals.delivery) : 'Free'],
      [`Taxable amount (excl. VAT)`, money(totals.taxable)],
      [`VAT ${totals.vatRate}%`, money(totals.vat)],
    ].filter(Boolean);
    const boxX = right - 250;
    rows.forEach(([label, value]) => {
      doc.font('Helvetica').fontSize(9.5).fillColor(C.muted).text(label, boxX, y, { width: 160 });
      doc.fillColor(C.ink).text(value, boxX + 160, y, { width: 90, align: 'right' });
      y += 15;
    });
    doc.rect(boxX - 8, y + 2, 258, 24).fill(C.navy);
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#ffffff').text(credit ? `Total credited (${totals.currency})` : `Total (${totals.currency})`, boxX, y + 9, { width: 160 });
    doc.text(money(totals.total), boxX + 160, y + 9, { width: 90, align: 'right' });
    y += 34;
    doc.font('Helvetica').fontSize(8.5).fillColor(C.muted).text(`${totals.pricesIncludeVat ? 'Unit prices and amounts include VAT.' : 'Unit prices and amounts exclude VAT; VAT is added to the taxable amount.'}${totals.discount > 0 ? ' The discount is taken off the goods before delivery is added.' : ''}`, boxX - 8, y, { width: 258 });

    // Notes.
    y = Math.max(doc.y + 18, y + 30);
    const notes = [
      credit && `This credit note cancels invoice ${document.relatesTo} in full${document.reason ? ` (${document.reason})` : ''}.`,
      !seller.trn && 'The supplier’s Tax Registration Number (TRN) is not set in the store settings, so this document is not a tax invoice.',
      seller.footer,
      'Thank you for your business.',
    ].filter(Boolean);
    notes.forEach((note) => doc.font('Helvetica').fontSize(9).fillColor(C.ink).text(pdfText(note), left, doc.y > y ? doc.y + 4 : y, { width }));

    // Page footer.
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0; // the footer sits below the normal margin; don't start a new page
      doc.font('Helvetica').fontSize(8).fillColor(C.muted).text(`${pdfText(seller.name)}  ·  ${document.number}  ·  Page ${i + 1} of ${range.count}`, left, doc.page.height - 30, { width, align: 'center', lineBreak: false });
    }
    doc.end();
  });
}
