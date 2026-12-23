import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Banknote, PackageCheck, Truck } from 'lucide-react';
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
const FIT = { min: 440, minPhone: 400, max: 880, gap: 16 };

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

/**
 * The homepage hero: a rounded banner of two or three slides with dots. The photo slides come from the
 * admin's homepage banners (or the built-in ones); while products are on offer a deals slide is added and
 * a badge shows the biggest real discount. Pauses on hover and focus, and for reduced motion.
 */
export default function HeroSlider() {
  const total = slides.length;
  const [current, setCurrent] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const reduce = useReducedMotion();
  const pointer = useRef(null);
  const frame = useRef(null);
  const [height, setHeight] = useState();
  const paused = hovered || focused || reduce;

  const next = useCallback(() => setCurrent((now) => (now + 1) % total), [total]);
  const previous = useCallback(() => setCurrent((now) => (now - 1 + total) % total), [total]);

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
        image.src = (slide.image.urls ?? heroImage(slide.image.name))[size];
      });
    };
    const idle = window.requestIdleCallback ?? ((callback) => setTimeout(callback, 1500));
    const id = idle(load);
    return () => (window.cancelIdleCallback ?? clearTimeout)(id);
  }, []);

  // Fill the first screen: the screen height minus everything above the banner (announcement bar, header)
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
      const min = window.matchMedia(PHONE).matches ? FIT.minPhone : FIT.min;
      setHeight(`clamp(${min}px, calc(100svh - ${Math.round(top + covered + FIT.gap)}px), ${FIT.max}px)`);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const onPointerUp = (event) => {
    const start = pointer.current;
    pointer.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy) * 1.2) (dx < 0 ? next : previous)();
  };

  const slide = slides[current];
  const dark = slide.type !== 'deals' && slide.theme === 'dark';
  return (
    <section className="pt-3 sm:pt-5" aria-label="Featured">
      <h1 className="sr-only">Ideal Pack: wholesale and retail packaging supplies across the UAE</h1>
      <div className="shell">
        <div
          ref={frame}
          style={height ? { height } : undefined}
          aria-roledescription="carousel"
          aria-label="Featured"
          className="relative h-[460px] touch-pan-y select-none overflow-hidden rounded-[20px] bg-sky sm:h-[440px] md:h-[380px] lg:h-[420px] lg:rounded-[24px]"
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
                {slide.type === 'deals' ? <DealsSlide /> : <PhotoSlide slide={slide} eager={current === 0} />}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* The biggest real discount on offer today, on the photo slides: over the photo at the bottom on phones
              (the text fills the top there), top right on larger screens. */}
          {best > 0 && slide.type !== 'deals' && (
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
            <div className="absolute inset-x-0 bottom-3 z-10 flex justify-center gap-1.5 sm:bottom-4" role="group" aria-label="Choose slide">
              {slides.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCurrent(index)}
                  aria-label={`Show slide ${index + 1}: ${item.title}`}
                  aria-current={index === current ? 'true' : undefined}
                  className="grid h-6 place-items-center px-0.5"
                >
                  <span className={`block h-1.5 rounded-full transition-all duration-300 ${index === current ? `w-6 ${dark ? 'bg-white' : 'bg-navy'}` : `w-1.5 ${dark ? 'bg-white/45' : 'bg-navy/25'}`}`} />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
