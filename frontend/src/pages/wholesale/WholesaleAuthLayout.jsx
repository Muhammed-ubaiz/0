import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { AlertCircle, BadgeCheck, CheckCircle2, Headset, Info, Layers, PackageCheck, Truck, X } from 'lucide-react';

const BENEFITS = [
  { icon: Layers, text: 'Tier prices on bulk packs' },
  { icon: Truck, text: 'Delivery to all 7 emirates' },
  { icon: Headset, text: 'Business support by phone and WhatsApp' },
  { icon: PackageCheck, text: 'Orders and approval in one dashboard' },
];

export function Notice({ tone = 'info', children }) {
  const Icon = tone === 'error' ? AlertCircle : tone === 'success' ? CheckCircle2 : Info;
  const colour = tone === 'error' ? 'border-red/30 bg-[#fdecee]/60 text-[#9b1520]' : tone === 'success' ? 'border-success/25 bg-[#e9f7ef] text-[#0b5c2e]' : 'border-blue/20 bg-sky/70 text-navy';
  return (
    <p role={tone === 'error' ? 'alert' : 'status'} className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[13.5px] font-medium leading-snug ${colour}`}>
      <Icon size={17} className="mt-px shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

/**
 * The wholesale sign-in and sign-up pages: a brand panel with the wholesale photo beside the form
 * on laptops (a photo band above it on phones). Separate from the customer pages' design.
 */
// wide: the sign-up form, which has two columns on desktop.
export default function WholesaleAuthLayout({ title, intro, wide = false, children }) {
  const navigate = useNavigate();
  const close = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/wholesale'));

  return (
    <main className={`min-h-dvh bg-[#f4f7fb] lg:grid ${wide ? 'lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]' : 'lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]'}`}>
      {/* Brand panel (laptops and up) */}
      <aside className="relative hidden overflow-hidden bg-navy lg:block">
        <img src="/hero/wholesale-mobile.webp" alt="" width="768" height="1000" className="absolute inset-0 size-full object-cover object-[50%_80%]" />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-[#00234d] via-[#00234d]/85 to-[#00234d]/10" />
        <div className="relative flex h-full flex-col px-10 py-9 xl:px-12">
          <Link to="/" className="w-fit rounded-full bg-white px-4 py-2 shadow-lift" aria-label="Ideal Pack home">
            <img src="/logo-original.png" width="303" height="72" alt="Ideal Pack" className="h-7 w-auto" />
          </Link>
          <p className="mt-12 text-[12.5px] font-bold uppercase tracking-[0.14em] text-white/70">Ideal Pack Wholesale</p>
          <h2 className="mt-3 max-w-md text-[32px] font-bold leading-[1.12] text-white xl:text-[38px]">Packaging for businesses, at wholesale prices.</h2>
          <ul className="mt-7 space-y-3.5">
            {BENEFITS.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-[15px] text-white/90">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white/12 ring-1 ring-white/20"><Icon size={17} aria-hidden="true" /></span>
                {text}
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <section className="flex min-h-dvh flex-col">
        {/* Photo band (phones and tablets) */}
        <div className="relative h-40 overflow-hidden bg-navy sm:h-48 lg:hidden">
          <img src="/hero/wholesale-mobile.webp" alt="" width="768" height="1000" className="absolute inset-0 size-full object-cover object-[50%_72%]" />
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-r from-[#00234d] via-[#00234d]/75 to-[#00234d]/20" />
          <div className="relative flex h-full flex-col justify-between p-4 sm:p-6">
            <div className="flex items-start justify-between">
              <Link to="/" className="w-fit rounded-full bg-white px-3 py-1.5" aria-label="Ideal Pack home">
                <img src="/logo-original.png" width="303" height="72" alt="Ideal Pack" className="h-6 w-auto" />
              </Link>
              <button type="button" onClick={close} aria-label="Close and go back" className="-mr-1 -mt-1 grid size-10 place-items-center rounded-full text-white transition-colors hover:bg-white/15">
                <X size={20} />
              </button>
            </div>
            <p className="max-w-[16rem] text-[19px] font-bold leading-tight text-white sm:max-w-sm sm:text-[23px]">Packaging for businesses, at wholesale prices.</p>
          </div>
        </div>

        <div className="relative flex flex-1 items-center justify-center px-4 py-7 sm:px-8 lg:py-10">
          <button type="button" onClick={close} aria-label="Close and go back" className="absolute right-4 top-4 hidden size-10 place-items-center rounded-full text-ink/60 transition-colors hover:bg-white hover:text-navy lg:grid">
            <X size={20} />
          </button>
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: [0.2, 0.7, 0.2, 1] }}
            className={`w-full ${wide ? 'max-w-[820px]' : 'max-w-[440px]'}`}
          >
            <p className="flex w-fit items-center gap-1.5 rounded-full bg-navy px-3 py-1 text-[11.5px] font-bold uppercase tracking-[0.1em] text-white">
              <BadgeCheck size={14} aria-hidden="true" /> Wholesale portal
            </p>
            <h1 className="mt-3 text-[28px] font-bold leading-[1.1] text-navy sm:text-[32px]">{title}</h1>
            {intro && <p className="mt-2 text-[15px] leading-relaxed text-ink/70">{intro}</p>}
            <div className="mt-6">{children}</div>
          </motion.div>
        </div>
      </section>
    </main>
  );
}
