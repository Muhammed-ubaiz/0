import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { heroImage, homeSlides } from '../../data/hero';

const heroSlides = homeSlides();

const INTERVAL = 5500;
const SWIPE = 50; // px a finger must travel to change slide
const PHONE = '(max-width: 767px)';
const LAPTOP = '(max-width: 1280px)';

/** Full-bleed banner photo with separate phone and desktop files and crop positions. */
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

function Slide({ slide, index, total, eager }) {
  const dark = slide.theme === 'dark';
  const reduce = useReducedMotion();
  const rise = (delay) => ({
    initial: reduce ? false : { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.55, delay, ease: [0.2, 0.7, 0.2, 1] },
  });

  return (
    <div role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${total}`} className={`absolute inset-0 ${dark ? 'on-dark bg-navy' : 'bg-sky'}`}>
      <Photo image={slide.image} eager={eager} />

      {/* Keeps text readable where it overlaps the photo: from the top on phones, from the left on larger screens. */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${
          dark
            ? 'bg-[linear-gradient(180deg,rgb(0_35_77/0.92)_0%,rgb(0_35_77/0.6)_42%,transparent_62%)] md:bg-[linear-gradient(90deg,rgb(0_35_77/0.85)_0%,rgb(0_35_77/0.45)_42%,transparent_62%)]'
            : 'bg-[linear-gradient(180deg,rgb(236_243_251/0.95)_0%,rgb(236_243_251/0.7)_42%,transparent_62%)] md:bg-[linear-gradient(90deg,rgb(236_243_251/0.9)_0%,rgb(236_243_251/0.5)_40%,transparent_60%)]'
        }`}
      />

      <div className="shell relative flex h-full flex-col pb-14 pt-7 md:justify-center md:px-16 md:py-10 lg:px-20">
        <div className="max-w-[560px] md:max-w-[50%] lg:max-w-[560px]">
          <motion.p {...rise(0)} className={`text-[11.5px] font-bold uppercase tracking-[0.16em] sm:text-[12.5px] ${dark ? 'text-white/80' : 'text-blue'}`}>
            {slide.eyebrow}
          </motion.p>
          <h2 className={`mt-2.5 text-[29px] font-extrabold leading-[1.08] tracking-[-0.03em] sm:mt-3 sm:text-[38px] md:text-[34px] lg:text-[44px] xl:text-[50px] ${dark ? 'text-white' : 'text-navy'}`}>
            {slide.title}
          </h2>
          <motion.p {...rise(0.08)} className={`mt-3 max-w-[470px] text-[15px] leading-relaxed sm:mt-4 sm:text-[17px] ${dark ? 'text-white/85' : 'text-ink/80'}`}>
            {slide.text}
          </motion.p>
          <motion.div {...rise(0.14)} className="mt-5 flex flex-wrap gap-2.5 sm:mt-7 sm:gap-3">
            {slide.primary && (
            <Link
              to={slide.primary.to}
              {...(/^https?:/.test(slide.primary.to) ? { reloadDocument: true, target: '_blank', rel: 'noreferrer' } : {})}
              className={`group inline-flex h-11 items-center gap-2 rounded-md px-5 text-[14px] font-bold shadow-[0_10px_24px_-14px_rgb(0_35_77/0.8)] transition-[background-color,transform,box-shadow] duration-200 hover:-translate-y-0.5 sm:h-12 sm:px-7 sm:text-[15px] ${
                dark ? 'bg-white text-brand hover:bg-sky' : 'bg-brand text-white hover:bg-navy'
              }`}
            >
              {slide.primary.label}
              <ArrowRight size={17} className="transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" />
            </Link>
            )}
            {slide.secondary && (
              <Link
                to={slide.secondary.to}
                className={`inline-flex h-11 items-center rounded-md border px-5 text-[14px] font-bold transition-colors duration-200 sm:h-12 sm:px-7 sm:text-[15px] ${
                  dark ? 'border-white/45 bg-white/5 text-white backdrop-blur-[2px] hover:border-white hover:bg-white/15' : 'border-navy/25 bg-white/70 text-navy hover:border-navy hover:bg-white'
                }`}
              >
                {slide.secondary.label}
              </Link>
            )}
          </motion.div>
        </div>
      </div>
    </div>
  );
}

