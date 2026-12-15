// The email queue. Every email is first saved as a record in `emails/{id}` and then sent.
//
// - The id is derived from what the email is about (for example "order-IP123-confirmation"),
//   and the record is created with create(), which refuses a second record with the same id.
//   A retried checkout or a status saved twice therefore never sends the same email twice.
// - Records carry references (order id, status, invoice number), not the email itself, so
//   the email is rendered from current data at send time and no attachments are stored.
// - A failed send is kept as "failed" with the error, and retried with growing gaps
//   (1, 5, 30 and 120 minutes) up to 5 attempts; staff can retry any time from the dashboard.
// - Sending never throws to the caller: an order is saved whether or not its email goes out.
import { Conflict } from '../store.js';

export const MAX_ATTEMPTS = 5;
const BACKOFF_MINUTES = [1, 5, 30, 120];
const CLAIM_MS = 2 * 60 * 1000;

export function createMailer({ store, delivery, render, clock = () => new Date(), log = console }) {
  const iso = () => clock().toISOString();

  /** Saves an email to send. Returns { id, created }: created is false when it was already queued. */
  async function enqueue({ id, type, template, to, refs = {}, orderId = null }) {
    const recipients = (Array.isArray(to) ? to : [to]).filter(Boolean).map((address) => String(address).trim().toLowerCase());
    const record = { type, template, to: recipients, refs, orderId, status: 'pending', attempts: 0, lastError: '', createdAt: iso(), updatedAt: iso(), sentAt: null, nextAttemptAt: null, claimedAt: null, subject: '', provider: null, providerId: null, attachments: [] };
    try {
      await store.create('emails', id, record);
      return { id, created: true };
    } catch (error) {
      if (error instanceof Conflict) return { id, created: false };
      throw error;
    }
  }

  /** Takes the record for sending, unless it was sent already or another process has it. */
  async function claim(id, { force = false } = {}) {
    return store.transaction(async (tx) => {
      const record = await tx.get('emails', id);
      if (!record || record.status === 'sent') return null;
      if (record.status === 'sending' && !force && clock() - new Date(record.claimedAt) < CLAIM_MS) return null;
      tx.update('emails', id, { status: 'sending', claimedAt: iso(), updatedAt: iso() });
      return record;
    });
  }

  /** Sends one queued email now. Never throws; returns the saved outcome. */
  async function deliver(id, options = {}) {
    let record;
    try {
      record = await claim(id, options);
    } catch (error) {
      log.error(`[Email] Could not claim ${id}: ${error.message}`);
      return { id, status: 'failed', error: error.message };
    }
    if (!record) return { id, status: (await store.get('emails', id).catch(() => null))?.status ?? 'missing' };

    const attempts = (record.attempts ?? 0) + 1;
    try {
      if (!record.to.length) throw new Error('No recipient address.');
      const message = await render(record);
      const to = delivery.redirectTo ? [delivery.redirectTo] : record.to;
      const subject = delivery.redirectTo ? `[Test: for ${record.to.join(', ')}] ${message.subject}` : message.subject;
      const result = await delivery.transport.send({ id, from: message.from ?? delivery.from, to, replyTo: message.replyTo, subject, html: message.html, text: message.text, attachments: message.attachments ?? [] });
      const patch = { status: 'sent', attempts, sentAt: iso(), updatedAt: iso(), lastError: '', nextAttemptAt: null, claimedAt: null, subject: message.subject, provider: delivery.transport.name, providerId: result.providerId ?? null, attachments: (message.attachments ?? []).map((file) => file.filename), redirectedTo: delivery.redirectTo || null };
      await store.update('emails', id, patch);
      return { id, status: 'sent' };
    } catch (error) {
      const wait = BACKOFF_MINUTES[attempts - 1];
      const nextAttemptAt = attempts < MAX_ATTEMPTS && wait ? new Date(clock().getTime() + wait * 60000).toISOString() : null;
      const lastError = String(error.message ?? error).slice(0, 500);
      await store.update('emails', id, { status: 'failed', attempts, lastError, nextAttemptAt, claimedAt: null, updatedAt: iso(), provider: delivery.transport.name }).catch((saveError) => log.error(`[Email] Could not record the failure of ${id}: ${saveError.message}`));
      log.warn(`[Email] ${id} failed (attempt ${attempts}): ${lastError}`);
      return { id, status: 'failed', error: lastError };
    }
  }

  /** Queues and sends in one step. A second call with the same id sends nothing. */
  async function send(spec) {
    try {
      const { id, created } = await enqueue(spec);
      if (!created) return { id, status: 'duplicate' };
      return await deliver(id);
    } catch (error) {
      log.error(`[Email] Could not queue ${spec.id}: ${error.message}`);
      return { id: spec.id, status: 'failed', error: error.message };
    }
  }

  /** Retries failed emails whose wait is over, and pending ones left behind by an interrupted run. */
  async function processDue({ limit = 10 } = {}) {
    const now = clock();
    const [failed, pending] = await Promise.all([store.find('emails', 'status', 'failed'), store.find('emails', 'status', 'pending')]);
    const due = [
      ...failed.filter((record) => (record.attempts ?? 0) < MAX_ATTEMPTS && record.nextAttemptAt && new Date(record.nextAttemptAt) <= now),
      ...pending.filter((record) => now - new Date(record.createdAt) > 30000),
    ].slice(0, limit);
    const results = [];
    for (const record of due) results.push(await deliver(record.id));
    return results;
  }

  /**
   * Privacy: deletes email records (recipient, subject, status) older than `days`. Invoices are
   * separate records and are never touched. Returns how many were deleted.
   */
  async function purge({ days = 365 } = {}) {
    if (!Number.isInteger(days) || days < 30) throw new Error('Keep email records for at least 30 days.');
    const cutoff = new Date(clock().getTime() - days * 86400000).toISOString();
    const old = (await store.all('emails')).filter((record) => String(record.createdAt ?? '') < cutoff && record.status !== 'sending');
    for (const record of old) await store.remove('emails', record.id);
    return old.length;
  }

  return { enqueue, deliver, send, processDue, purge, retry: (id) => deliver(id, { force: true }) };
}
