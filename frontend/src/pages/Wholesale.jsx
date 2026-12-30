import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { BadgeCheck, Boxes, Building2, ClipboardList, Lock, Mail, PhoneCall, ShoppingCart, Truck } from 'lucide-react';
import CatalogView from '../components/catalog/CatalogView';
import HeroSlider from '../components/home/HeroSlider';
import Seo from '../components/ui/Seo';
import WhatsAppIcon from '../components/ui/WhatsAppIcon';
import BulkEnquiryForm from '../components/wholesale/BulkEnquiryForm';
import { useAuth } from '../context/auth';
import { QuoteContext } from '../context/quote';
import { wholesaleSlides } from '../data/hero';
import { contact, whatsappLink } from '../data/site';
import { vatNote } from '../lib/pricing';
import { getProduct, shortTitle, wholesaleCategories, wholesaleProducts } from '../lib/catalog';
import { breadcrumbLd, itemListLd } from '../lib/seo';
import { toast } from '../lib/alert';

const STEPS = [
  { icon: Building2, title: 'Open a business account', text: 'Register and add your shop name and address. Wholesale packs unlock straight away.' },
  { icon: ShoppingCart, title: 'Order packs or request a quote', text: 'Add packs to your cart at the listed price, or send a quote list for larger volumes.' },
  { icon: Truck, title: 'Delivery and payment', text: 'We deliver across the UAE. Pay cash on delivery or by bank transfer.' },
];

// Banner: the wholesale photo slide, then three bulk packs from different categories (photos only, no prices):
// kraft, eco-friendly and black-base packs first while those categories have stock, then the largest others.
const PICK_FIRST = ['kraft-products', 'eco-friendly-products', 'black-base-containers'];
const rank = (category) => (PICK_FIRST.includes(category.handle) ? PICK_FIRST.indexOf(category.handle) : PICK_FIRST.length);
const bulkPicks = [...wholesaleCategories]
  .sort((a, b) => rank(a) - rank(b))
  .map((category) => wholesaleProducts.find((product) => product.category === category.handle && product.image && product.in_stock !== false))
  .filter(Boolean)
  .slice(0, 3);
const bannerSlides = wholesaleSlides
  .map((slide) => (slide.type === 'picks' ? { ...slide, picks: bulkPicks, label: shortTitle, fit: true } : slide))
  .filter((slide) => slide.type !== 'picks' || slide.picks.length === 3);
const bannerFacts = [
  { icon: Truck, text: 'Delivery to all 7 emirates' },
  { icon: Boxes, text: `${wholesaleProducts.filter((product) => product.in_stock !== false).length} bulk packs in stock` },
  { icon: Building2, text: 'Business accounts and quotes' },
];

// Card prices are per pack; said once here instead of on every card.
const PRICE_NOTE = `Prices are per pack${vatNote() ? ` and ${vatNote().replace('includes', 'include').replace('excludes', 'exclude')}` : ''}.`;

function AccountStatus() {
  const { user, account, canBuyWholesale } = useAuth();
  if (canBuyWholesale) {
    return (
      <p className="flex items-center gap-2.5 rounded-[16px] bg-white px-4 py-3.5 shadow-card ring-1 ring-success/30 text-[14px] font-semibold text-success">
        <BadgeCheck size={19} className="shrink-0" aria-hidden="true" /> <span>Your business account is active. You can order wholesale packs. <span className="font-normal text-ink/70">{PRICE_NOTE}</span></span>
      </p>
    );
  }
  const wholesale = account.type === 'wholesale';
  const text = !user
    ? 'Sign in with your wholesale account, or apply with your shop details. Anyone can request a quote.'
    : wholesale
      ? account.wholesaleStatus === 'pending' ? 'Your application is being reviewed. You can order as soon as it’s approved.' : 'Send your shop details from your wholesale dashboard to order.'
      : 'You’re signed in with a customer account. Wholesale buying needs a separate wholesale account.';
  const button = 'inline-flex h-10 items-center justify-center whitespace-nowrap rounded-[10px] px-3 text-[13px] font-bold sm:px-4 sm:text-[13.5px]';
  return (
    <div className="flex flex-col gap-3 rounded-[16px] bg-white p-4 shadow-card ring-1 ring-line/60 sm:flex-row sm:p-5 sm:items-center sm:justify-between">
      <p className="flex items-center gap-3 text-[14px] leading-snug text-navy">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sky text-brand"><Lock size={17} aria-hidden="true" /></span>
        <span><strong>Wholesale prices are for business accounts.</strong> {text} {PRICE_NOTE}</span>
      </p>
      <div className="flex shrink-0 gap-2 max-sm:[&>*]:flex-1">
        {wholesale ? (
          <Link to="/wholesale/dashboard" className={`${button} bg-navy text-white hover:bg-blue`}>My wholesale dashboard</Link>
        ) : (
          <>
            {!user && <Link to="/wholesale/login" state={{ from: '/wholesale' }} className={`${button} bg-navy text-white hover:bg-blue`}>Wholesale sign in</Link>}
            <Link to="/wholesale/signup" className={`${button} ${user ? 'bg-navy text-white hover:bg-blue' : 'border border-line text-navy hover:bg-mist'}`}>Apply for wholesale</Link>
          </>
        )}
      </div>
    </div>
  );
}

