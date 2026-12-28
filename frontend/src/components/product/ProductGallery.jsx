import { useCallback, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import { imageUrl } from '../../lib/catalog';
import { fitStyle } from '../../lib/imageFit';
import { useDialog } from '../../lib/useDialog';

function Lightbox({ images, start, title, onClose }) {
  const [index, setIndex] = useState(start);
  const panel = useDialog(onClose);
  const touch = useRef(null);
  const go = (step) => setIndex((current) => (current + step + images.length) % images.length);

  return createPortal(
    <motion.div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-label={`${title}: photo ${index + 1} of ${images.length}`}
      className="fixed inset-0 z-[70] flex flex-col bg-white"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') go(1);
        if (event.key === 'ArrowLeft') go(-1);
      }}
    >
      <div className="flex h-14 items-center justify-between border-b border-line px-4">
        <p className="font-mono text-[13px] text-ink/70">{index + 1} / {images.length}</p>
        <button type="button" onClick={onClose} autoFocus aria-label="Close full screen" className="grid size-10 place-items-center rounded-md text-navy hover:bg-mist">
          <X size={22} />
        </button>
      </div>
      <div
        className="relative flex-1 touch-pan-y"
        onPointerDown={(event) => (touch.current = event.clientX)}
        onPointerUp={(event) => {
          if (touch.current == null) return;
          const dx = event.clientX - touch.current;
          touch.current = null;
          if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
        }}
      >
        <img src={imageUrl(images[index], 1600)} alt={`${title}, photo ${index + 1}`} className="absolute inset-0 m-auto max-h-full max-w-full object-contain p-4 sm:p-10" />
        {images.length > 1 && (
          <>
            <button type="button" onClick={() => go(-1)} aria-label="Previous photo" className="absolute left-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-line bg-white text-navy shadow-lift hover:text-blue">
              <ChevronLeft size={22} />
            </button>
            <button type="button" onClick={() => go(1)} aria-label="Next photo" className="absolute right-3 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-line bg-white text-navy shadow-lift hover:text-blue">
              <ChevronRight size={22} />
            </button>
          </>
        )}
      </div>
      {images.length > 1 && (
        <div className="no-scrollbar flex justify-center gap-2 overflow-x-auto border-t border-line p-3">
          {images.map((image, imageIndex) => (
            <button key={image} type="button" onClick={() => setIndex(imageIndex)} aria-label={`Photo ${imageIndex + 1}`} aria-current={imageIndex === index ? 'true' : undefined} className={`size-14 shrink-0 rounded-md border bg-white p-1 ${imageIndex === index ? 'border-brand ring-1 ring-brand' : 'border-line'}`}>
              <img src={imageUrl(image, 120)} alt="" className="size-full object-contain" />
            </button>
          ))}
        </div>
      )}
    </motion.div>,
    document.body,
  );
}

/**
 * Product photos: main image with hover zoom (desktop), thumbnails and a full-screen preview.
 * fill: rounder corners and the photo zoomed to its product (image-fit), for the wholesale page.
 */
export default function ProductGallery({ images, title, badge, fill = false }) {
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState(null);
  const [fullscreen, setFullscreen] = useState(false);
  const closeFullscreen = useCallback(() => setFullscreen(false), []);
  const canHover = typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;

  const onMove = (event) => {
    if (!canHover) return;
    const box = event.currentTarget.getBoundingClientRect();
    setZoom({ x: ((event.clientX - box.left) / box.width) * 100, y: ((event.clientY - box.top) / box.height) * 100 });
  };

  return (
    <div className={images.length > 1 ? `lg:grid lg:gap-3 ${fill ? 'lg:grid-cols-[64px_1fr]' : 'lg:grid-cols-[76px_1fr]'}` : ''}>
      <div className="relative">
        <button
          type="button"
          onClick={() => setFullscreen(true)}
          onMouseMove={onMove}
          onMouseLeave={() => setZoom(null)}
          aria-label="View photos full screen"
          className={`group relative block aspect-square w-full cursor-zoom-in overflow-hidden border border-line bg-white ${fill ? 'rounded-[16px] p-[4%] sm:p-[5%]' : 'rounded-md'}`}
        >
          <span className="block size-full [transform:var(--fit,none)]" style={fill ? fitStyle(images[active]) : undefined}>
          <img
            src={imageUrl(images[active], 1000)}
            alt={title}
            width="1000"
            height="1000"
            fetchPriority="high"
            className={`size-full object-contain photo-clean transition-transform duration-150 ${fill ? '' : 'p-6 sm:p-10'}`}
            style={zoom ? { transform: 'scale(2)', transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
          />
          </span>
          <span className="absolute bottom-3 right-3 grid size-10 place-items-center rounded-full border border-line bg-white text-navy shadow-card transition-colors group-hover:text-blue" aria-hidden="true">
            <Expand size={17} />
          </span>
        </button>
        {badge}
      </div>

      {images.length > 1 && (
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto lg:order-first lg:mt-0 lg:max-h-[560px] lg:flex-col lg:overflow-y-auto">
          {images.map((image, index) => (
            <button
              key={image}
              type="button"
              onClick={() => setActive(index)}
              onMouseEnter={() => canHover && setActive(index)}
              aria-label={`Show photo ${index + 1}`}
              aria-pressed={index === active}
              className={`shrink-0 border bg-white p-1.5 transition-colors ${fill ? 'size-[60px] rounded-[12px] lg:size-[64px]' : 'size-[68px] rounded-md lg:size-[76px]'} ${index === active ? 'border-brand ring-1 ring-brand' : 'border-line hover:border-navy/40'}`}
            >
              <img src={imageUrl(image, 160)} alt="" width="64" height="64" loading="lazy" className="size-full object-contain" />
            </button>
          ))}
        </div>
      )}

      <AnimatePresence>{fullscreen && <Lightbox images={images} start={active} title={title} onClose={closeFullscreen} />}</AnimatePresence>
    </div>
  );
}
