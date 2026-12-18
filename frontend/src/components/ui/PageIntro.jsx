import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

export function Breadcrumbs({ items, light = false }) {
  return (
    <nav aria-label="Breadcrumb" className={`flex flex-wrap items-center gap-1 text-[13px] ${light ? 'text-white/75' : 'text-ink/65'}`}>
      {items.map((item, index) => (
        <span key={item.label} className="flex items-center gap-1">
          {index > 0 && <ChevronRight size={13} aria-hidden="true" />}
          {item.to ? (
            <Link to={item.to} className={light ? 'hover:text-white' : 'hover:text-blue'}>
              {item.label}
            </Link>
          ) : (
            <span className={`line-clamp-1 ${light ? 'text-white' : 'text-navy'}`}>{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

/**
 * A page's title. No visible header band (only the home page has a hero): the title stays for
 * screen readers and search engines, and page actions (`children`, like "Clear all") stay visible.
 */
export default function PageIntro({ title, wide = false, children }) {
  return (
    <>
      <h1 className="sr-only">{title}</h1>
      {children && <div className={`${wide ? 'shell-wide' : 'shell'} flex justify-end pt-6`}>{children}</div>}
    </>
  );
}
