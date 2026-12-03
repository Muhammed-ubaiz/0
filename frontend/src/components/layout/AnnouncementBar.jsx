import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Headset, Mail, Truck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { announcements, contact } from '../../data/site';

/** Slim bar above the header: rotating delivery messages, support phone, email and wholesale link. */
export default function AnnouncementBar() {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setIndex((current) => (current + 1) % announcements.length), 4500);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="on-dark bg-navy text-white">
      <div className="shell flex h-9 items-center justify-center gap-6 text-[12.5px] md:justify-between">
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2 md:justify-start">
          <Truck size={14} className="hidden shrink-0 text-white/70 sm:block" aria-hidden="true" />
          <div className="relative h-5 min-w-0 overflow-hidden">
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={index}
                initial={{ y: 10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -10, opacity: 0 }}
                transition={{ duration: 0.3 }}
                className="truncate font-medium leading-5 text-white/90"
              >
                {announcements[index]}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>
        <div className="hidden shrink-0 items-center gap-5 text-white/85 md:flex">
          <a href={contact.phoneHref} className="flex items-center gap-1.5 font-semibold hover:text-white">
            <Headset size={13} aria-hidden="true" />
            Support {contact.phone}
          </a>
          <a href={`mailto:${contact.email}`} className="hidden items-center gap-1.5 hover:text-white xl:flex">
            <Mail size={13} aria-hidden="true" />
            {contact.email}
          </a>
          <span className="h-3.5 w-px bg-white/25" aria-hidden="true" />
          <Link to="/wholesale#bulk-enquiry" className="font-semibold hover:text-white hover:underline">Wholesale enquiry</Link>
          <Link to="/faq" className="hidden hover:text-white hover:underline lg:block">Help</Link>
        </div>
      </div>
    </div>
  );
}
