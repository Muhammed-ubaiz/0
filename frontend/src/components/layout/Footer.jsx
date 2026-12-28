import { Link, useLocation } from 'react-router-dom';
import { Banknote, Building2, Clock, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { contact, siteInfo, social, whatsappLink } from '../../data/site';
import NewsletterForm from '../ui/NewsletterForm';
import SocialIcon from '../ui/SocialIcon';

const SHOP = [
  { label: 'All products', to: '/shop' },
  { label: 'Offers', to: '/offers' },
  { label: 'New arrivals', to: '/new-arrivals' },
  { label: 'Food packaging', to: '/food-packaging' },
  { label: 'Wholesale', to: '/wholesale' },
  { label: 'All categories', to: '/categories' },
];

const SUPPORT = [
  { label: 'Track order', to: '/account?tab=orders' },
  { label: 'Contact us', to: '/contact' },
  { label: 'FAQ', to: '/faq' },
  { label: 'Shipping and returns', to: '/refund-policy' },
  { label: 'My account', to: '/account' },
  { label: 'Wishlist', to: '/wishlist' },
];

const COMPANY = [
  { label: 'About Ideal Pack', to: '/about' },
  { label: 'Wholesale enquiries', to: '/wholesale#bulk-enquiry' },
  { label: 'Compare products', to: '/compare' },
];

const LEGAL = [
  { label: 'Privacy Policy', to: '/privacy-policy' },
  { label: 'Terms and Conditions', to: '/terms' },
  { label: 'Return & Refund Policy', to: '/refund-policy' },
];

// Only the payment methods the store accepts (Settings → Store → Payments).
const PAYMENTS = [
  { key: 'cashOnDelivery', label: 'Cash on delivery', icon: Banknote },
  { key: 'bankTransfer', label: 'Bank transfer', icon: Building2 },
];

function Column({ title, links }) {
  return (
    <div>
      <h2 className="text-[13px] font-bold text-white">{title}</h2>
      <ul className="mt-3.5 space-y-2.5 text-[13.5px]">
        {links.map((item) => (
          <li key={item.to}>
            <Link to={item.to} className="text-white/70 transition-colors hover:text-white">{item.label}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Footer() {
  const { pathname } = useLocation();
  const contactRow = 'flex min-w-0 items-start gap-2.5 text-white/70 transition-colors [overflow-wrap:anywhere] hover:text-white';
  const payments = PAYMENTS.filter((item) => siteInfo.payments?.[item.key] !== false);

  return (
    <footer className="on-dark bg-navy text-white">
      {/* The homepage has its own newsletter band, so the footer one is left out there. */}
      {pathname !== '/' && (
        <div className="border-b border-white/10">
          <div className="shell flex flex-col gap-5 py-9 lg:flex-row lg:items-center lg:justify-between lg:py-10">
            <div className="max-w-xl">
              <h2 className="font-serif text-[22px] font-semibold leading-tight text-white sm:text-[26px]">Stay in the Loop</h2>
              <p className="mt-1.5 text-[14px] text-white/70">One short email when we add new packaging, offers or price updates.</p>
            </div>
            <NewsletterForm className="max-w-[480px]" />
          </div>
        </div>
      )}

      <div className="shell grid grid-cols-2 gap-x-6 gap-y-9 py-11 md:grid-cols-[1fr_1fr_1fr_1.5fr] lg:grid-cols-[1.5fr_1fr_1fr_1fr_1.4fr] lg:gap-x-8 lg:py-12">
        <div className="col-span-2 md:col-span-4 lg:col-span-1">
          <span className="inline-block rounded-lg bg-white px-3 py-2">
            <img src={siteInfo.logoUrl || '/logo-original.png'} width="303" height="72" alt={siteInfo.companyName} className="h-8 w-auto" loading="lazy" />
          </span>
          <p className="mt-4 max-w-xs text-[13.5px] leading-relaxed text-white/70">{siteInfo.footerText}</p>
          <ul className="mt-4 flex gap-2" aria-label="Social media">
            {social.map((item) => (
              <li key={item.label}>
                <a
                  href={item.href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Ideal Pack on ${item.label}`}
                  className="grid size-9 place-items-center rounded-full border border-white/20 text-white/85 transition-colors hover:border-white hover:bg-white hover:text-navy"
                >
                  <SocialIcon name={item.label} />
                </a>
              </li>
            ))}
          </ul>
        </div>

        <Column title="Shop" links={SHOP} />
        <Column title="Customer Service" links={SUPPORT} />
        <Column title="Company" links={COMPANY} />

        <div className="col-span-2 min-w-0 md:col-span-1">
          <h2 className="text-[13px] font-bold text-white">Contact</h2>
          <ul className="mt-3.5 space-y-2.5 text-[13.5px]">
            <li>
              <a href={contact.phoneHref} className={contactRow}><Phone size={15} className="mt-0.5 shrink-0" aria-hidden="true" />{contact.phone}</a>
            </li>
            <li>
              <a href={whatsappLink('Hello Ideal Pack, I have a question about packaging.')} target="_blank" rel="noreferrer" className={contactRow}>
                <MessageCircle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />WhatsApp {contact.whatsapp}
              </a>
            </li>
            <li>
              <a href={`mailto:${contact.email}`} className={contactRow}><Mail size={15} className="mt-0.5 shrink-0" aria-hidden="true" />{contact.email}</a>
            </li>
            <li>
              <a href={contact.mapUrl} target="_blank" rel="noreferrer" className={contactRow}><MapPin size={15} className="mt-0.5 shrink-0" aria-hidden="true" />{contact.address}</a>
            </li>
            {contact.hours && (
              <li>
                <p className={contactRow}><Clock size={15} className="mt-0.5 shrink-0" aria-hidden="true" />{contact.hours}</p>
              </li>
            )}
          </ul>
        </div>
      </div>

      <div className="border-t border-white/10">
        <div className="shell flex flex-col gap-4 py-5 text-[12.5px] text-white/65 lg:flex-row lg:items-center lg:justify-between">
          <p>© {new Date().getFullYear()} {siteInfo.companyName}. All rights reserved.</p>
          <nav aria-label="Legal">
            <ul className="flex flex-wrap gap-x-6 gap-y-2">
              {LEGAL.map((item) => (
                <li key={item.to}>
                  <Link to={item.to} className="text-white/75 hover:text-white">{item.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
          {payments.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1">We accept</span>
              {payments.map(({ label, icon: Icon }) => (
                <span key={label} className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/15 bg-white/5 px-3 text-[12px] font-semibold text-white/90">
                  <Icon size={14} className="shrink-0" aria-hidden="true" /> {label}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </footer>
  );
}
