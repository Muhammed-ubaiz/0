import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { ArrowRight, BadgeCheck, Boxes, Building2, ClipboardList, FileText, Headset, Lock, Mail, PhoneCall, ShoppingCart, Truck } from 'lucide-react';
import CatalogView from '../components/catalog/CatalogView';
import WholesaleModal from '../components/layout/WholesaleModal';
import { Breadcrumbs } from '../components/ui/PageIntro';
import Seo from '../components/ui/Seo';
import WhatsAppIcon from '../components/ui/WhatsAppIcon';
import BulkEnquiryForm from '../components/wholesale/BulkEnquiryForm';
import { useAuth } from '../context/auth';
import { QuoteContext } from '../context/quote';
import { heroImage, wholesaleBanner } from '../data/hero';
import { contact, whatsappLink } from '../data/site';
import { packOf } from '../lib/productData';
import { vatNote } from '../lib/pricing';
import { getProduct, imageUrl, wholesaleCategories, wholesaleProducts } from '../lib/catalog';
import { FREE_DELIVERY_FROM } from '../lib/pricing';
import { breadcrumbLd, itemListLd } from '../lib/seo';
import { toast } from '../lib/alert';

// The largest carton, from the admin's units-per-carton or the product name; 0 when none says.
const BULK_PIECES = wholesaleProducts.reduce((most, product) => Math.max(most, packOf(product, { mode: 'wholesale' }).pieces ?? 0), 0);

// Only what the store already offers trade customers.
const BENEFITS = [
  { icon: Boxes, title: `${wholesaleProducts.length} bulk packs`, text: BULK_PIECES > 0 ? `Cartons of up to ${BULK_PIECES.toLocaleString('en-AE')} pieces` : 'Cartons for shops, restaurants and caterers' },
  { icon: Building2, title: 'Business accounts', text: 'Register with your shop details' },
  { icon: Truck, title: 'All 7 emirates', text: `Delivered from Sharjah, free over AED ${FREE_DELIVERY_FROM}` },
  { icon: Headset, title: 'Business support', text: 'Quotes by phone, WhatsApp or email' },
];

const STEPS = [
  { icon: Building2, title: 'Open a business account', text: 'Register and add your shop name and address. Wholesale packs unlock straight away.' },
  { icon: ShoppingCart, title: 'Order packs or request a quote', text: 'Add packs to your cart at the listed price, or send a quote list for larger volumes.' },
  { icon: Truck, title: 'Delivery and payment', text: 'We deliver across the UAE. Pay cash on delivery or by bank transfer.' },
];

// The wholesale page banner: from the dashboard when one is active, otherwise the built-in one.
const BANNER = wholesaleBanner();

