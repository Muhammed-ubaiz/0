import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, ArrowUpRight, Banknote, PackageCheck, Truck } from 'lucide-react';
import { heroImage, homeSlides } from '../../data/hero';
import { runtime } from '../../data/runtime';
import { siteInfo } from '../../data/site';
import { discountPercent, imageUrl, retailProducts, shortTitle } from '../../lib/catalog';
import { deals } from '../../lib/collections';

const INTERVAL = 6000;
const SWIPE = 50; // px a finger must travel to change slide
const PHONE = '(max-width: 767px)';
const LAPTOP = '(max-width: 1280px)';
// The banner fills the window below the header, within these limits (px), with a small gap underneath.
const FIT = { min: 440, max: 880, minPhone: 400, maxPhone: 760, gap: 16 };

// Offers on the homepage can be switched off in the admin (Banners & homepage → Homepage content).
const offersOn = runtime()?.homepage?.saleHero?.enabled !== false;
const dealText = { heading: 'Big Deals. Small Prices.', subtitle: 'Save more on your packaging essentials.', ...runtime()?.homepage?.saleHero };
// Real offers only (retail products with a sale price, in stock): no offers, no badge and no deals slide.
const offers = offersOn ? deals(12) : [];
const best = offers.length ? discountPercent(offers[0]) : 0;
const inStock = retailProducts.filter((product) => product.in_stock !== false).length;

// The photo slides (admin banners or the built-in ones), with a deals slide second while anything is on offer.
const photoSlides = homeSlides();
const slides = offers.length >= 3 ? [photoSlides[0], { id: 'deals', type: 'deals', title: dealText.heading }, ...photoSlides.slice(1)] : photoSlides;

/** Banner photo with separate phone and desktop files and crop positions. */
function Photo({ image, eager }) {
  const urls = image.urls ?? heroImage(image.name);
  return (
    <picture className="absolute inset-0">
      <source media={PHONE} srcSet={urls.mobile} width="768" height="1000" />
      <source media={LAPTOP} srcSet={urls.medium} width="1280" height="533" />
      <img
        src={urls.large}
        alt={image.alt}
        width="1920"
        height="800"
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : undefined}
        decoding="async"
        draggable="false"
        className="size-full object-cover [object-position:var(--pos-mobile)] md:[object-position:var(--pos)]"
        style={{ '--pos': image.position, '--pos-mobile': image.mobilePosition }}
      />
    </picture>
  );
}

/** Small facts under the button: only what the store really offers. */
function Trust({ dark }) {
  const items = [
    { icon: Truck, text: 'Delivery to all 7 emirates' },
    siteInfo.payments?.cashOnDelivery !== false && { icon: Banknote, text: 'Cash on delivery' },
    { icon: PackageCheck, text: `${inStock} products in stock` },
  ].filter(Boolean);
  return (
    <ul className={`mt-5 hidden flex-wrap gap-x-5 gap-y-2 text-[12px] font-semibold sm:flex lg:mt-7 ${dark ? 'text-white/80' : 'text-navy/75'}`}>
      {items.map(({ icon: Icon, text }) => (
        <li key={text} className="flex items-center gap-1.5">
          <Icon size={16} strokeWidth={1.8} className={dark ? 'text-white/70' : 'text-blue'} aria-hidden="true" />
          {text}
        </li>
      ))}
    </ul>
  );
}

