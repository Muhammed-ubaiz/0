import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Banknote, Building2, Check, Clock, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { contact, siteInfo, social, whatsappLink } from '../../data/site';
import { showAlert } from '../../lib/alert';
import { api } from '../../lib/api';
import { categoriesBySize } from '../../lib/catalog';
import { isEmail } from '../../lib/validation';
import SocialIcon from '../ui/SocialIcon';

const QUICK_LINKS = [
  { label: 'Shop all products', to: '/shop' },
  { label: 'Wholesale', to: '/wholesale' },
  { label: 'Retail', to: '/retail' },
  { label: 'New arrivals', to: '/new-arrivals' },
  { label: 'Special offers', to: '/offers' },
  { label: 'About Ideal Pack', to: '/about' },
];

const SUPPORT = [
  { label: 'Contact us', to: '/contact' },
  { label: 'FAQ', to: '/faq' },
  { label: 'Shipping and returns', to: '/refund-policy' },
  { label: 'My account', to: '/account' },
  { label: 'Wishlist', to: '/wishlist' },
  { label: 'Compare products', to: '/compare' },
];

const LEGAL = [
  { label: 'Privacy Policy', to: '/privacy-policy' },
  { label: 'Terms and Conditions', to: '/terms' },
  { label: 'Return & Refund Policy', to: '/refund-policy' },
];

// Only the payment methods the store accepts today.
const PAYMENTS = [
  { label: 'Cash on delivery', icon: Banknote },
  { label: 'Bank transfer', icon: Building2 },
];

function Column({ title, children }) {
  return (
    <div>
      <h2 className="text-[12px] font-bold uppercase tracking-[0.12em] text-white/60">{title}</h2>
      <ul className="mt-4 space-y-2.5 text-[14px]">{children}</ul>
    </div>
  );
}

function NewsletterSignup() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState('idle');
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    if (!isEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    setError('');
    setState('sending');
    try {
      await api('/api/inquiries', { method: 'POST', body: { type: 'newsletter', email: email.trim() } });
      setState('done');
      showAlert({ tone: 'success', title: 'Thanks, you’re on the list' });
    } catch {
      setState('error');
      showAlert({ tone: 'error', title: 'Sign-up failed', text: `We couldn’t sign you up online. Email ${contact.email} and we’ll add you.` });
    }
  };

  if (state === 'done') {
    return (
      <p role="status" className="flex items-center gap-2 text-[15px] font-semibold text-white">
        <Check size={18} aria-hidden="true" /> Thanks, you’re on the list.
      </p>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="w-full max-w-md">
      <div className="flex gap-2">
        <label htmlFor="footer-newsletter" className="sr-only">Email address</label>
        <input
          id="footer-newsletter"
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setError('');
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || state === 'error' ? 'footer-newsletter-message' : undefined}
          placeholder="you@business.ae"
          className="h-12 min-w-0 flex-1 rounded-md border border-white/20 bg-white/5 px-4 text-[15px] text-white outline-none transition-colors placeholder:text-white/50 focus:border-white"
        />
        <button type="submit" disabled={state === 'sending'} className="h-12 shrink-0 rounded-md bg-white px-5 text-[14px] font-bold text-navy transition-colors hover:bg-mist disabled:opacity-60">
          {state === 'sending' ? 'Joining…' : 'Subscribe'}
        </button>
      </div>
      {(error || state === 'error') && (
        <p id="footer-newsletter-message" role="alert" className="mt-2 text-[13.5px] text-white/85">
          {error || (
            <>
              We couldn’t sign you up online. Email{' '}
              <a href={`mailto:${contact.email}?subject=Newsletter`} className="font-semibold underline">{contact.email}</a> and we’ll add you.
            </>
          )}
        </p>
      )}
      <p className="mt-2 text-[12.5px] text-white/60">No spam. <Link to="/unsubscribe" className="underline hover:text-white">Unsubscribe</Link> at any time.</p>
    </form>
  );
}