export default function Wholesale() {
  const [params] = useSearchParams();
  const catalogue = useRef(null);
  const enquiry = useRef(null);

  // The quote list starts with a product named in the link (?quote=handle), e.g. from a product page.
  const [items, setItems] = useState(() => {
    const handle = params.get('quote');
    return handle && getProduct(handle) ? [{ handle, quantity: 1 }] : [];
  });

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


  const listLd = useMemo(() => itemListLd(wholesaleProducts.slice(0, 24)), []);

  return (
    <QuoteContext.Provider value={addToQuote}>
      <Seo
        title="Wholesale packaging for businesses"
        path="/wholesale"
        description={`${wholesaleProducts.length} bulk packaging packs for restaurants, hotels, supermarkets and businesses in the UAE. Business accounts, quotes and delivery to all 7 emirates.`}
        jsonLd={[breadcrumbLd([{ label: 'Home', to: '/' }, { label: 'Wholesale', to: '/wholesale' }]), listLd]}
      />
      {/* The homepage banner design with wholesale slides only; the title is its h1 for screen readers and search engines. */}
      <HeroSlider slides={bannerSlides} heading="Wholesale packaging for businesses" trust={bannerFacts} />
      <section ref={catalogue} id="wholesale-catalogue" className="scroll-mt-32" aria-label="Wholesale products">
        <div className="shell-wide py-6 lg:py-8">
          <div className="mb-4">
            <AccountStatus />
          </div>
          <CatalogView base={wholesaleProducts} cardVariant="wholesale" searchPlaceholder="Search bulk packs" />
        </div>
      </section>

      <section className="py-3 sm:py-4" aria-labelledby="wholesale-how">
        <div className="shell">
          <div className="rounded-[20px] bg-white p-4 shadow-card ring-1 ring-line/60 sm:p-5 lg:p-6">
          <h2 id="wholesale-how" className="text-[16px] font-extrabold tracking-[-0.02em] text-navy min-[360px]:text-[18px] sm:text-[21px]">How wholesale ordering works</h2>
          <ol className="mt-4 grid gap-3 md:grid-cols-3 md:gap-4">
            {STEPS.map(({ icon: Icon, title, text }, index) => (
              <li key={title} className="relative rounded-[16px] bg-mist p-5">
                <span className="absolute right-4 top-4 text-[28px] font-extrabold text-navy/10">{index + 1}</span>
                <span className="grid size-11 place-items-center rounded-full bg-navy text-white">
                  <Icon size={20} aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-[16px] font-bold">{title}</h3>
                <p className="mt-1.5 text-[14px] leading-relaxed text-ink/70">{text}</p>
              </li>
            ))}
          </ol>
          </div>
        </div>
      </section>

      <section ref={enquiry} id="bulk-enquiry" className="scroll-mt-32 bg-white pb-10 pt-6 lg:pb-14 lg:pt-10" aria-labelledby="bulk-enquiry-title">
        <div className="shell grid gap-8 lg:grid-cols-[1fr_340px] lg:gap-10">
          <div>
            <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-blue">Request a quote</p>
            <h2 id="bulk-enquiry-title" className="mt-1 text-[18px] font-extrabold tracking-[-0.02em] text-navy sm:text-[24px]">Bulk order enquiry</h2>
            <p className="mb-5 mt-2 max-w-2xl text-[14.5px] leading-relaxed text-ink/70">Send your quote list or describe what you need. Our team replies with pricing and availability for your business.</p>
            <BulkEnquiryForm items={items} setItems={setItems} />
          </div>
          <aside className="on-dark h-fit rounded-[20px] bg-brand p-6 text-white lg:sticky lg:top-36" aria-labelledby="business-support">
            <ClipboardList size={26} className="text-white/80" aria-hidden="true" />
            <h2 id="business-support" className="mt-3 text-[20px] font-extrabold text-white">Business customer support</h2>
            <p className="mt-2 text-[14px] leading-relaxed text-white/80">Talk to our sales team in Sharjah about volumes, repeat orders and delivery.</p>
            <ul className="mt-5 space-y-2">
              <li>
                <a href={contact.phoneHref} className="flex items-center gap-3 rounded-[12px] bg-white/10 px-4 py-3 text-[14px] font-semibold text-white hover:bg-white/15">
                  <PhoneCall size={18} aria-hidden="true" /> {contact.phone}
                </a>
              </li>
              <li>
                <a href={whatsappLink('Hello Ideal Pack, I would like wholesale pricing.')} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-[12px] bg-white/10 px-4 py-3 text-[14px] font-semibold text-white hover:bg-white/15">
                  <WhatsAppIcon size={18} /> WhatsApp {contact.whatsapp}
                </a>
              </li>
              <li>
                <a href={`mailto:${contact.email}?subject=Wholesale%20enquiry`} className="flex items-center gap-3 rounded-[12px] bg-white/10 px-4 py-3 text-[14px] font-semibold text-white hover:bg-white/15">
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
