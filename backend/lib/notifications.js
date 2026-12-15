// What happens after something changes: which emails go out, and when an invoice or credit
// note is issued. Routes call these after their own work has succeeded; none of them throws,
// so a failed email never undoes an order, a status change or an approval.
//
// Tax point (when the invoice is issued): when the order is delivered or marked paid,
// whichever comes first, and never for a cancelled or returned order. Staff can also issue it
// earlier from the order panel (for example when a business asks for an invoice before
// delivery). A cancelled or returned order that was invoiced gets a credit note.
import { InvalidRequest } from './orders.js';
import { buildDocument, issueDocument, renderPdf, sellerDetails } from './invoice.js';
import { createMailer } from './email/queue.js';
import { STATUS_EMAILS, sampleData, templates } from './email/templates.js';

export const TEMPLATE_KEYS = ['welcome', 'orderConfirmation', 'adminNewOrder', ...STATUS_EMAILS, 'invoice', 'enquiryAdmin', 'wholesaleDecision'];
export const DEFAULT_NOTIFICATION_SETTINGS = {
  email: { enabled: true, fromName: '', replyTo: '', adminRecipients: [], templates: Object.fromEntries(TEMPLATE_KEYS.map((key) => [key, true])) },
  invoice: { legalName: '', address: '', tradeLicence: '', trn: '', website: '', prefix: 'INV', creditPrefix: 'CN', footer: '' },
};

const isEmail = (value) => typeof value === 'string' && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
const text = (value, label, max) => {
  if (value == null || value === '') return '';
  if (typeof value !== 'string') throw new InvalidRequest(`${label} must be text.`);
  const clean = value.trim();
  if (clean.length > max) throw new InvalidRequest(`${label} can be up to ${max} characters.`);
  return clean;
};