function Hero({ onExplore, onQuote }) {
  const urls = BANNER?.image.urls ?? heroImage('wholesale');
  return (
    <section className="on-dark relative overflow-hidden bg-navy" aria-labelledby="wholesale-title">
      <picture className="absolute inset-0">
        <source media="(max-width: 767px)" srcSet={urls.mobile} />
        <source media="(max-width: 1280px)" srcSet={urls.medium} />
        <img src={urls.large} alt="" width="1920" height="800" fetchPriority="high" className="size-full object-cover object-[50%_100%] md:object-[75%_50%]" />
      </picture>
      <div aria-hidden="true" className="absolute inset-0 bg-[linear-gradient(180deg,rgb(0_35_77/0.94)_0%,rgb(0_35_77/0.7)_50%,rgb(0_35_77/0.2)_80%)] md:bg-[linear-gradient(90deg,rgb(0_35_77/0.95)_0%,rgb(0_35_77/0.75)_45%,transparent_75%)]" />
      <div className="shell relative flex min-h-[520px] flex-col pb-10 pt-6 sm:min-h-[480px] md:min-h-[440px] md:justify-center lg:min-h-[460px]">
        <Breadcrumbs light items={[{ label: 'Home', to: '/' }, { label: 'Wholesale' }]} />
        <div className="mt-6 max-w-[580px] md:mt-8">
          <p className="inline-flex items-center gap-2 rounded-sm bg-white/10 px-2.5 py-1 text-[11.5px] font-bold uppercase tracking-[0.14em] text-white/90 ring-1 ring-white/20">
            <Building2 size={13} aria-hidden="true" /> Ideal Pack for business
          </p>
          <h1 id="wholesale-title" className="mt-4 text-[30px] font-extrabold leading-[1.08] tracking-[-0.03em] text-white sm:text-[40px] lg:text-[48px]">
            {BANNER?.title || 'Premium Packaging. Wholesale Prices.'}
          </h1>
          <p className="mt-3 max-w-[480px] text-[15.5px] leading-relaxed text-white/85 sm:text-[17px]">
            {BANNER?.text || 'Discover bulk packaging solutions for restaurants, hotels, supermarkets and businesses.'}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" onClick={onExplore} className="group inline-flex h-12 items-center gap-2 rounded-md bg-white px-6 text-[15px] font-bold text-brand transition-colors hover:bg-sky">
              Explore Wholesale Products <ArrowRight size={17} className="transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </button>
            <button type="button" onClick={onQuote} className="inline-flex h-12 items-center gap-2 rounded-md border border-white/45 px-6 text-[15px] font-bold text-white transition-colors hover:border-white hover:bg-white/10">
              <FileText size={17} aria-hidden="true" /> Request a Quote
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function AccountStatus() {
  const { user, canBuyWholesale } = useAuth();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  if (canBuyWholesale) {
    return (
      <p className="flex items-center gap-2.5 rounded-md border border-success/30 bg-white px-4 py-3 text-[14px] font-semibold text-success">
        <BadgeCheck size={19} aria-hidden="true" /> Your business account is active. You can order wholesale packs.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-3 rounded-md border border-brand/20 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="flex items-start gap-2.5 text-[14px] text-navy">
        <Lock size={18} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
        <span>
          <strong>Wholesale prices are for business accounts.</strong>{' '}
          {user ? 'Add your shop name and address to your account to order.' : 'Sign in or register with your shop details to order. Anyone can request a quote.'}
        </span>
      </p>
      <div className="flex shrink-0 gap-2">
        <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="inline-flex h-10 items-center rounded-md bg-brand px-4 text-[13.5px] font-bold text-white hover:bg-navy">
          {user ? 'Add shop details' : 'Sign in or register'}
        </button>
        {!user && (
          <Link to="/register" state={{ from: '/wholesale' }} className="inline-flex h-10 items-center rounded-md border border-line px-4 text-[13.5px] font-bold text-navy hover:bg-mist">Business sign-up page</Link>
        )}
      </div>
      <AnimatePresence>{open && <WholesaleModal onClose={close} />}</AnimatePresence>
    </div>
  );
}

export default function Wholesale() {
  const [params, setParams] = useSearchParams();
  const catalogue = useRef(null);
  const enquiry = useRef(null);
  const activeCategory = params.get('category');

  // The quote list starts with a product named in the link (?quote=handle), e.g. from a product page.
  const [items, setItems] = useState(() => {
    const handle = params.get('quote');
    return handle && getProduct(handle) ? [{ handle, quantity: 1 }] : [];
  });

  const scrollTo = (ref) => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  // Links such as /wholesale#bulk-enquiry (from product pages, the toast or the top bar) jump to that section.
  const { hash, key } = useLocation();
  useEffect(() => {
    const target = { '#bulk-enquiry': enquiry, '#wholesale-catalogue': catalogue }[hash];
    if (target) requestAnimationFrame(() => target.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [hash, key]);

  const addToQuote = useCallback((product, quantity = 1) => {
    setItems((current) =>
      current.some((item) => item.handle === product.handle)
        ? current.map((item) => (item.handle === product.handle ? { ...item, quantity: item.quantity + quantity } : item))
        : [...current, { handle: product.handle, quantity }],
    );
    // The link keeps the current filters and only jumps to the form.
    toast('Added to your quote list', { action: { label: 'View', to: { search: window.location.search, hash: '#bulk-enquiry' } } });
  }, []);

  const chooseCategory = (handle) => {
    const next = new URLSearchParams(params);
    if (handle) next.set('category', handle);
    else next.delete('category');
    next.delete('page');
    next.delete('quote');
    setParams(next, { replace: true });
    scrollTo(catalogue);
  };

  const listLd = useMemo(() => itemListLd(wholesaleProducts.slice(0, 24)), []);

  return (
    <QuoteContext.Provider value={addToQuote}>
      <Seo
        title="Wholesale packaging for businesses"
        path="/wholesale"
        description={`${wholesaleProducts.length} bulk packaging packs for restaurants, hotels, supermarkets and businesses in the UAE. Business accounts, quotes and delivery to all 7 emirates.`}
        jsonLd={[breadcrumbLd([{ label: 'Home', to: '/' }, { label: 'Wholesale', to: '/wholesale' }]), listLd]}
      />
      <Hero onExplore={() => scrollTo(catalogue)} onQuote={() => scrollTo(enquiry)} />

      <section className="border-b border-line bg-white" aria-label="Wholesale benefits">
        <ul className="shell grid grid-cols-2 gap-x-4 py-2 lg:grid-cols-4 lg:divide-x lg:divide-line lg:py-0">
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-center gap-3 py-3 lg:justify-center lg:px-4 lg:py-5">
              <span className="grid size-11 shrink-0 place-items-center rounded-md bg-sky text-brand">
                <Icon size={21} aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[14px] font-bold text-navy">{title}</span>
                <span className="block text-[12.5px] leading-snug text-ink/65">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <div className="bg-mist">
        <div className="shell-wide py-8 lg:py-10">
          <AccountStatus />

          <section className="mt-8" aria-labelledby="wholesale-categories">
            <h2 id="wholesale-categories" className="text-[20px] font-extrabold sm:text-[24px]">Wholesale categories</h2>
            <ul className="no-scrollbar -mx-1 mt-4 flex gap-3 overflow-x-auto px-1 pb-1">
              <li className="shrink-0">
                <button
                  type="button"
                  onClick={() => chooseCategory(null)}
                  aria-pressed={!activeCategory}
                  className={`flex h-full w-32 flex-col items-center justify-center gap-2 rounded-md border p-3 text-center transition-colors sm:w-36 ${!activeCategory ? 'border-brand bg-brand text-white' : 'border-line bg-white text-navy hover:border-brand/50'}`}
                >
                  <Boxes size={30} strokeWidth={1.6} aria-hidden="true" />
                  <span className="text-[13px] font-bold leading-tight">All bulk packs</span>
                  <span className={`text-[11.5px] ${!activeCategory ? 'text-white/80' : 'text-ink/55'}`}>{wholesaleProducts.length} packs</span>
                </button>
              </li>
              {wholesaleCategories.map((category) => {
                const active = activeCategory === category.handle;
                return (
                  <li key={category.handle} className="shrink-0">
                    <button
                      type="button"
                      onClick={() => chooseCategory(active ? null : category.handle)}
                      aria-pressed={active}
                      className={`flex h-full w-32 flex-col items-center gap-2 rounded-md border p-3 text-center transition-colors sm:w-36 ${active ? 'border-brand bg-sky ring-1 ring-brand' : 'border-line bg-white hover:border-brand/50'}`}
                    >
                      <img src={imageUrl(category.image, 160)} alt="" width="64" height="64" loading="lazy" className="size-16 object-contain photo-clean" />
                      <span className="text-[13px] font-bold leading-tight text-navy">{category.name}</span>
                      <span className="text-[11.5px] text-ink/55">{category.wholesale_count} packs</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>

      <section ref={catalogue} id="wholesale-catalogue" className="scroll-mt-32 bg-white" aria-labelledby="wholesale-catalogue-title">
        <div className="shell-wide py-8 lg:py-10">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-blue">Wholesale catalogue</p>
              <h2 id="wholesale-catalogue-title" className="mt-1 text-[22px] font-extrabold sm:text-[28px]">Bulk packs and cartons</h2>
            </div>
            <p className="max-w-md text-[13.5px] leading-relaxed text-ink/65">
              Prices are per pack{vatNote() ? ` and ${vatNote().replace('includes', 'include').replace('excludes', 'exclude')}` : ''}. For larger or repeat volumes, add products to your quote list for a business price.
            </p>
          </div>
          <CatalogView base={wholesaleProducts} cardVariant="wholesale" searchPlaceholder="Search bulk packs" />
        </div>
      </section>

      <section className="border-t border-line bg-mist py-10 lg:py-14" aria-labelledby="wholesale-how">
        <div className="shell">
          <h2 id="wholesale-how" className="text-[22px] font-extrabold sm:text-[28px]">How wholesale ordering works</h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, text }, index) => (
              <li key={title} className="relative rounded-md border border-line bg-white p-5">
                <span className="absolute right-4 top-4 font-mono text-[28px] font-extrabold text-line">{index + 1}</span>
                <span className="grid size-11 place-items-center rounded-md bg-brand text-white">
                  <Icon size={20} aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-[16px] font-bold">{title}</h3>
                <p className="mt-1.5 text-[14px] leading-relaxed text-ink/70">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section ref={enquiry} id="bulk-enquiry" className="scroll-mt-32 bg-white py-10 lg:py-14" aria-labelledby="bulk-enquiry-title">
        <div className="shell grid gap-8 lg:grid-cols-[1fr_340px] lg:gap-10">
          <div>
            <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-blue">Request a quote</p>
            <h2 id="bulk-enquiry-title" className="mt-1 text-[22px] font-extrabold sm:text-[28px]">Bulk order enquiry</h2>
            <p className="mb-5 mt-2 max-w-2xl text-[14.5px] leading-relaxed text-ink/70">Send your quote list or describe what you need. Our team replies with pricing and availability for your business.</p>
            <BulkEnquiryForm items={items} setItems={setItems} />
          </div>
          <aside className="on-dark h-fit rounded-md bg-brand p-6 text-white lg:sticky lg:top-36" aria-labelledby="business-support">
            <ClipboardList size={26} className="text-white/80" aria-hidden="true" />
            <h2 id="business-support" className="mt-3 text-[20px] font-extrabold text-white">Business customer support</h2>
            <p className="mt-2 text-[14px] leading-relaxed text-white/80">Talk to our sales team in Sharjah about volumes, repeat orders and delivery.</p>
            <ul className="mt-5 space-y-2">
              <li>
                <a href={contact.phoneHref} className="flex items-center gap-3 rounded-md bg-white/10 px-4 py-3 text-[14px] font-semibold text-white hover:bg-white/15">
                  <PhoneCall size={18} aria-hidden="true" /> {contact.phone}
                </a>
              </li>
              <li>
                <a href={whatsappLink('Hello Ideal Pack, I would like wholesale pricing.')} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-md bg-white/10 px-4 py-3 text-[14px] font-semibold text-white hover:bg-white/15">
                  <WhatsAppIcon size={18} /> WhatsApp {contact.whatsapp}
                </a>
              </li>
              <li>
                <a href={`mailto:${contact.email}?subject=Wholesale%20enquiry`} className="flex items-center gap-3 rounded-md bg-white/10 px-4 py-3 text-[14px] font-semibold text-white hover:bg-white/15">
                  <Mail size={18} aria-hidden="true" /> {contact.email}
                </a>
              </li>
            </ul>
          </aside>
        </div>
      </section>
    </QuoteContext.Provider>
  );
}
