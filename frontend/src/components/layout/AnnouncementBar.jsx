import { createElement, Fragment, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Banknote, Building2, Info, ShieldCheck, Truck } from 'lucide-react';
import { announcements } from '../../data/site';

// An icon to suit each message (the messages themselves are set in the admin, Banners & homepage).
const iconFor = (text) =>
  /deliver|shipping/i.test(text) ? Truck : /cash|pay|card|transfer/i.test(text) ? Banknote : /wholesale|bulk|business/i.test(text) ? Building2 : /secure|safe|quality/i.test(text) ? ShieldCheck : Info;

function Item({ text }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {createElement(iconFor(text), { size: 14, strokeWidth: 1.8, className: 'shrink-0 text-white/70', 'aria-hidden': true })}
      <span className="truncate">{text}</span>
    </span>
  );
}

/** Slim deep-blue bar above the header with the store's messages: all in a row on large screens, one at a time on phones and tablets (they don't fit in a row there). */
export default function AnnouncementBar() {
  const [index, setIndex] = useState(0);
  const reduce = useReducedMotion();
  const list = announcements.slice(0, 3);

  useEffect(() => {
    if (list.length < 2 || reduce) return undefined;
    const timer = setInterval(() => setIndex((current) => (current + 1) % list.length), 4500);
    return () => clearInterval(timer);
  }, [list.length, reduce]);

  if (!list.length) return null;

  return (
    <div className="on-dark bg-navy text-white">
      <div className="shell flex h-9 items-center justify-center text-[12px] font-medium text-white/90 sm:text-[12.5px]">
        {/* Phones and tablets: one message at a time. */}
        <div className="relative h-5 min-w-0 overflow-hidden xl:hidden">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={index % list.length} initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }} transition={{ duration: 0.3 }} className="leading-5">
              <Item text={list[index % list.length]} />
            </motion.div>
          </AnimatePresence>
        </div>
        {/* Larger screens: all of them, with thin separators. */}
        <ul className="hidden min-w-0 items-center gap-7 xl:flex">
          {list.map((text, position) => (
            <Fragment key={text}>
              {position > 0 && <li aria-hidden="true" className="h-3.5 w-px shrink-0 bg-white/25" />}
              <li className="min-w-0">
                <Item text={text} />
              </li>
            </Fragment>
          ))}
        </ul>
      </div>
    </div>
  );
}