/** Email and invoice settings from the admin form, checked field by field. */
export function notificationSettingsInput(body = {}) {
  const email = body.email ?? {};
  const invoice = body.invoice ?? {};
  const recipients = Array.isArray(email.adminRecipients) ? email.adminRecipients : String(email.adminRecipients ?? '').split(/[,\s]+/);
  const adminRecipients = recipients.map((value) => String(value).trim().toLowerCase()).filter(Boolean);
  if (adminRecipients.length > 5) throw new InvalidRequest('Up to 5 addresses can receive staff notifications.');
  const badRecipient = adminRecipients.find((value) => !isEmail(value));
  if (badRecipient) throw new InvalidRequest(`“${badRecipient}” is not a valid email address.`);
  const replyTo = text(email.replyTo, 'Reply-to address', 200).toLowerCase();
  if (replyTo && !isEmail(replyTo)) throw new InvalidRequest('The reply-to address is not a valid email address.');
  const trn = text(invoice.trn, 'TRN', 30).replace(/[\s-]/g, '');
  if (trn && !/^\d{15}$/.test(trn)) throw new InvalidRequest('A UAE Tax Registration Number (TRN) has 15 digits.');
  const prefix = (value, label, fallback) => {
    const clean = text(value, label, 8).toUpperCase();
    if (clean && !/^[A-Z0-9]+$/.test(clean)) throw new InvalidRequest(`${label} can use letters and numbers only.`);
    return clean || fallback;
  };
  const website = text(invoice.website, 'Website', 200);
  if (website && !/^https:\/\//i.test(website)) throw new InvalidRequest('The website must start with https://.');
  return {
    email: {
      enabled: email.enabled !== false,
      fromName: text(email.fromName, 'Sender name', 80),
      replyTo,
      adminRecipients,
      templates: Object.fromEntries(TEMPLATE_KEYS.map((key) => [key, email.templates?.[key] !== false])),
    },
    invoice: {
      legalName: text(invoice.legalName, 'Registered company name', 150),
      address: text(invoice.address, 'Registered address', 300),
      tradeLicence: text(invoice.tradeLicence, 'Trade licence number', 60),
      trn,
      website,
      prefix: prefix(invoice.prefix, 'Invoice number prefix', 'INV'),
      creditPrefix: prefix(invoice.creditPrefix, 'Credit note prefix', 'CN'),
      footer: text(invoice.footer, 'Invoice footer', 500),
    },
  };
}

const withDefaults = (saved) => ({
  email: { ...DEFAULT_NOTIFICATION_SETTINGS.email, ...(saved?.email ?? {}), templates: { ...DEFAULT_NOTIFICATION_SETTINGS.email.templates, ...(saved?.email?.templates ?? {}) } },
  invoice: { ...DEFAULT_NOTIFICATION_SETTINGS.invoice, ...(saved?.invoice ?? {}) },
});

const orderStatusOf = (order) => (order.orderStatus === 'received' || !order.orderStatus ? 'pending' : order.orderStatus);
const compact = (iso) => String(iso ?? '').replace(/[^0-9]/g, '').slice(0, 14);

export function createNotifications({ store, catalog, delivery, siteUrl = 'https://idealpack-store.web.app', log = console, clock = () => new Date() }) {
  const config = async () => withDefaults(await store.get('privateSettings', 'notifications').catch(() => null));
  const site = async () => (await catalog.load()).settings ?? {};
  const storeInfo = (settings) => ({ name: settings.companyName || 'Ideal Pack', siteUrl: siteUrl.replace(/\/$/, ''), phone: settings.phone, email: settings.email, whatsapp: settings.whatsapp, address: settings.address, bankDetails: settings.payments?.bankDetails ?? '' });
  const senderAddress = () => (/<([^>]+)>/.exec(delivery.from)?.[1] ?? delivery.from).trim();

  const pdfAttachment = async (number) => {
    const document = await store.get('invoices', number);
    if (!document) throw new Error(`Invoice ${number} not found.`);
    return { filename: `${number}.pdf`, content: await renderPdf(document), contentType: 'application/pdf' };
  };

  /** Turns a queue record into the email to send, from current data. */
  async function render(record) {
    const [settings, cfg] = await Promise.all([site(), config()]);
    const info = storeInfo(settings);
    const refs = record.refs ?? {};
    const order = refs.orderId ? await store.get('orders', refs.orderId) : null;
    if (refs.orderId && !order) throw new Error(`Order ${refs.orderId} not found.`);
    const withId = order && { ...order, orderId: order.orderId ?? refs.orderId };
    let message;
    let attachments = [];
    switch (record.template) {
      case 'welcome':
        message = templates.welcome({ store: info, customer: { name: refs.name } });
        break;
      case 'orderConfirmation':
      case 'adminNewOrder':
        message = templates[record.template]({ store: info, order: withId });
        break;
      case 'orderStatus': {
        const creditNote = refs.creditNote ? await store.get('invoices', refs.creditNote) : null;
        message = templates.orderStatus({ store: info, order: withId, status: refs.status, creditNote });
        if (creditNote) attachments = [await pdfAttachment(creditNote.number)];
        break;
      }
      case 'invoice': {
        const document = await store.get('invoices', refs.number);
        if (!document) throw new Error(`Invoice ${refs.number} not found.`);
        message = templates.invoice({ store: info, order: withId, invoice: document, resend: Boolean(refs.resend) });
        attachments = [await pdfAttachment(refs.number)];
        break;
      }
      case 'enquiryAdmin': {
        const enquiry = await store.get('inquiries', refs.enquiryId);
        if (!enquiry) throw new Error(`Enquiry ${refs.enquiryId} not found.`);
        message = templates.enquiryAdmin({ store: info, enquiry: { ...enquiry, id: refs.enquiryId } });
        break;
      }
      case 'wholesaleDecision': {
        const profile = await store.get('customers', refs.uid);
        if (!profile?.wholesale) throw new Error('Customer profile not found.');
        message = templates.wholesaleDecision({ store: info, customer: profile, wholesale: profile.wholesale });
        break;
      }
      default:
        throw new Error(`Unknown email template "${record.template}".`);
    }
    const from = cfg.email.fromName ? `${cfg.email.fromName.replace(/[<>"]/g, '')} <${senderAddress()}>` : delivery.from;
    return { ...message, attachments, from, replyTo: cfg.email.replyTo || settings.email || undefined };
  }

  const mailer = createMailer({ store, delivery, render, clock, log });

  /** Sends unless the email (or that template) is switched off in the settings. */
  async function send(templateKey, spec, cfg) {
    const settings = cfg ?? (await config());
    if (!settings.email.enabled || settings.email.templates[templateKey] === false) return { id: spec.id, status: 'disabled' };
    return mailer.send(spec);
  }
  const staffRecipients = async (cfg) => (cfg.email.adminRecipients.length ? cfg.email.adminRecipients : [(await site()).email].filter(isEmail));
  const safely = async (label, fn) => {
    try {
      return await fn();
    } catch (error) {
      log.error(`[Notifications] ${label} failed: ${error.message}`);
      return { error: error.message };
    }
  };

  async function issue(orderId, type, { reason } = {}) {
    const [cfg, settings] = await Promise.all([config(), site()]);
    const seller = sellerDetails(settings, cfg.invoice);
    return issueDocument(store, { orderId, type, seller, prefix: type === 'credit_note' ? cfg.invoice.creditPrefix : cfg.invoice.prefix, reason, now: clock() });
  }

  async function sendInvoice(order, number, { resend = false } = {}) {
    const id = resend ? `invoice-${number}-resend-${compact(clock().toISOString())}` : `invoice-${number}`;
    return send('invoice', { id, type: 'invoice', template: 'invoice', to: order.customer?.email, orderId: order.orderId, refs: { orderId: order.orderId, number, resend } });
  }

  return {
    mailer,
    config,
    render,
    async saveSettings(body) {
      const clean = notificationSettingsInput(body);
      await store.set('privateSettings', 'notifications', { ...clean, updatedAt: clock().toISOString() });
      return clean;
    },

    welcome: (user, name) => safely('Welcome email', async () => {
      if (!isEmail(user.email)) return { status: 'no-email' };
      return send('welcome', { id: `welcome-${user.uid}`, type: 'welcome', template: 'welcome', to: user.email, refs: { name: name || user.name || '' } });
    }),

    /** After checkout saved an order: the customer's confirmation and the staff notification. */
    orderPlaced: (order) => safely(`Order ${order.orderId} emails`, async () => {
      const cfg = await config();
      const refs = { orderId: order.orderId };
      return [
        await send('orderConfirmation', { id: `order-${order.orderId}-confirmation`, type: 'order_confirmation', template: 'orderConfirmation', to: order.customer?.email, orderId: order.orderId, refs }, cfg),
        await send('adminNewOrder', { id: `order-${order.orderId}-admin`, type: 'admin_new_order', template: 'adminNewOrder', to: await staffRecipients(cfg), orderId: order.orderId, refs }, cfg),
      ];
    }),

    /**
     * After a status or payment change (from the dashboard or the admin API): the status email,
     * then the invoice at the tax point, or a credit note when an invoiced order is cancelled.
     * Each step is keyed by order and status, so calling this twice sends nothing new.
     */
    orderUpdated: (orderId) => safely(`Order ${orderId} update`, async () => {
      let order = await store.get('orders', orderId);
      if (!order) throw new InvalidRequest('Order not found.', 404);
      order = { ...order, orderId: order.orderId ?? orderId };
      const status = orderStatusOf(order);
      const outcome = { status, emails: [], invoice: order.invoice ?? null, creditNote: order.creditNote ?? null };
      let creditNumber = null;
      if (['cancelled', 'returned'].includes(status) && order.invoice?.number) {
        const { document } = await issue(orderId, 'credit_note', { reason: status === 'returned' ? 'Order returned' : 'Order cancelled' });
        creditNumber = document.number;
        outcome.creditNote = { number: document.number, issuedAt: document.issuedAt };
      }
      if (STATUS_EMAILS.includes(status)) {
        outcome.emails.push(await send(status, { id: `order-${orderId}-status-${status}`, type: `status_${status}`, template: 'orderStatus', to: order.customer?.email, orderId, refs: { orderId, status, creditNote: creditNumber } }));
      }
      const taxPoint = (status === 'delivered' || order.paymentStatus === 'paid') && !['cancelled', 'returned'].includes(status);
      if (taxPoint && !order.invoice?.number) {
        const { document } = await issue(orderId, 'invoice');
        outcome.invoice = { number: document.number, issuedAt: document.issuedAt };
        outcome.emails.push(await sendInvoice(order, document.number));
      }
      // Staff activity is also when earlier failed emails get their automatic retry.
      outcome.retried = (await mailer.processDue({ limit: 5 }).catch(() => [])).length;
      return outcome;
    }),

    /** Staff issue the invoice before the automatic tax point (confirmed orders onwards). */
    issueInvoice: async (orderId) => {
      const order = await store.get('orders', orderId);
      if (!order) throw new InvalidRequest('Order not found.', 404);
      const status = orderStatusOf(order);
      if (['pending', 'cancelled', 'returned'].includes(status)) throw new InvalidRequest(status === 'pending' ? 'Confirm the order before issuing its invoice.' : `A ${status} order can’t be invoiced.`, 409);
      const { document, created } = await issue(orderId, 'invoice');
      const email = created ? await sendInvoice({ ...order, orderId: order.orderId ?? orderId }, document.number) : null;
      return { invoice: { number: document.number, issuedAt: document.issuedAt }, created, email };
    },

    resendDocument: async (orderId, type = 'invoice') => {
      const order = await store.get('orders', orderId);
      const field = type === 'credit_note' ? 'creditNote' : 'invoice';
      if (!order?.[field]?.number) throw new InvalidRequest(type === 'credit_note' ? 'This order has no credit note.' : 'This order has no invoice yet.', 404);
      if (!isEmail(order.customer?.email)) throw new InvalidRequest('This order has no customer email address.', 409);
      // A resend is a new, separate email on purpose, so it isn't treated as a duplicate.
      return sendInvoice({ ...order, orderId: order.orderId ?? orderId }, order[field].number, { resend: true });
    },

    enquiry: (enquiry) => safely(`Enquiry ${enquiry.id} email`, async () => {
      if (enquiry.type === 'newsletter') return { status: 'skipped' }; // marketing sign-ups get no transactional email
      const cfg = await config();
      return send('enquiryAdmin', { id: `enquiry-${enquiry.id}-admin`, type: 'enquiry_admin', template: 'enquiryAdmin', to: await staffRecipients(cfg), refs: { enquiryId: enquiry.id } }, cfg);
    }),

    /** After an admin approves or rejects a wholesale request. Keyed by the decision, so each decision emails once. */
    wholesaleDecision: (uid) => safely(`Wholesale email for ${uid}`, async () => {
      const profile = await store.get('customers', uid);
      const status = profile?.wholesale?.status;
      if (!['approved', 'rejected'].includes(status)) throw new InvalidRequest('There is no wholesale decision to email.', 409);
      return send('wholesaleDecision', { id: `wholesale-${uid}-${status}-${compact(profile.wholesale.reviewedAt)}`, type: `wholesale_${status}`, template: 'wholesaleDecision', to: profile.email, refs: { uid } });
    }),

    documentPdf: async (number) => {
      const document = await store.get('invoices', number);
      if (!document) throw new InvalidRequest('Invoice not found.', 404);
      return { document, pdf: await renderPdf(document) };
    },

    /** A template rendered with sample data, for the admin's previews. Never sent or stored. */
    preview: async (key) => {
      const info = storeInfo(await site());
      const samples = sampleData(info);
      const [template, status] = STATUS_EMAILS.includes(key) ? ['orderStatus', key] : [key, null];
      if (!templates[template]) throw new InvalidRequest('Unknown template.', 404);
      const data = status ? { ...samples.orderStatus, status } : samples[template];
      return templates[template](data);
    },

    samplePdf: async () => {
      const [cfg, settings] = await Promise.all([config(), site()]);
      const { order } = sampleData(storeInfo(settings)).orderConfirmation;
      return renderPdf(buildDocument({ order: { ...order, paymentStatus: 'paid' }, seller: sellerDetails(settings, cfg.invoice), number: `${cfg.invoice.prefix}-SAMPLE`, issuedAt: clock().toISOString() }));
    },
  };
}