export default function Footer() {
  const contactRow = 'group flex items-start gap-2.5 text-white/80 transition-colors hover:text-white';

  return (
    <footer className="on-dark bg-navy text-white">
      <div className="border-b border-white/10">
        <div className="shell flex flex-col gap-6 py-10 lg:flex-row lg:items-center lg:justify-between lg:py-12">
          <div className="max-w-xl">
            <h2 className="text-[24px] font-extrabold leading-tight tracking-[-0.02em] text-white sm:text-[28px]">New ranges and price updates, first.</h2>
            <p className="mt-2 text-[15px] text-white/75">One short email when we add new packaging or change prices. Unsubscribe any time.</p>
          </div>
          <NewsletterSignup />
        </div>
      </div>

      <div className="shell grid grid-cols-2 gap-x-6 gap-y-10 py-12 md:grid-cols-3 lg:grid-cols-[1.35fr_1fr_1fr_1fr_1.3fr] lg:py-14">
        <div className="col-span-2 md:col-span-3 lg:col-span-1">
          <span className="inline-block rounded-md bg-white px-3 py-2">
            <img src={siteInfo.logoUrl || '/logo-original.png'} width="303" height="72" alt={siteInfo.companyName} className="h-9 w-auto" loading="lazy" />
          </span>
          <p className="mt-5 max-w-xs text-[14.5px] leading-relaxed text-white/75">
            {siteInfo.footerText}
          </p>
          <ul className="mt-5 flex gap-2" aria-label="Social media">
            {social.map((item) => (
              <li key={item.label}>
                <a
                  href={item.href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Ideal Pack on ${item.label}`}
                  className="grid size-10 place-items-center rounded-md border border-white/15 text-white/85 transition-colors hover:border-white hover:bg-white hover:text-navy"
                >
                  <SocialIcon name={item.label} />
                </a>
              </li>
            ))}
          </ul>
        </div>

        <Column title="Quick links">
          {QUICK_LINKS.map((item) => (
            <li key={item.to}>
              <Link to={item.to} className="text-white/80 hover:text-white link-underline">{item.label}</Link>
            </li>
          ))}
        </Column>

        <Column title="Categories">
          {categoriesBySize.slice(0, 6).map((category) => (
            <li key={category.handle}>
              <Link to={`/category/${category.handle}`} className="text-white/80 hover:text-white link-underline">{category.name}</Link>
            </li>
          ))}
          <li>
            <Link to="/categories" className="font-semibold text-white hover:underline">All categories</Link>
          </li>
        </Column>

        <Column title="Customer service">
          {SUPPORT.map((item) => (
            <li key={item.to}>
              <Link to={item.to} className="text-white/80 hover:text-white link-underline">{item.label}</Link>
            </li>
          ))}
        </Column>

        <div className="col-span-2 md:col-span-3 lg:col-span-1">
        <Column title="Contact">
          <li>
            <a href={contact.phoneHref} className={contactRow}><Phone size={16} className="mt-0.5 shrink-0" aria-hidden="true" /><span className="link-underline">{contact.phone}</span></a>
          </li>
          <li>
            <a href={whatsappLink('Hello Ideal Pack, I have a question about packaging.')} target="_blank" rel="noreferrer" className={contactRow}>
              <MessageCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /><span className="link-underline">WhatsApp {contact.whatsapp}</span>
            </a>
          </li>
          <li>
            <a href={`mailto:${contact.email}`} className={contactRow}><Mail size={16} className="mt-0.5 shrink-0" aria-hidden="true" /><span className="link-underline">{contact.email}</span></a>
          </li>
          <li>
            <a href={contact.mapUrl} target="_blank" rel="noreferrer" className={contactRow}><MapPin size={16} className="mt-0.5 shrink-0" aria-hidden="true" /><span className="link-underline">{contact.address}</span></a>
          </li>
          {contact.hours && (
            <li>
              <p className={contactRow}><Clock size={16} className="mt-0.5 shrink-0" aria-hidden="true" /><span>{contact.hours}</span></p>
            </li>
          )}
        </Column>
        <Link to="/wholesale#bulk-enquiry" className="mt-5 flex items-center justify-between gap-3 rounded-md border border-white/15 bg-white/5 px-4 py-3 transition-colors hover:border-white/40 hover:bg-white/10">
          <span>
            <span className="block text-[14px] font-bold text-white">Wholesale enquiries</span>
            <span className="block text-[12.5px] text-white/70">Carton pricing for businesses</span>
          </span>
          <Building2 size={20} className="shrink-0 text-white/80" aria-hidden="true" />
        </Link>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="shell flex flex-col gap-4 py-6 text-[13px] text-white/70 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <p>© {new Date().getFullYear()} Ideal Pack. All rights reserved.</p>
            <nav aria-label="Legal">
              <ul className="flex flex-wrap gap-x-5 gap-y-2">
                {LEGAL.map((item) => (
                  <li key={item.to}>
                    <Link to={item.to} className="text-white/80 hover:text-white link-underline">{item.label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <span className="text-white/60 sm:mr-1">We accept</span>
            <ul className="grid grid-cols-2 gap-2 sm:flex">
              {PAYMENTS.map(({ label, icon: Icon }) => (
                <li key={label} className="flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-white/15 bg-white/5 px-2.5 text-[12.5px] font-semibold text-white/90">
                  <Icon size={15} className="shrink-0" aria-hidden="true" /> {label}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
}