function Copy({ eyebrow, title, text, cta, dark, width = 'md:max-w-[46%] lg:max-w-[500px] xl:max-w-[600px]' }) {
  const reduce = useReducedMotion();
  const rise = (delay) => ({
    initial: reduce ? false : { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.5, delay, ease: [0.2, 0.7, 0.2, 1] },
  });
  return (
    <div className={`relative max-w-[520px] ${width}`}>
      {eyebrow && (
        <motion.p {...rise(0)} className={`text-[11px] font-bold uppercase tracking-[0.16em] sm:text-[12px] ${dark ? 'text-white/75' : 'text-blue'}`}>
          {eyebrow}
        </motion.p>
      )}
      <h2 className={`mt-2 font-serif text-[30px] font-semibold leading-[1.08] tracking-[-0.01em] sm:text-[38px] md:text-[36px] lg:text-[clamp(46px,6.2vh,64px)] xl:text-[clamp(50px,6.6vh,68px)] ${dark ? 'text-white' : 'text-navy'}`}>{title}</h2>
      {text && (
        <motion.p {...rise(0.06)} className={`mt-3 max-w-[440px] text-[14px] leading-relaxed sm:text-[15.5px] [@media(max-width:767px)_and_(max-height:720px)]:hidden ${dark ? 'text-white/85' : 'text-ink/75'}`}>
          {text}
        </motion.p>
      )}
      {cta && (
        <motion.div {...rise(0.12)} className="mt-5 lg:mt-6">
          <Link
            to={cta.to}
            {...(/^https?:/.test(cta.to) ? { reloadDocument: true, target: '_blank', rel: 'noreferrer' } : {})}
            className={`group inline-flex h-10 items-center gap-2 rounded-lg px-5 text-[13.5px] font-bold transition-colors duration-200 sm:h-11 sm:text-[14px] ${
              dark ? 'bg-white text-navy hover:bg-sky' : 'bg-navy text-white hover:bg-blue'
            }`}
          >
            {cta.label}
            <ArrowRight size={16} className="transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </motion.div>
      )}
      <Trust dark={dark} />
    </div>
  );
}

