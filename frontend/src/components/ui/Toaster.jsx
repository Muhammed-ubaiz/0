import { AnimatePresence, motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { dismissToast, useToasts } from '../../lib/toast';

/** Short confirmations at the bottom of the screen, above the phone navigation bar. */
export default function Toaster() {
  const items = useToasts();
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-20 z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 lg:bottom-6">
      <AnimatePresence initial={false}>
        {items.map((item) => (
          <motion.div
            key={item.id}
            layout
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.18 }}
            role={item.tone === 'error' ? 'alert' : 'status'}
            className="on-dark pointer-events-auto flex w-full max-w-sm items-center gap-3 rounded-md bg-navy px-4 py-3 text-[14px] font-medium text-white shadow-panel"
          >
            {item.tone === 'error' ? <CircleAlert size={18} className="shrink-0 text-[#ff8a92]" aria-hidden="true" /> : <CircleCheck size={18} className="shrink-0 text-[#8ec5ff]" aria-hidden="true" />}
            <span className="min-w-0 flex-1">{item.message}</span>
            {item.action && (
              <Link to={item.action.to} onClick={() => dismissToast(item.id)} className="shrink-0 font-bold text-white underline underline-offset-2">
                {item.action.label}
              </Link>
            )}
            <button type="button" onClick={() => dismissToast(item.id)} aria-label="Dismiss" className="-mr-1 grid size-7 shrink-0 place-items-center rounded text-white/70 hover:text-white">
              <X size={15} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
