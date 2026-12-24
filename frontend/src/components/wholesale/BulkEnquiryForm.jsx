import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, CheckCircle2, Loader2, Mail, Phone, Send, Trash2, User } from 'lucide-react';
import { useAuth } from '../../context/auth';
import { whatsappLink } from '../../data/site';
import { showAlert } from '../../lib/alert';
import { api } from '../../lib/api';
import { formatAED, getProduct, imageUrl, shortTitle } from '../../lib/catalog';
import { rules, validate } from '../../lib/validation';
import Field from '../ui/Field';
import QuantityStepper from '../ui/QuantityStepper';
import { unitPrice } from '../../lib/wholesale';

const CHECKS = {
  name: rules.name,
  email: rules.email,
  phone: rules.phone,
};

/** The text the team receives: the quote list, then the customer's own notes. */
function composeMessage(items, notes) {
  const lines = items.map(({ handle, quantity }) => {
    const product = getProduct(handle);
    return `- ${product.title} (SKU ${product.sku}): ${quantity} ${quantity === 1 ? 'pack' : 'packs'} at ${formatAED(unitPrice(product, 'wholesale', quantity))} per pack`;
  });
  return [lines.length ? `Quote request:\n${lines.join('\n')}` : '', notes.trim()].filter(Boolean).join('\n\n');
}

/**
 * Bulk order and quotation form. `items` is the quote list ([{ handle, quantity }]),
 * kept by the wholesale page so product cards can add to it.
 */
export default function BulkEnquiryForm({ items, setItems }) {
  const { user } = useAuth();
  const [form, setForm] = useState({ name: user?.displayName ?? '', business: '', email: user?.email ?? '', phone: '', notes: '' });
  const [errors, setErrors] = useState({});
  const [state, setState] = useState('idle');

  const bind = (name) => ({
    name,
    value: form[name],
    error: errors[name],
    onChange: (event) => {
      const { value } = event.target;
      setForm((current) => ({ ...current, [name]: value }));
      if (errors[name]) setErrors((current) => ({ ...current, [name]: undefined }));
    },
  });

  const setQuantity = (handle, quantity) => setItems((current) => current.map((item) => (item.handle === handle ? { ...item, quantity } : item)));
  const remove = (handle) => setItems((current) => current.filter((item) => item.handle !== handle));

  const submit = async (event) => {
    event.preventDefault();
    if (state === 'sending') return;
    const found = validate(form, CHECKS);
    if (!items.length && form.notes.trim().length < 5) found.notes = 'Add products to your quote list, or tell us what you need.';
    setErrors(found);
    const first = ['name', 'email', 'phone', 'notes'].find((name) => found[name]);
    if (first) {
      event.currentTarget.elements.namedItem(first)?.focus();
      return;
    }
    setState('sending');
    try {
      await api('/api/inquiries', {
        method: 'POST',
        body: {
          type: 'wholesale',
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          message: composeMessage(items, form.notes).slice(0, 2000),
          details: { business: form.business.trim() },
        },
      });
      setState('done');
      setItems([]);
      showAlert({ tone: 'success', title: 'Enquiry sent', text: 'We’ll reply with pricing and availability.' });
    } catch {
      setState('error');
      showAlert({ tone: 'error', title: 'Enquiry not sent', text: 'Please try again, or send it to our team on WhatsApp.', action: { label: 'Send on WhatsApp', href: whatsappLink(`Hello Ideal Pack, I have a wholesale enquiry.\n\n${composeMessage(items, form.notes)}`) } });
    }
  };

  if (state === 'done') {
    return (
      <div role="status" className="flex min-h-[360px] flex-col items-center justify-center rounded-md border border-line bg-white p-8 text-center">
        <span className="grid size-16 place-items-center rounded-full bg-sky text-brand">
          <CheckCircle2 size={32} aria-hidden="true" />
        </span>
        <h3 className="mt-5 text-[22px] font-extrabold">Thanks, your enquiry is with our team</h3>
        <p className="mt-2 max-w-sm text-[15px] text-ink/70">We’ll reply with pricing and availability. For anything urgent, call or message us on WhatsApp.</p>
        <button type="button" onClick={() => setState('idle')} className="mt-6 text-[14px] font-semibold text-blue hover:text-navy">
          Send another enquiry
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="rounded-md border border-line bg-white p-5 sm:p-7">
      <div>
        <h3 className="text-[16px] font-bold">Your quote list</h3>
        {items.length ? (
          <ul className="mt-3 divide-y divide-line rounded-md border border-line">
            {items.map(({ handle, quantity }) => {
              const product = getProduct(handle);
              return (
                <li key={handle} className="flex flex-wrap items-center gap-3 p-3">
                  <img src={imageUrl(product.image, 120)} alt="" width="48" height="48" className="size-12 shrink-0 rounded-sm border border-line object-contain p-0.5" />
                  <span className="min-w-0 flex-1 basis-40">
                    <Link to={`/product/${handle}`} className="line-clamp-2 text-[13.5px] font-semibold leading-snug text-navy hover:text-blue">{shortTitle(product)}</Link>
                    <span className="block font-mono text-[12px] text-ink/65">{formatAED(unitPrice(product, 'wholesale', quantity))} per pack</span>
                  </span>
                  <QuantityStepper size="sm" value={quantity} onChange={(next) => setQuantity(handle, next)} />
                  <button type="button" onClick={() => remove(handle)} aria-label={`Remove ${product.title} from quote list`} className="grid size-8 place-items-center rounded-sm text-ink/65 hover:bg-mist hover:text-red">
                    <Trash2 size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 rounded-md border border-dashed border-line bg-mist px-4 py-3 text-[13.5px] text-ink/70">
            Use “Request a quote” on any wholesale product to add it here, or describe what you need below.
          </p>
        )}
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Field label="Your name" required autoComplete="name" icon={User} {...bind('name')} />
        <Field label="Business name" autoComplete="organization" icon={Building2} {...bind('business')} />
        <Field label="Email" type="email" required autoComplete="email" icon={Mail} {...bind('email')} />
        <Field label="Phone" type="tel" required autoComplete="tel" inputMode="tel" placeholder="050 123 4567" icon={Phone} {...bind('phone')} />
        <Field
          as="textarea"
          label="Products, quantities and delivery details"
          className="sm:col-span-2"
          placeholder="For example: 500 ml containers, 20 cartons a month, delivery to Dubai."
          maxLength={1200}
          {...bind('notes')}
        />
      </div>

      <button type="submit" disabled={state === 'sending'} className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-md bg-brand text-[15px] font-bold text-white transition-colors hover:bg-navy disabled:opacity-60 sm:w-auto sm:px-8">
        {state === 'sending' ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Send size={17} aria-hidden="true" />}
        {state === 'sending' ? 'Sending…' : 'Send enquiry'}
      </button>
    </form>
  );
}