function PhotoSlide({ slide, eager }) {
  const dark = slide.theme === 'dark';
  return (
    <div className={`absolute inset-0 ${dark ? 'on-dark bg-navy' : 'bg-sky'}`}>
      <Photo image={slide.image} eager={eager} />
      {/* Keeps the text readable where it overlaps the photo: from the top on phones, from the left on larger screens. */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${
          dark
            ? 'bg-[linear-gradient(180deg,rgb(0_35_77/0.92)_0%,rgb(0_35_77/0.55)_45%,transparent_65%)] md:bg-[linear-gradient(90deg,rgb(0_35_77/0.9)_0%,rgb(0_35_77/0.45)_42%,transparent_62%)]'
            : 'bg-[linear-gradient(180deg,rgb(232_240_250/0.96)_0%,rgb(232_240_250/0.7)_45%,transparent_65%)] md:bg-[linear-gradient(90deg,rgb(232_240_250/0.95)_0%,rgb(232_240_250/0.55)_38%,transparent_58%)]'
        }`}
      />
      <div className="relative flex h-full flex-col px-6 pt-7 sm:px-10 md:justify-center md:px-12 md:py-8 lg:px-16">
        <Copy eyebrow={slide.eyebrow} title={slide.title} text={slide.text} cta={slide.primary} dark={dark} />
      </div>
    </div>
  );
}

/** Today's offers: up to three products on offer, each with its real discount. */
function DealsSlide() {
  const picks = offers.slice(0, 3);
  return (
    <div className="absolute inset-0 bg-[#fbf3e6]">
      <div aria-hidden="true" className="absolute -right-24 -top-28 size-[420px] rounded-full bg-[#f6e3c4]/70" />
      <div aria-hidden="true" className="absolute -bottom-32 right-[30%] size-[300px] rounded-full bg-[#dceaf9]/70" />
      <div className="relative flex h-full flex-col px-6 pt-7 sm:px-10 md:flex-row md:items-center md:justify-between md:px-12 md:py-8 lg:px-16">
        <Copy eyebrow="Today’s offers" title={dealText.heading} text={dealText.subtitle} cta={{ label: 'Shop Deals', to: '/offers' }} width="md:w-[44%] md:max-w-none md:shrink-0" />
        <ul className="mt-auto flex items-end justify-center gap-3 pb-12 md:mt-0 md:min-w-0 md:flex-1 md:justify-end md:gap-4 md:pb-0 lg:mr-8 lg:gap-6">
          {picks.map((product, index) => (
            <li key={product.handle} className={`min-w-0 flex-1 max-w-[92px] sm:max-w-[120px] md:max-w-[132px] lg:max-w-[clamp(170px,25vh,240px)] ${index === 1 ? 'md:-translate-y-6' : ''}`}>
              <Link to={`/product/${product.handle}`} className="group relative block" aria-label={`${shortTitle(product)}, ${discountPercent(product)}% off`}>
                <span className="grid aspect-square w-full place-items-center overflow-hidden rounded-full bg-white shadow-[0_12px_30px_-14px_rgb(0_35_77/0.35)]">
                  <img src={imageUrl(product.image, 320)} alt="" width="320" height="320" loading="lazy" decoding="async" className="size-full object-contain p-[14%] transition-transform duration-300 group-hover:scale-105" />
                </span>
                <span className="absolute -top-1 right-0 rounded-full bg-red px-2 py-1 text-[11px] font-extrabold text-white shadow-sm sm:text-[12px]">−{discountPercent(product)}%</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** True on phones (under 768px); follows the window as it's resized. */
function usePhone() {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const query = window.matchMedia(PHONE);
    const change = () => setPhone(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return phone;
}

/** True while an element is at least `ratio` times as tall as it is wide; follows its size. */
function useTall(ref, ratio) {
  const [tall, setTall] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width) setTall(height / width >= ratio);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, ratio]);
  return tall;
}

/**
 * The phone banner: the product photo across the top, then a royal-blue panel with an upward curve holding
 * the label, heading, line of text and button. Built-in slides use their product-only photo (mobile.top);
 * a dashboard banner uses its own phone photo.
 */
function CurveSlide({ slide, eager }) {
  const copy = { ...slide, ...slide.mobile };
  // The photo takes the space the words leave. Wide space: the product-only crop (mobile.top); tall space
  // (a tall phone): the portrait phone photo, products in its lower half, so nothing is cut off the sides.
  const box = useRef(null);
  const tall = useTall(box, 0.72);
  const portrait = (slide.image.urls ?? heroImage(slide.image.name)).mobile;
  const picture = !tall && slide.mobile?.top ? slide.mobile.top : portrait;
  const lines = copy.title.split(/(?<=\.)\s+/);
  return (
    <div className="on-dark absolute inset-0 flex flex-col bg-brand">
      <div ref={box} className="relative min-h-[190px] flex-1 overflow-hidden bg-[#dbe6f0]">
        <img
          src={picture}
          alt={slide.image.alt}
          width="800"
          height="466"
          loading={eager ? 'eager' : 'lazy'}
          fetchPriority={eager ? 'high' : undefined}
          decoding="async"
          draggable="false"
          className={`absolute inset-0 size-full object-cover ${picture === portrait ? 'object-[50%_100%]' : 'object-[50%_45%]'}`}
        />
      </div>
      <svg aria-hidden="true" viewBox="0 0 400 36" preserveAspectRatio="none" className="relative -mt-[30px] block h-[31px] w-full shrink-0 fill-brand">
        <path d="M0 36V24C96 6 236-4 400 12V36Z" />
      </svg>
      <div className="flex shrink-0 flex-col px-[18px] pb-9 min-[360px]:pb-5 min-[375px]:px-5">
        {copy.eyebrow && <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#b9d3f2] min-[375px]:text-[10.5px]">{copy.eyebrow}</p>}
        <h2 className="mt-1.5 text-[clamp(26px,7.7vw,32px)] font-bold leading-[1.1] tracking-[-0.025em] text-white">
          {lines.map((line) => (
            <span key={line} className="block">{line}</span>
          ))}
        </h2>
        {copy.text && <p className="mt-2 line-clamp-3 text-[13px] leading-snug text-[#c8dcf5] min-[375px]:text-[14px]">{copy.text}</p>}
        {copy.primary && (
          <Link
            to={copy.primary.to}
            {...(/^https?:/.test(copy.primary.to) ? { reloadDocument: true, target: '_blank', rel: 'noreferrer' } : {})}
            className="mt-4 inline-flex h-11 w-fit shrink-0 items-center gap-2 rounded-[10px] bg-white px-4 text-[14px] font-bold text-navy shadow-[0_6px_16px_-10px_rgb(0_0_0/0.5)] transition duration-150 hover:bg-sky active:scale-[0.97]"
          >
            {copy.primary.label}
            <ArrowUpRight size={17} strokeWidth={2.2} aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  );
}

/**
 * The homepage hero: a rounded-sm banner of two or three slides with dots. The photo slides come from the
 * admin's homepage banners (or the built-in ones); while products are on offer a deals slide is added and
 * a badge shows the biggest real discount. Pauses on hover and focus, and for reduced motion.
 */
export default function HeroSlider() {
  // Phones: photo slides only, as split banners (their offers are on the cards under the banner).
  const phone = usePhone();
  const list = phone ? photoSlides : slides;
  const total = list.length;
  const [chosen, setCurrent] = useState(0);
  const current = chosen % total;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const reduce = useReducedMotion();
  const pointer = useRef(null);
  const frame = useRef(null);
  const [height, setHeight] = useState();
  const paused = hovered || focused || reduce;

  const next = useCallback(() => setCurrent((now) => ((now % total) + 1) % total), [total]);
  const previous = useCallback(() => setCurrent((now) => ((now % total) - 1 + total) % total), [total]);

  useEffect(() => {
    if (paused || total < 2) return undefined;
    const timer = setTimeout(next, INTERVAL);
    return () => clearTimeout(timer);
  }, [current, paused, next, total]);

  // Fetch the other photo slides (right size for this screen) once the page is idle, so they don't pop in.
  useEffect(() => {
    const load = () => {
      const size = window.matchMedia(PHONE).matches ? 'mobile' : window.matchMedia(LAPTOP).matches ? 'medium' : 'large';
      photoSlides.slice(1).forEach((slide) => {
        const image = new Image();
        image.src = (size === 'mobile' && slide.mobile?.top) || (slide.image.urls ?? heroImage(slide.image.name))[size];
      });
    };
    const idle = window.requestIdleCallback ?? ((callback) => setTimeout(callback, 1500));
    const id = idle(load);
    return () => (window.cancelIdleCallback ?? clearTimeout)(id);
  }, []);

  // The banner fills the first screen: the screen height minus everything above the banner (announcement bar, header)
  // and, on phones and tablets, the tab bar fixed to the bottom. The height itself is left to CSS (100svh,
  // the screen with the address bar showing), so it stays right when the window height changes and doesn't
  // jump while the address bar slides away. Only the space taken by the header and tab bar is measured here.
  useLayoutEffect(() => {
    const fit = () => {
      const el = frame.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const tabs = document.querySelector('nav[aria-label="Shortcuts"]');
      const covered = tabs && getComputedStyle(tabs).position === 'fixed' ? tabs.getBoundingClientRect().height : 0;
      const phone = window.matchMedia(PHONE).matches;
      const min = phone ? FIT.minPhone : FIT.min;
      setHeight(`clamp(${min}px, calc(100svh - ${Math.round(top + covered + FIT.gap)}px), ${phone ? FIT.maxPhone : FIT.max}px)`);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  // On phones the WhatsApp button (fixed bottom right) can land on the banner on short screens: while it
  // would, the page gets a class that fades the button out (StoreLayout), and it comes back on scroll.
  useEffect(() => {
    if (!phone) return undefined;
    const root = document.documentElement;
    const check = () => {
      const button = document.querySelector('a[aria-label="Chat with us on WhatsApp"]');
      const el = frame.current;
      if (!button || !el) return;
      const a = button.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      root.classList.toggle('wa-over-hero', a.top < b.bottom && b.top < a.bottom);
    };
    check();
    window.addEventListener('scroll', check, { passive: true });
    window.addEventListener('resize', check);
    return () => {
      window.removeEventListener('scroll', check);
      window.removeEventListener('resize', check);
      root.classList.remove('wa-over-hero');
    };
  }, [phone]);

  const onPointerUp = (event) => {
    const start = pointer.current;
    pointer.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy) * 1.2) (dx < 0 ? next : previous)();
  };

  const slide = list[current];
  const dark = phone || (slide.type !== 'deals' && slide.theme === 'dark'); // phones: dots on the blue panel
  return (
    <section className="pt-3 sm:pt-5" aria-label="Featured">
      <h1 className="sr-only">Ideal Pack: wholesale and retail packaging supplies across the UAE</h1>
      <div className="shell max-md:px-3">
        <div
          ref={frame}
          style={height ? { height } : undefined}
          aria-roledescription="carousel"
          aria-label="Featured"
          className="relative h-[calc(clamp(190px,50vw,214px)+206px)] touch-pan-y select-none overflow-hidden rounded-[20px] bg-brand max-[359px]:h-[calc(190px+228px)] md:h-[380px] md:bg-sky md:rounded-[20px] lg:h-[420px] lg:rounded-[24px]"
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onFocus={() => setFocused(true)}
          onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setFocused(false)}
          onPointerDown={(event) => (pointer.current = { x: event.clientX, y: event.clientY })}
          onPointerUp={onPointerUp}
          onPointerCancel={() => (pointer.current = null)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight') next();
            if (event.key === 'ArrowLeft') previous();
          }}
        >
          <div aria-live={paused ? 'polite' : 'off'} className="absolute inset-0">
            <AnimatePresence initial={false}>
              <motion.div
                key={slide.id}
                role="group"
                aria-roledescription="slide"
                aria-label={`${current + 1} of ${total}`}
                className="absolute inset-0"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: reduce ? 0.1 : 0.25, ease: 'easeOut' } }}
                transition={{ duration: reduce ? 0.15 : 0.6, delay: reduce ? 0 : 0.1, ease: [0.4, 0, 0.2, 1] }}
              >
                {slide.type === 'deals' ? <DealsSlide /> : phone ? <CurveSlide slide={slide} eager={current === 0} /> : <PhotoSlide slide={slide} eager={current === 0} />}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* The biggest real discount on offer today, on the photo slides: over the photo at the bottom on phones
              (the text fills the top there), top right on larger screens. */}
          {best > 0 && !phone && slide.type !== 'deals' && (
            <Link
              to="/offers"
              className="absolute bottom-11 right-3 z-10 flex flex-col items-center rounded-xl bg-navy px-3 py-2 text-center text-white shadow-[0_10px_24px_-12px_rgb(0_35_77/0.7)] transition-transform hover:-translate-y-0.5 sm:right-5 sm:px-4 sm:py-3 md:bottom-auto md:top-5 lg:right-6 lg:top-6"
            >
              <span className="text-[9.5px] font-bold uppercase tracking-[0.14em] text-white/75 sm:text-[10.5px]">Up to</span>
              <span className="font-serif text-[26px] font-semibold leading-none sm:text-[34px]">{best}%</span>
              <span className="mt-0.5 rounded-full bg-red px-2 py-[2px] text-[9.5px] font-extrabold uppercase tracking-[0.1em] sm:text-[10.5px]">Off deals</span>
            </Link>
          )}

          {total > 1 && (
            <div className="absolute inset-x-0 bottom-2 z-10 flex justify-center gap-1 min-[360px]:max-md:bottom-[32px] min-[360px]:max-md:left-auto min-[360px]:max-md:right-5 md:bottom-4 md:gap-1.5" role="group" aria-label="Choose slide">
              {list.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCurrent(index)}
                  aria-label={`Show slide ${index + 1}: ${item.title}`}
                  aria-current={index === current ? 'true' : undefined}
                  className="grid h-5 place-items-center px-0.5 md:h-6"
                >
                  <span className={`block h-1 rounded-full transition-all duration-300 md:h-1.5 ${index === current ? `w-5 md:w-6 ${dark ? 'bg-white' : 'bg-navy'}` : `w-1 md:w-1.5 ${dark ? 'bg-white/45' : 'bg-navy/25'}`}`} />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
