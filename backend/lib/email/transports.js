// How emails leave the server. Chosen by EMAIL_PROVIDER (credentials only from environment
// variables or the host's secret store, never from the database or the browser):
//   outbox  (development default) writes each email to backend/.data/outbox/: nothing is sent
//   resend  Resend's HTTP API         RESEND_API_KEY
//   brevo   Brevo's HTTP API          BREVO_API_KEY
//   none    (production default)      refuses to send, so emails are kept as "failed" until
//                                     a provider is configured and they are retried
// EMAIL_FROM is the sender address (on a domain verified with the provider).
// EMAIL_REDIRECT_TO sends every email to one test inbox instead of the real recipient.
import fs from 'node:fs';
import path from 'node:path';

export class EmailNotConfigured extends Error {}

const isEmail = (value) => typeof value === 'string' && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);

function outbox(dir) {
  return {
    name: 'outbox',
    live: false,
    async send(message) {
      const folder = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${message.id}`);
      fs.mkdirSync(folder, { recursive: true });
      fs.writeFileSync(path.join(folder, 'message.html'), message.html);
      fs.writeFileSync(path.join(folder, 'message.txt'), message.text);
      fs.writeFileSync(path.join(folder, 'meta.json'), JSON.stringify({ id: message.id, from: message.from, to: message.to, replyTo: message.replyTo, subject: message.subject, attachments: message.attachments.map((file) => file.filename) }, null, 2));
      message.attachments.forEach((file) => fs.writeFileSync(path.join(folder, file.filename), file.content));
      return { providerId: `outbox:${path.basename(folder)}` };
    },
  };
}

async function post(url, headers, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: controller.signal });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(`${response.status}: ${data.message ?? data.error?.message ?? data.code ?? 'provider refused the email'}`.slice(0, 300));
    return data;
  } finally {
    clearTimeout(timer);
  }
}

function resend(apiKey) {
  return {
    name: 'resend',
    live: true,
    async send(message) {
      const data = await post('https://api.resend.com/emails', { Authorization: `Bearer ${apiKey}`, 'Idempotency-Key': message.id }, {
        from: message.from,
        to: message.to,
        reply_to: message.replyTo || undefined,
        subject: message.subject,
        html: message.html,
        text: message.text,
        attachments: message.attachments.map((file) => ({ filename: file.filename, content: file.content.toString('base64') })),
      });
      return { providerId: data.id ?? null };
    },
  };
}

function brevo(apiKey) {
  const parse = (address) => {
    const match = /^(.*)<([^>]+)>$/.exec(address);
    return match ? { name: match[1].trim().replace(/^"|"$/g, ''), email: match[2].trim() } : { email: address };
  };
  return {
    name: 'brevo',
    live: true,
    async send(message) {
      const data = await post('https://api.brevo.com/v3/smtp/email', { 'api-key': apiKey, accept: 'application/json' }, {
        sender: parse(message.from),
        to: message.to.map((email) => ({ email })),
        replyTo: message.replyTo ? { email: message.replyTo } : undefined,
        subject: message.subject,
        htmlContent: message.html,
        textContent: message.text,
        attachment: message.attachments.length ? message.attachments.map((file) => ({ name: file.filename, content: file.content.toString('base64') })) : undefined,
        headers: { 'X-Idempotency-Key': message.id },
      });
      return { providerId: data.messageId ?? null };
    },
  };
}

function none() {
  return {
    name: 'none',
    live: false,
    async send() {
      throw new EmailNotConfigured('No email provider is configured on the server (EMAIL_PROVIDER).');
    },
  };
}

/** The transport for this environment, plus what the admin settings page may show about it. */
export function createTransport({ env = process.env, dataDir, isProduction }) {
  const name = (env.EMAIL_PROVIDER || (isProduction ? 'none' : 'outbox')).toLowerCase();
  const from = env.EMAIL_FROM || '';
  const redirectTo = isEmail(env.EMAIL_REDIRECT_TO) ? env.EMAIL_REDIRECT_TO : '';
  let transport;
  let problem = '';
  if (name === 'outbox') {
    if (isProduction) problem = 'The outbox is for development only.';
    transport = isProduction ? none() : outbox(path.join(dataDir, 'outbox'));
  } else if (name === 'resend') {
    transport = env.RESEND_API_KEY ? resend(env.RESEND_API_KEY) : none();
    if (!env.RESEND_API_KEY) problem = 'RESEND_API_KEY is not set.';
  } else if (name === 'brevo') {
    transport = env.BREVO_API_KEY ? brevo(env.BREVO_API_KEY) : none();
    if (!env.BREVO_API_KEY) problem = 'BREVO_API_KEY is not set.';
  } else {
    transport = none();
    if (name !== 'none') problem = `Unknown EMAIL_PROVIDER "${name}".`;
  }
  if (transport.live && !from) {
    problem = 'EMAIL_FROM is not set.';
    transport = none();
  }
  return {
    transport,
    from: from || 'Ideal Pack <no-reply@localhost>',
    redirectTo,
    // Safe to show in the dashboard: no keys, only which provider and whether it can send.
    status: { provider: name, sending: transport.name, live: transport.live, configured: !problem && transport.name !== 'none', problem, from: from || null, redirectTo: redirectTo || null },
  };
}
