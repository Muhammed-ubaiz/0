import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

export function Eyebrow({ children, light = false, accent = false, className = '' }) {
  return (
    <p className={`flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.12em] ${light ? 'text-white/75' : accent ? 'text-red' : 'text-blue'} ${className}`}>
      <span className={`h-0.5 w-5 ${light ? 'bg-white/60' : accent ? 'bg-red' : 'bg-blue'}`} aria-hidden="true" />
      {children}
    </p>
  );
}

export default function SectionHeading({ eyebrow, title, intro, linkTo, linkLabel, accent = false, children }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 lg:mb-9">
      <div className="max-w-2xl">
        {eyebrow && <Eyebrow accent={accent}>{eyebrow}</Eyebrow>}
        <h2 className="mt-2.5 text-[26px] font-extrabold leading-[1.15] tracking-[-0.025em] sm:text-[32px]">{title}</h2>
        {intro && <p className="mt-2.5 text-[15px] leading-relaxed text-ink/70">{intro}</p>}
      </div>
      {children}
      {linkTo && (
        <Link to={linkTo} className="group inline-flex items-center gap-1.5 text-[14px] font-bold text-blue hover:text-navy">
          {linkLabel}
          <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}
