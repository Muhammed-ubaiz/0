import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Info, Store, X } from 'lucide-react';

export function AuthNotice({ children }) {
  return (
    <p className="mb-5 flex items-start gap-2.5 rounded-lg bg-mist px-3.5 py-3 text-[13.5px] leading-snug text-navy">
      <Info size={17} className="mt-px shrink-0 text-blue" aria-hidden="true" />
      {children}
    </p>
  );
}

/**
 * Full-screen account page (no store header or footer), matching the sign-in page:
 * a centred card on a light background, with a close button back to the previous page.
 */
// wide: a two-panel form on desktop (the register page with shop details).
// badge: a small label above the title ("Wholesale" on the business pages).
export default function AuthShell({ title, intro, badge, wide = false, children }) {
  const navigate = useNavigate();
  const close = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/'));

  return (
    <main className="relative isolate flex min-h-dvh items-center justify-center overflow-hidden bg-[#f7f9fc] px-4 py-4 sm:py-6">
      {/* Soft, blurred brand-colour glow so the plain background doesn't feel empty. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -left-32 -top-32 size-105 rounded-full bg-blue/10 blur-3xl" />
        <div className="absolute -bottom-40 -right-32 size-120 rounded-full bg-navy/[0.07] blur-3xl" />
      </div>
      <motion.section
        initial={{ opacity: 0, y: 18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.4, ease: [0.2, 0.7, 0.2, 1] }}
        aria-labelledby="auth-title"
        className={`relative w-full rounded-xl border border-line bg-white/95 px-5 py-6 shadow-panel backdrop-blur-sm sm:px-9 sm:py-6 short:py-5 ${wide ? 'max-w-140 lg:max-w-220' : 'max-w-140'}`}
      >
        <button
          type="button"
          onClick={close}
          aria-label="Close and go back"
          className="absolute right-3 top-3 grid size-9 place-items-center rounded-full text-ink/70 transition-colors hover:bg-mist hover:text-navy"
        >
          <X size={19} />
        </button>
        <img src="/logo-original.png" width="303" height="72" alt="Ideal Pack" className="mx-auto mb-3 h-8 w-auto" />
        {badge && (
          <p className="mx-auto mb-2 flex w-fit items-center gap-1.5 rounded-full bg-sky px-3 py-1 text-[12px] font-bold uppercase tracking-[0.08em] text-brand">
            <Store size={14} aria-hidden="true" /> {badge}
          </p>
        )}
        <h1 id="auth-title" className="text-center text-[26px] font-bold leading-[1.1] sm:text-[30px] short:text-[26px]">{title}</h1>
        {intro && <p className={`mx-auto mt-1.5 text-center text-[14.5px] text-ink/70 ${wide ? 'max-w-md lg:max-w-2xl' : 'max-w-md'}`}>{intro}</p>}
        <div className="mt-5 short:mt-4">{children}</div>
      </motion.section>
    </main>
  );
}
