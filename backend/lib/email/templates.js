// Transactional email templates: each returns { subject, html, text }.
// The HTML is table-based with inline styles (what Gmail, Outlook, Apple Mail and Yahoo all
// render the same), one 600px column that shrinks on phones, and a plain-text version of the
// same content. Every value from an order or form is escaped.
//
// Marketing (newsletter) email is deliberately not here: these go only to people about their
// own account, order or enquiry.

const COLORS = { navy: '#00234d', brand: '#003b80', blue: '#005cb9', red: '#e52330', ink: '#172033', muted: '#5b6472', line: '#e5e7eb', mist: '#f5f7fa', sky: '#e8f0fa' };
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const aed = (value) => `AED ${Number(value ?? 0).toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (iso) => (iso ? new Date(iso).toLocaleDateString('en-AE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dubai' }) : '');
const PAYMENT = { cash_on_delivery: 'Cash on delivery', bank_transfer: 'Bank transfer', card: 'Card (Stripe)' };
const firstName = (name) => String(name ?? '').trim().split(/\s+/)[0] || 'there';

// ---- Building blocks -----------------------------------------------------------------

function layout({ store, preheader, heading, intro, body = '', cta, footerNote }) {
  const contactLine = [store.phone && `Phone ${esc(store.phone)}`, store.whatsapp && `WhatsApp ${esc(store.whatsapp)}`, store.email && `<a href="mailto:${esc(store.email)}" style="color:${COLORS.blue};text-decoration:none">${esc(store.email)}</a>`].filter(Boolean).join(' &nbsp;·&nbsp; ');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"><meta name="color-scheme" content="light"><title>${esc(heading)}</title>
<style>@media (max-width:620px){.container{width:100%!important}.px{padding-left:20px!important;padding-right:20px!important}.stack td{display:block!important;width:100%!important;text-align:left!important}}</style></head>
<body style="margin:0;padding:0;background:${COLORS.mist};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader ?? intro ?? '')}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.mist}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:#ffffff;border:1px solid ${COLORS.line};border-radius:12px;overflow:hidden">
<tr><td style="height:4px;background:${COLORS.red};line-height:4px;font-size:0">&nbsp;</td></tr>
<tr><td class="px" style="padding:24px 32px 8px"><a href="${esc(store.siteUrl)}" style="text-decoration:none"><img src="${esc(store.siteUrl)}/logo-original.png" width="150" height="36" alt="${esc(store.name)}" style="display:block;border:0;height:auto;width:150px"></a></td></tr>
<tr><td class="px" style="padding:16px 32px 8px;font-family:${FONT};color:${COLORS.ink}">
<h1 style="margin:0 0 8px;font-size:22px;line-height:1.3;color:${COLORS.navy};font-weight:700">${esc(heading)}</h1>
${intro ? `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${COLORS.ink}">${intro}</p>` : ''}
${body}
${cta ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0 8px"><tr><td style="border-radius:8px;background:${COLORS.blue}"><a href="${esc(cta.url)}" style="display:inline-block;padding:12px 22px;font-family:${FONT};font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:8px">${esc(cta.label)}</a></td></tr></table>` : ''}
</td></tr>
<tr><td class="px" style="padding:20px 32px 28px;font-family:${FONT};font-size:12.5px;line-height:1.6;color:${COLORS.muted};border-top:1px solid ${COLORS.line}">
${footerNote ? `<p style="margin:0 0 10px">${footerNote}</p>` : ''}
<p style="margin:0 0 4px;font-weight:700;color:${COLORS.navy}">${esc(store.name)}</p>
${store.address ? `<p style="margin:0 0 4px">${esc(store.address)}</p>` : ''}
${contactLine ? `<p style="margin:0 0 4px">${contactLine}</p>` : ''}
<p style="margin:0"><a href="${esc(store.siteUrl)}" style="color:${COLORS.blue};text-decoration:none">${esc(store.siteUrl.replace(/^https?:\/\//, ''))}</a></p>
</td></tr></table>
<p style="margin:12px 0 0;font-family:${FONT};font-size:11.5px;color:${COLORS.muted}">You’re receiving this because of your account, order or enquiry with ${esc(store.name)}.</p>
</td></tr></table></body></html>`;
}

const textFooter = (store) => ['', '—', store.name, store.address, store.phone && `Phone: ${store.phone}`, store.whatsapp && `WhatsApp: ${store.whatsapp}`, store.email && `Email: ${store.email}`, store.siteUrl].filter((line) => line !== undefined && line !== null && line !== false).join('\n');

/** The order's lines and totals, as an HTML table and as text. All amounts are the stored order's. */
function orderSummary(order) {
  const rows = (order.items ?? []).map((line) => `<tr>
<td style="padding:10px 0;border-bottom:1px solid ${COLORS.line};font-size:14px;line-height:1.45;color:${COLORS.ink}">${esc(line.title)}${line.mode === 'wholesale' ? ` <span style="color:${COLORS.muted}">(wholesale)</span>` : ''}<br><span style="font-size:12px;color:${COLORS.muted}">${line.sku ? `SKU ${esc(line.sku)} · ` : ''}${esc(line.quantity)} × ${esc(aed(line.price))}</span></td>
<td align="right" style="padding:10px 0 10px 12px;border-bottom:1px solid ${COLORS.line};font-size:14px;white-space:nowrap;color:${COLORS.ink}">${esc(aed(line.lineTotal))}</td></tr>`).join('');
  const vatLine = Number(order.vatIncluded) > 0
    ? order.pricesIncludeVat === false
      ? [`VAT ${order.vatRate ?? 5}%`, aed(order.vatIncluded)]
      : null
    : null;
  const totals = [
    ['Subtotal', aed(order.subtotal)],
    Number(order.discount) > 0 && [`Discount${order.coupon ? ` (${order.coupon})` : ''}`, `−${aed(order.discount)}`],
    ['Delivery', Number(order.deliveryFee) > 0 ? aed(order.deliveryFee) : 'Free'],
    vatLine,
  ].filter(Boolean);
  const totalRows = totals.map(([label, value]) => `<tr><td style="padding:3px 0;font-size:14px;color:${COLORS.muted}">${esc(label)}</td><td align="right" style="padding:3px 0;font-size:14px;color:${COLORS.ink}">${esc(value)}</td></tr>`).join('');
  const vatNote = Number(order.vatIncluded) > 0 && order.pricesIncludeVat !== false ? `<tr><td colspan="2" align="right" style="padding:2px 0 0;font-size:12px;color:${COLORS.muted}">Includes ${esc(order.vatRate ?? 5)}% VAT of ${esc(aed(order.vatIncluded))}</td></tr>` : '';
  const html = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 4px;font-family:${FONT}">${rows}</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 0;font-family:${FONT}">${totalRows}
<tr><td style="padding:8px 0 0;font-size:16px;font-weight:700;color:${COLORS.navy};border-top:1px solid ${COLORS.line}">Total</td><td align="right" style="padding:8px 0 0;font-size:16px;font-weight:700;color:${COLORS.navy};border-top:1px solid ${COLORS.line}">${esc(aed(order.totalAmount))}</td></tr>${vatNote}</table>`;
  const text = [
    ...(order.items ?? []).map((line) => `- ${line.title}${line.mode === 'wholesale' ? ' (wholesale)' : ''}${line.sku ? ` [${line.sku}]` : ''}: ${line.quantity} × ${aed(line.price)} = ${aed(line.lineTotal)}`),
    '',
    ...totals.map(([label, value]) => `${label}: ${value}`),
    `Total: ${aed(order.totalAmount)}`,
    Number(order.vatIncluded) > 0 && order.pricesIncludeVat !== false ? `(Includes ${order.vatRate ?? 5}% VAT of ${aed(order.vatIncluded)})` : null,
  ].filter((line) => line !== null).join('\n');
  return { html, text };
}

function detailsBox(rows) {
  const cells = rows.filter(([, value]) => value).map(([label, value]) => `<tr><td style="padding:4px 12px 4px 0;font-size:13px;color:${COLORS.muted};vertical-align:top;white-space:nowrap">${esc(label)}</td><td style="padding:4px 0;font-size:14px;color:${COLORS.ink}">${value}</td></tr>`).join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 16px;background:${COLORS.sky};border-radius:8px;font-family:${FONT}"><tr><td style="padding:12px 16px"><table role="presentation" cellpadding="0" cellspacing="0">${cells}</table></td></tr></table>`;
}
const detailsText = (rows) => rows.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`).join('\n');
const addressLines = (a = {}) => [a.buildingVilla, a.address, [a.city, a.emirate].filter(Boolean).join(', ')].filter(Boolean);
const orderUrl = (store) => `${store.siteUrl}/account`;

// ---- Order status wording -------------------------------------------------------------

const STATUS = {
  confirmed: { subject: 'Your order {id} is confirmed', heading: 'Your order is confirmed', intro: 'Good news, {name}: we’ve checked your order and confirmed it. We’ll let you know as it moves along.' },
  processing: { subject: 'We’re preparing your order {id}', heading: 'We’re preparing your order', intro: '{name}, our team has started preparing your order.' },
  packed: { subject: 'Your order {id} is packed', heading: 'Your order is packed', intro: '{name}, your order is packed and waiting for the courier.' },
  shipped: { subject: 'Your order {id} is on the way', heading: 'Your order is on the way', intro: '{name}, your order has left our warehouse and is on its way to you.' },
  delivered: { subject: 'Your order {id} has been delivered', heading: 'Your order has been delivered', intro: '{name}, your order has been delivered. Thank you for shopping with us.' },
  cancelled: { subject: 'Your order {id} has been cancelled', heading: 'Your order has been cancelled', intro: '{name}, your order has been cancelled.' },
  returned: { subject: 'Your return for order {id} is complete', heading: 'Your return is complete', intro: '{name}, we’ve received the items you returned.' },
  delivery_failed: { subject: 'We couldn’t deliver your order {id}', heading: 'We couldn’t deliver your order', intro: '{name}, our courier couldn’t deliver your order. Our team will contact you to arrange another time.' },
};
export const STATUS_EMAILS = Object.keys(STATUS);
const fill = (template, order, escape = true) => template.replace('{id}', order.orderId ?? order.id).replace('{name}', escape ? esc(firstName(order.customer?.name)) : firstName(order.customer?.name));

// ---- Templates --------------------------------------------------------------------------

export const templates = {
  welcome({ store, customer }) {
    const name = firstName(customer.name);
    const intro = `Hi ${esc(name)}, thanks for creating an account with ${esc(store.name)}. You can now save delivery addresses, track your orders and reorder in a few clicks.`;
    const body = `<p style="margin:0 0 12px;font-size:15px;line-height:1.6">Buying for a shop, restaurant or café? Add your business details on your account page to request wholesale prices. Our team reviews requests, usually within one working day.</p>`;
    return {
      subject: `Welcome to ${store.name}`,
      html: layout({ store, heading: `Welcome to ${store.name}`, intro, body, cta: { label: 'Go to my account', url: orderUrl(store) }, footerNote: 'Forgot your password later? Use “Forgot password?” on the sign-in page and we’ll email you a reset link.' }),
      text: [`Welcome to ${store.name}`, '', `Hi ${name}, thanks for creating an account. You can now save delivery addresses, track your orders and reorder in a few clicks.`, '', 'Buying for a business? Add your business details on your account page to request wholesale prices.', '', `My account: ${orderUrl(store)}`, textFooter(store)].join('\n'),
    };
  },

  orderConfirmation({ store, order }) {
    const summary = orderSummary(order);
    const address = addressLines(order.shippingAddress);
    const rows = [['Order', esc(order.orderId)], ['Placed', esc(date(order.createdAt))], ['Payment', esc(PAYMENT[order.paymentMethod] ?? order.paymentMethod)], ['Deliver to', address.map(esc).join('<br>')]];
    const bank = order.paymentMethod === 'bank_transfer' && store.bankDetails ? `<p style="margin:12px 0;font-size:14px;line-height:1.6"><strong>Bank transfer details</strong><br>${esc(store.bankDetails).replace(/\n/g, '<br>')}<br>Please use your order number ${esc(order.orderId)} as the reference.</p>` : '';
    return {
      subject: `Order ${order.orderId} received – thank you`,
      html: layout({ store, preheader: `We’ve received order ${order.orderId}.`, heading: 'Thank you for your order', intro: `Hi ${esc(firstName(order.customer?.name))}, we’ve received your order and will confirm it shortly.`, body: detailsBox(rows) + summary.html + bank, cta: order.customerUid ? { label: 'Track your order', url: orderUrl(store) } : null }),
      text: ['Thank you for your order', '', `Hi ${firstName(order.customer?.name)}, we’ve received your order and will confirm it shortly.`, '', detailsText([['Order', order.orderId], ['Placed', date(order.createdAt)], ['Payment', PAYMENT[order.paymentMethod] ?? order.paymentMethod], ['Deliver to', address.join(', ')]]), '', summary.text, order.paymentMethod === 'bank_transfer' && store.bankDetails ? `\nBank transfer details:\n${store.bankDetails}\nReference: ${order.orderId}` : '', order.customerUid ? `\nTrack your order: ${orderUrl(store)}` : '', textFooter(store)].join('\n'),
    };
  },

  adminNewOrder({ store, order }) {
    const summary = orderSummary(order);
    const rows = [['Order', esc(order.orderId)], ['Customer', `${esc(order.customer?.name)}<br>${esc(order.customer?.email)} · ${esc(order.customer?.phone)}`], ['Business', esc(order.business?.name)], ['Channel', esc(order.channel)], ['Payment', esc(PAYMENT[order.paymentMethod] ?? order.paymentMethod)], ['Deliver to', addressLines(order.shippingAddress).map(esc).join('<br>')], ['Note', esc(order.notes)]];
    return {
      subject: `New order ${order.orderId} – ${aed(order.totalAmount)}`,
      html: layout({ store, heading: 'New order received', intro: `A new ${esc(order.channel ?? 'retail')} order for ${esc(aed(order.totalAmount))} is waiting to be confirmed.`, body: detailsBox(rows) + summary.html, cta: { label: 'Open in the dashboard', url: `${store.siteUrl}/admin/orders?open=${encodeURIComponent(order.orderId)}` } }),
      text: ['New order received', '', detailsText([['Order', order.orderId], ['Customer', `${order.customer?.name} (${order.customer?.email}, ${order.customer?.phone})`], ['Business', order.business?.name], ['Channel', order.channel], ['Payment', PAYMENT[order.paymentMethod] ?? order.paymentMethod], ['Deliver to', addressLines(order.shippingAddress).join(', ')], ['Note', order.notes]]), '', summary.text, '', `Dashboard: ${store.siteUrl}/admin/orders?open=${order.orderId}`].join('\n'),
    };
  },

  orderStatus({ store, order, status, creditNote }) {
    const words = STATUS[status];
    const tracking = status === 'shipped' && order.tracking?.number ? order.tracking : null;
    const plainRows = [['Order', order.orderId], tracking && ['Courier', tracking.carrier], tracking && ['Tracking number', tracking.number], creditNote && ['Credit note', creditNote.number]].filter(Boolean);
    const rows = plainRows.map(([label, value]) => [label, esc(value)]);
    const plainIntro = fill(words.intro, order, false);
    const extra = {
      cancelled: `<p style="margin:12px 0;font-size:14px;line-height:1.6">${order.paymentStatus === 'paid' ? 'As you had already paid, our team will contact you about your refund.' : 'Nothing more is needed from you.'} If you didn’t ask for this or have a question, just reply to this email or message us on WhatsApp.</p>`,
      returned: `<p style="margin:12px 0;font-size:14px;line-height:1.6">If a refund is due, our team will be in touch about it.</p>`,
      delivered: `<p style="margin:12px 0;font-size:14px;line-height:1.6">If anything isn’t right with your order, reply to this email and we’ll help.</p>`,
    }[status] ?? '';
    const summary = ['confirmed', 'cancelled'].includes(status) ? orderSummary(order) : null;
    const trackCta = tracking?.url ? { label: 'Track your parcel', url: tracking.url } : order.customerUid ? { label: 'View your order', url: orderUrl(store) } : null;
    return {
      subject: fill(words.subject, order),
      html: layout({ store, heading: words.heading, intro: fill(words.intro, order), body: detailsBox(rows) + (summary ? summary.html : '') + extra, cta: trackCta, footerNote: creditNote ? `The credit note ${esc(creditNote.number)} for this order is attached.` : null }),
      text: [words.heading, '', plainIntro, '', detailsText(plainRows), summary ? `\n${summary.text}` : '', tracking?.url ? `\nTrack your parcel: ${tracking.url}` : order.customerUid ? `\nView your order: ${orderUrl(store)}` : '', textFooter(store)].join('\n'),
    };
  },

  invoice({ store, order, invoice, resend = false }) {
    const credit = invoice.type === 'credit_note';
    const label = credit ? 'credit note' : 'invoice';
    const rows = [[credit ? 'Credit note' : 'Invoice', esc(invoice.number)], ['Order', esc(order.orderId)], ['Date', esc(date(invoice.issuedAt))], ['Amount', esc(aed(invoice.totals.total))], credit && ['For invoice', esc(invoice.relatesTo)]].filter(Boolean);
    return {
      subject: `Your ${label} ${invoice.number} for order ${order.orderId}`,
      html: layout({ store, heading: `Your ${label} is attached`, intro: `Hi ${esc(firstName(order.customer?.name))}, ${resend ? 'as requested, here is' : 'please find attached'} the ${label} for your order.`, body: detailsBox(rows), cta: order.customerUid ? { label: 'View your orders', url: orderUrl(store) } : null, footerNote: `Keep this ${label} for your records. It’s also available on your account page if you ordered while signed in.` }),
      text: [`Your ${label} is attached`, '', `Hi ${firstName(order.customer?.name)}, ${resend ? 'as requested, here is' : 'please find attached'} the ${label} (PDF) for your order.`, '', detailsText([[credit ? 'Credit note' : 'Invoice', invoice.number], ['Order', order.orderId], ['Date', date(invoice.issuedAt)], ['Amount', aed(invoice.totals.total)], credit && ['For invoice', invoice.relatesTo]].filter(Boolean)), textFooter(store)].join('\n'),
    };
  },

  enquiryAdmin({ store, enquiry }) {
    const kind = { wholesale: 'Wholesale enquiry', customization: 'Custom packaging enquiry', contact: 'Contact message' }[enquiry.type] ?? 'Enquiry';
    const rows = [['From', `${esc(enquiry.name)}<br>${esc(enquiry.email)} · ${esc(enquiry.phone)}`], ['Business', esc(enquiry.details?.business ?? enquiry.business)], ['Reference', esc(enquiry.id)]];
    const message = `<p style="margin:0 0 12px;padding:12px 16px;background:${COLORS.mist};border-left:3px solid ${COLORS.blue};font-size:14px;line-height:1.6;white-space:pre-wrap">${esc(enquiry.message)}</p>`;
    return {
      subject: `${kind} from ${enquiry.name}`,
      html: layout({ store, heading: kind, intro: 'A new enquiry came in through the website.', body: detailsBox(rows) + message, cta: { label: 'Open enquiries', url: `${store.siteUrl}/admin/enquiries` } }),
      text: [kind, '', detailsText([['From', `${enquiry.name} (${enquiry.email}, ${enquiry.phone})`], ['Business', enquiry.details?.business ?? enquiry.business], ['Reference', enquiry.id]]), '', enquiry.message, '', `Enquiries: ${store.siteUrl}/admin/enquiries`].join('\n'),
    };
  },

  wholesaleDecision({ store, customer, wholesale }) {
    const approved = wholesale.status === 'approved';
    const name = firstName(customer.name || wholesale.contactName);
    const say = (e) => approved
      ? `Hi ${e(name)}, your wholesale account for ${e(wholesale.businessName)} is approved. You can now buy wholesale packs at wholesale prices.`
      : `Hi ${e(name)}, thank you for your interest in a wholesale account for ${e(wholesale.businessName)}. We’re unable to approve it at the moment.`;
    const intro = say(esc);
    const note = wholesale.note ? `<p style="margin:0 0 12px;padding:12px 16px;background:${COLORS.mist};border-left:3px solid ${COLORS.blue};font-size:14px;line-height:1.6">${esc(wholesale.note)}</p>` : '';
    const after = approved ? '' : `<p style="margin:0 0 12px;font-size:14px;line-height:1.6">You can still shop at our regular prices, and you’re welcome to contact us if your details change.</p>`;
    return {
      subject: approved ? 'Your wholesale account is approved' : 'About your wholesale account request',
      html: layout({ store, heading: approved ? 'Your wholesale account is approved' : 'Your wholesale account request', intro, body: note + after, cta: approved ? { label: 'Shop wholesale', url: `${store.siteUrl}/wholesale` } : { label: 'Go to my account', url: orderUrl(store) } }),
      text: [approved ? 'Your wholesale account is approved' : 'Your wholesale account request', '', say(String), wholesale.note ? `\nNote from our team: ${wholesale.note}` : '', approved ? `\nShop wholesale: ${store.siteUrl}/wholesale` : '\nYou can still shop at our regular prices.', textFooter(store)].join('\n'),
    };
  },
};

/** Sample data for the admin's template previews (clearly labelled, never stored). */
export function sampleData(store) {
  const order = {
    orderId: 'IP-SAMPLE-0001', createdAt: new Date().toISOString(), customerUid: 'sample', channel: 'retail',
    customer: { name: 'Sample Customer', email: 'customer@example.com', phone: '050 123 4567' },
    shippingAddress: { emirate: 'Dubai', city: 'Dubai', address: 'Sample Street 1, Al Quoz', buildingVilla: 'Warehouse 4' },
    items: [{ title: 'Sample Paper Cup 8oz (50 pcs)', sku: 'SAMPLE-1', quantity: 2, price: 12.5, lineTotal: 25, mode: 'retail' }, { title: 'Sample Foil Container 450ml', sku: 'SAMPLE-2', quantity: 1, price: 30, lineTotal: 30, mode: 'retail' }],
    subtotal: 55, discount: 5.5, coupon: 'SAMPLE10', deliveryFee: 15, vatIncluded: 3.12, vatRate: 5, pricesIncludeVat: true, totalAmount: 64.5,
    paymentMethod: 'cash_on_delivery', paymentStatus: 'pending', orderStatus: 'shipped', tracking: { carrier: 'Sample Courier', number: 'TRACK123', url: 'https://example.com/track' },
  };
  const invoice = { number: 'INV-SAMPLE', type: 'invoice', issuedAt: new Date().toISOString(), totals: { total: 64.5 } };
  return {
    welcome: { store, customer: { name: 'Sample Customer' } },
    orderConfirmation: { store, order },
    adminNewOrder: { store, order },
    orderStatus: { store, order, status: 'shipped' },
    invoice: { store, order, invoice },
    enquiryAdmin: { store, enquiry: { id: 'INQ-SAMPLE', type: 'wholesale', name: 'Sample Buyer', email: 'buyer@example.com', phone: '050 123 4567', message: 'We need 50 cartons of 8oz paper cups every month. Please send a quote.', details: { business: 'Sample Café' } } },
    wholesaleDecision: { store, customer: { name: 'Sample Customer' }, wholesale: { status: 'approved', businessName: 'Sample Café', note: '' } },
  };
}
