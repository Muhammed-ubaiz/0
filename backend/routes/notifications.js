// Admin routes for emails and invoices, added to the admin router (so every one already has a
// signed-in staff member). Viewing needs orders.read; sending, retrying and issuing need
// orders.write; email and invoice settings and previews need the settings permissions.
import { audit } from '../lib/adminAuth.js';
import { InvalidRequest } from '../lib/orders.js';

const safeId = (value) => String(value ?? '').slice(0, 120);
const sendPdf = (res, { document, pdf }, inline) => {
  res.set('Content-Type', 'application/pdf');
  res.set('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${document.number}.pdf"`);
  res.set('Cache-Control', 'private, no-store');
  res.send(pdf);
};

export function addNotificationRoutes(router, { store, notifications, delivery, allow, handle }) {
  // Email history: all recent emails, or one order's.
  router.get('/emails', allow('orders.read'), handle(async (req, res) => {
    // Opening the history also runs the automatic retries that are due (see email/queue.js).
    if (!req.query.orderId) await notifications.mailer.processDue({ limit: 10 }).catch(() => []);
    const list = req.query.orderId ? await store.find('emails', 'orderId', safeId(req.query.orderId)) : await store.all('emails', { orderBy: 'createdAt', limit: 300 });
    list.sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
    res.json({ emails: list, provider: delivery.status });
  }));

  router.post('/emails/:id/retry', allow('orders.write'), handle(async (req, res) => {
    const record = await store.get('emails', safeId(req.params.id));
    if (!record) throw new InvalidRequest('Email not found.', 404);
    if (record.status === 'sent') throw new InvalidRequest('This email was already sent.', 409);
    const result = await notifications.mailer.retry(record.id);
    await audit(store, req, 'email.retry', record.id, { result: result.status });
    res.json(result);
  }));

  router.post('/emails/process', allow('orders.write'), handle(async (req, res) => {
    const results = await notifications.mailer.processDue({ limit: 20 });
    await audit(store, req, 'email.process', `${results.length} emails`);
    res.json({ results });
  }));

  // Privacy: removes email records older than the retention period (default 365 days).
  router.post('/emails/purge', allow('settings.write'), handle(async (req, res) => {
    const days = req.body?.days === undefined ? 365 : Number(req.body.days);
    let removed;
    try {
      removed = await notifications.mailer.purge({ days });
    } catch (error) {
      throw new InvalidRequest(error.message);
    }
    await audit(store, req, 'email.purge', `${removed} emails`, { days });
    res.json({ removed, days });
  }));

  // Called by the dashboard after it saved a status or payment change in Firestore.
  router.post('/orders/:id/notify', allow('orders.write'), handle(async (req, res) => {
    const result = await notifications.orderUpdated(safeId(req.params.id));
    if (result.error) throw new InvalidRequest(result.error, 409);
    res.json(result);
  }));

  router.post('/orders/:id/invoice', allow('orders.write'), handle(async (req, res) => {
    const result = await notifications.issueInvoice(safeId(req.params.id));
    if (result.created) await audit(store, req, 'invoice.issue', result.invoice.number, { orderId: req.params.id });
    res.status(result.created ? 201 : 200).json(result);
  }));

  router.post('/orders/:id/invoice/resend', allow('orders.write'), handle(async (req, res) => {
    const type = req.body?.type === 'credit_note' ? 'credit_note' : 'invoice';
    const result = await notifications.resendDocument(safeId(req.params.id), type);
    await audit(store, req, 'invoice.resend', req.params.id, { type, result: result.status });
    res.json(result);
  }));

  // ?doc=credit-note for the credit note; ?inline=1 to open it in the browser (print).
  router.get('/orders/:id/invoice.pdf', allow('orders.read'), handle(async (req, res) => {
    const order = await store.get('orders', safeId(req.params.id));
    const field = req.query.doc === 'credit-note' ? 'creditNote' : 'invoice';
    if (!order?.[field]?.number) throw new InvalidRequest(field === 'creditNote' ? 'This order has no credit note.' : 'This order has no invoice yet.', 404);
    sendPdf(res, await notifications.documentPdf(order[field].number), req.query.inline === '1');
  }));

  router.post('/customers/:uid/wholesale-email', allow('customers.write'), handle(async (req, res) => {
    const result = await notifications.wholesaleDecision(safeId(req.params.uid));
    if (result.error) throw new InvalidRequest(result.error, 409);
    res.json(result);
  }));

  // Settings and previews.
  router.get('/notification-settings', allow('settings.read'), handle(async (req, res) => {
    res.json({ settings: await notifications.config(), provider: delivery.status });
  }));

  router.put('/notification-settings', allow('settings.write'), handle(async (req, res) => {
    const settings = await notifications.saveSettings(req.body);
    await audit(store, req, 'settings.notifications', 'notifications');
    res.json({ settings, provider: delivery.status });
  }));

  router.get('/emails/preview/:template', allow('settings.read'), handle(async (req, res) => {
    res.json(await notifications.preview(safeId(req.params.template)));
  }));

  router.get('/invoices/sample.pdf', allow('settings.read'), handle(async (req, res) => {
    const pdf = await notifications.samplePdf();
    res.set('Content-Type', 'application/pdf');
    res.set('Content-Disposition', 'inline; filename="invoice-sample.pdf"');
    res.send(pdf);
  }));
}