export default function HeroSlider() {
  const total = heroSlides.length;
  const [current, setCurrent] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const reduce = useReducedMotion();
  const pointer = useRef(null);
  const paused = hovered || focused || reduce;

  const next = useCallback(() => setCurrent((now) => (now + 1) % total), [total]);
  const previous = useCallback(() => setCurrent((now) => (now - 1 + total) % total), [total]);

  // Autoplay: a fresh 5 s timer for each slide, stopped while paused or for reduced motion.
  useEffect(() => {
    if (paused) return undefined;
    const timer = setTimeout(next, INTERVAL);
    return () => clearTimeout(timer);
  }, [current, paused, next]);

  // Fetch the other slides' photos (right size for this screen) once the page is idle, so they don't pop in.
  useEffect(() => {
    const load = () => {
      const size = window.matchMedia(PHONE).matches ? 'mobile' : window.matchMedia(LAPTOP).matches ? 'medium' : 'large';
      heroSlides.slice(1).forEach((slide) => {
        const image = new Image();
        image.src = heroImage(slide.image.name)[size];
      });
    };
    const idle = window.requestIdleCallback ?? ((callback) => setTimeout(callback, 1500));
    const id = idle(load);
    return () => (window.cancelIdleCallback ?? clearTimeout)(id);
  }, []);

  const onPointerDown = (event) => {
    pointer.current = { x: event.clientX, y: event.clientY };
  };
  const onPointerUp = (event) => {
    const start = pointer.current;
    pointer.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy) * 1.2) (dx < 0 ? next : previous)();
  };

  const slide = heroSlides[current];
  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured"
      className="relative h-[max(480px,calc(100svh-210px))] touch-pan-y select-none overflow-hidden bg-navy sm:h-[max(480px,calc(100svh-216px))] lg:h-[max(500px,calc(100svh-157px))]"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setFocused(false)}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (pointer.current = null)}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') next();
        if (event.key === 'ArrowLeft') previous();
      }}
    >
      <h1 className="sr-only">Ideal Pack: wholesale and retail packaging supplies across the UAE</h1>

      <div aria-live={paused ? 'polite' : 'off'} className="absolute inset-0">
        <AnimatePresence initial={false}>
          <motion.div
            key={slide.id}
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0.15 : 0.8, ease: [0.4, 0, 0.2, 1] }}
          >
            <Slide slide={slide} index={current} total={total} eager={current === 0} />
          </motion.div>
        </AnimatePresence>
      </div>

      {total > 1 && (
        <>
          {['previous', 'next'].map((direction) => (
            <button
              key={direction}
              type="button"
              onClick={direction === 'next' ? next : previous}
              aria-label={`${direction === 'next' ? 'Next' : 'Previous'} slide`}
              className={`absolute top-1/2 z-10 hidden size-11 -translate-y-1/2 place-items-center rounded-full border border-white/40 bg-white/85 text-brand shadow-lift backdrop-blur-sm transition-colors hover:bg-white md:grid ${
                direction === 'next' ? 'right-4 lg:right-6' : 'left-4 lg:left-6'
              }`}
            >
              {direction === 'next' ? <ChevronRight size={22} /> : <ChevronLeft size={22} />}
            </button>
          ))}
          <div className="absolute inset-x-0 bottom-4 z-10 flex justify-center gap-2" role="group" aria-label="Choose slide">
            {heroSlides.map((item, index) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setCurrent(index)}
                aria-label={`Show slide ${index + 1}: ${item.title}`}
                aria-current={index === current ? 'true' : undefined}
                className="grid h-6 place-items-center px-0.5"
              >
                <span className={`block h-1.5 rounded-full transition-all duration-300 ${index === current ? 'w-8 bg-red' : 'w-4 bg-white/80 ring-1 ring-navy/20'}`} />
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
