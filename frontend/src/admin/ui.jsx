// The admin dashboard's building blocks. Kept in one file so every page looks the same.
// Design: white cards on a light grey canvas, thin borders, soft shadows, compact spacing,
// navy primary actions and dot-style status pills.
import { useCallback, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Inbox, Loader2, Minus, Search, X } from 'lucide-react';
import { useDialog } from '../lib/useDialog';
import { ConfirmContext, cx } from './hooks';

// ---- Buttons and badges ----------------------------------------------------------------

const BUTTONS = {
  primary: 'bg-navy text-white shadow-[0_1px_2px_rgb(0_35_77/0.25)] hover:bg-brand',
  secondary: 'border border-line bg-white text-ink/85 shadow-[0_1px_2px_rgb(16_24_40/0.04)] hover:border-navy/25 hover:bg-mist/60',
  danger: 'bg-red text-white hover:bg-[#c51c28]',
  ghost: 'text-ink/70 hover:bg-mist hover:text-ink',
  link: 'text-blue hover:text-brand underline-offset-2 hover:underline',
};

export function AButton({ variant = 'primary', size = 'md', to, loading = false, className = '', children, ...props }) {
  const classes = cx(
    'inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-semibold transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50',
    size === 'sm' ? 'h-8 px-3 text-[12.5px]' : size === 'icon' ? 'size-9' : 'h-9 px-3.5 text-[13.5px]',
    BUTTONS[variant],
    className,
  );
  if (to) return <Link to={to} className={classes} {...props}>{children}</Link>;
  return (
    <button type="button" className={classes} disabled={loading || props.disabled} {...props}>
      {loading && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

const TONES = {
  neutral: ['bg-mist text-ink/70', 'bg-ink/35'],
  blue: ['bg-sky text-blue', 'bg-blue'],
  green: ['bg-[#e9f7ef] text-[#0f7a3d]', 'bg-[#16a34a]'],
  amber: ['bg-[#fff6e0] text-[#8a5a00]', 'bg-[#f2a600]'],
  red: ['bg-[#fdeef0] text-[#b3141f]', 'bg-red'],
  navy: ['bg-navy text-white', 'bg-white'],
};

export function Badge({ tone = 'neutral', children, className = '' }) {
  const [colors, dot] = TONES[tone] ?? TONES.neutral;
  return (
    <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-semibold', colors, className)}>
      <span className={cx('size-1.5 shrink-0 rounded-full', dot)} aria-hidden="true" />
      {children}
    </span>
  );
}

const STATUS_TONES = {
  pending: 'amber', confirmed: 'blue', processing: 'blue', packed: 'blue', shipped: 'blue', delivery_failed: 'red', delivered: 'green', cancelled: 'red', returned: 'red',
  paid: 'green', failed: 'red', refunded: 'red', active: 'green', draft: 'neutral', archived: 'red', new: 'amber', in_progress: 'blue', replied: 'green', closed: 'neutral',
  out: 'red', low: 'amber', ok: 'green', untracked: 'neutral',
};
export const StatusBadge = ({ status, label }) => (
  <Badge tone={STATUS_TONES[status] ?? 'neutral'}>{label ?? ({ in_progress: 'In progress', delivery_failed: 'Delivery failed' }[status] || String(status).replace(/^\w/, (c) => c.toUpperCase()))}</Badge>
);

/** "+12.5%" against the previous period; hidden when there is nothing to compare with. */
export function Trend({ change, label = 'vs previous period' }) {
  if (change == null) return null;
  const Icon = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
  return (
    <span className="inline-flex items-center gap-1.5 text-[11.5px] text-ink/50">
      <span className={cx('inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold', change > 0 ? 'bg-[#e9f7ef] text-[#0f7a3d]' : change < 0 ? 'bg-[#fdeef0] text-[#b3141f]' : 'bg-mist text-ink/60')}>
        <Icon size={12} aria-hidden="true" />{change > 0 ? '+' : ''}{change}%
      </span>
      {label}
    </span>
  );
}

// ---- Layout pieces -------------------------------------------------------------------

export function PageHeader({ title, description, actions }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-sans text-[20px] font-bold tracking-[-0.015em] text-ink sm:text-[22px]">{title}</h1>
        {description && <p className="mt-0.5 max-w-3xl text-[13px] text-ink/55">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const surface = 'rounded-xl border border-line/80 bg-white shadow-[0_1px_2px_rgb(16_24_40/0.04),0_1px_3px_rgb(16_24_40/0.03)]';

export function Card({ title, actions, children, className = '', bodyClass = 'p-4 sm:p-5' }) {
  return (
    <section className={cx(surface, 'min-w-0', className)}>
      {(title || actions) && (
        <header className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line/70 px-4 py-2.5 sm:px-5">
          <h2 className="font-sans text-[14px] font-semibold tracking-[-0.005em] text-ink">{title}</h2>
          {actions}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

const ICON_TONES = { red: 'bg-[#fdeef0] text-[#b3141f]', amber: 'bg-[#fff6e0] text-[#8a5a00]', green: 'bg-[#e9f7ef] text-[#0f7a3d]', blue: 'bg-sky text-brand' };

/** A figure with its label, an icon, an optional note and an optional trend. */
export function StatCard({ label, value, note, icon: Icon, tone = 'blue', to, trend }) {
  const body = (
    <>
      <div className="flex items-center gap-2.5">
        {Icon && (
          <span className={cx('grid size-8 shrink-0 place-items-center rounded-lg', ICON_TONES[tone] ?? ICON_TONES.blue)}>
            <Icon size={16} aria-hidden="true" />
          </span>
        )}
        <p className="min-w-0 text-[12.5px] font-medium leading-snug text-ink/60">{label}</p>
        {to && <ChevronRight size={15} className="ml-auto shrink-0 text-ink/25 transition-transform group-hover:translate-x-0.5 group-hover:text-ink/50" aria-hidden="true" />}
      </div>
      <p className="mt-3 text-[22px] font-bold leading-none tracking-[-0.02em] text-ink tabular-nums sm:text-[24px]">{value}</p>
      {(trend != null || note) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-ink/50">
          {trend != null && <Trend change={trend} label="" />}
          {note && <span className="min-w-0">{note}</span>}
        </div>
      )}
    </>
  );
  const classes = cx('group block p-4', surface);
  return to ? <Link to={to} className={cx(classes, 'transition-all duration-150 hover:-translate-y-px hover:border-navy/20 hover:shadow-[0_4px_12px_-4px_rgb(0_35_77/0.12)]')}>{body}</Link> : <div className={classes}>{body}</div>;
}

export function Skeleton({ className = '' }) {
  return <span aria-hidden="true" className={cx('block animate-pulse rounded-lg bg-[linear-gradient(90deg,#eef1f5,#f6f8fb,#eef1f5)]', className)} />;
}

export function TableSkeleton({ rows = 6, columns = 5 }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-3.5 p-4">
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="grid gap-3" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {Array.from({ length: columns }, (__, col) => <Skeleton key={col} className="h-3.5" />)}
        </div>
      ))}
    </div>
  );
}

export function Empty({ icon: Icon = Inbox, title, text, children }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="grid size-11 place-items-center rounded-xl border border-line bg-mist text-ink/40"><Icon size={20} aria-hidden="true" /></span>
      <p className="mt-3 text-[14px] font-semibold text-ink">{title}</p>
      {text && <p className="mt-1 max-w-sm text-[13px] text-ink/55">{text}</p>}
      {children && <div className="mt-4 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

export function ErrorNote({ error, onRetry }) {
  if (!error) return null;
  return (
    <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red/25 bg-[#fdeef0] px-4 py-3 text-[13.5px] text-[#8a0f18]">
      <span className="flex items-center gap-2"><AlertTriangle size={16} aria-hidden="true" /> {error.message || String(error)}</span>
      {onRetry && <AButton size="sm" variant="secondary" onClick={onRetry}>Try again</AButton>}
    </div>
  );
}

// ---- Tables --------------------------------------------------------------------------

export function Table({ head, children, minWidth = 720, empty }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-[13px]" style={{ minWidth }}>
        <thead>
          <tr className="border-b border-line/80 bg-mist/60">
            {head.map((label, index) => (
              <th key={index} scope="col" className="whitespace-nowrap px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink/45 first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line/70 [&>tr]:transition-colors">{children}</tbody>
      </table>
      {empty}
    </div>
  );
}
export const td = 'px-3 py-2.5 align-middle first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5';

export function Pagination({ page, pages, total, onChange }) {
  if (pages <= 1) return <p className="border-t border-line/70 px-4 py-2.5 text-[12px] text-ink/50 sm:px-5">{total} {total === 1 ? 'record' : 'records'}</p>;
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line/70 px-4 py-2 text-[12.5px] text-ink/55 sm:px-5">
      <span>{total} records · page {page} of {pages}</span>
      <div className="flex gap-1">
        <AButton size="icon" variant="secondary" className="size-8" onClick={() => onChange(page - 1)} disabled={page <= 1} aria-label="Previous page"><ChevronLeft size={15} /></AButton>
        <AButton size="icon" variant="secondary" className="size-8" onClick={() => onChange(page + 1)} disabled={page >= pages} aria-label="Next page"><ChevronRight size={15} /></AButton>
      </div>
    </div>
  );
}

// ---- Form controls ---------------------------------------------------------------------

const control = 'w-full rounded-lg border border-line bg-white px-3 text-[13.5px] text-ink shadow-[0_1px_2px_rgb(16_24_40/0.03)] transition-colors placeholder:text-ink/40 hover:border-navy/25 focus:border-blue focus:outline-none focus:ring-[3px] focus:ring-blue/12 disabled:bg-mist';

export function Field({ label, hint, error, required, className = '', children }) {
  const id = useId();
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="mb-1 block text-[12.5px] font-semibold text-ink/75">
          {label}{required && <span className="text-red"> *</span>}
        </label>
      )}
      {typeof children === 'function' ? children({ id, className: cx(control, error && 'border-red') , 'aria-invalid': error ? true : undefined }) : children}
      {error ? <p className="mt-1 text-[12px] font-medium text-red">{error}</p> : hint && <p className="mt-1 text-[11.5px] text-ink/50">{hint}</p>}
    </div>
  );
}

export const Input = ({ label, hint, error, required, className, ...props }) => (
  <Field label={label} hint={hint} error={error} required={required} className={className}>
    {(field) => <input {...field} className={cx(field.className, 'h-9')} required={required} {...props} />}
  </Field>
);

export const Textarea = ({ label, hint, error, required, className, rows = 4, ...props }) => (
  <Field label={label} hint={hint} error={error} required={required} className={className}>
    {(field) => <textarea {...field} rows={rows} className={cx(field.className, 'py-2')} {...props} />}
  </Field>
);

export const Select = ({ label, hint, error, required, className, children, ...props }) => (
  <Field label={label} hint={hint} error={error} required={required} className={className}>
    {(field) => <select {...field} className={cx(field.className, 'h-9 pr-8')} {...props}>{children}</select>}
  </Field>
);

export function Toggle({ checked, onChange, label, description }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-1">
      <span>
        <span className="block text-[13.5px] font-semibold text-ink">{label}</span>
        {description && <span className="block text-[12px] text-ink/55">{description}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} className="peer sr-only" />
      <span aria-hidden="true" className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full bg-line transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-navy peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-blue" />
    </label>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search', className = '' }) {
  return (
    <label className={cx('relative block', className)}>
      <span className="sr-only">{placeholder}</span>
      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" aria-hidden="true" />
      <input type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className={cx(control, 'h-9 bg-mist/50 pl-9 focus:bg-white')} />
    </label>
  );
}

export function FilterSelect({ value, onChange, label, children }) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} className={cx(control, 'h-9 w-auto pr-8 font-medium text-ink/80')}>{children}</select>
    </label>
  );
}

/** Segmented control: a pill row on a light grey track. */
export function Tabs({ tabs, value, onChange }) {
  return (
    <div role="tablist" className="no-scrollbar inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg border border-line/80 bg-mist/80 p-0.5">
      {tabs.map(([key, label, count]) => (
        <button key={key} type="button" role="tab" aria-selected={value === key} onClick={() => onChange(key)} className={cx('flex h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-semibold transition-all', value === key ? 'bg-white text-navy shadow-[0_1px_3px_rgb(16_24_40/0.1)]' : 'text-ink/55 hover:text-ink')}>
          {label}
          {count != null && <span className="rounded-full bg-line/70 px-1.5 text-[11px] font-semibold text-ink/60">{count}</span>}
        </button>
      ))}
    </div>
  );
}

// ---- Overlays ------------------------------------------------------------------------

export function Modal({ title, onClose, children, footer, size = 'md' }) {
  const panel = useDialog(onClose);
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-navy/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={panel} role="dialog" aria-modal="true" aria-label={title} className={cx('flex max-h-[92vh] w-full flex-col rounded-t-2xl border border-line/60 bg-white shadow-panel sm:rounded-2xl', size === 'lg' ? 'sm:max-w-3xl' : size === 'sm' ? 'sm:max-w-md' : 'sm:max-w-xl')}>
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 className="font-sans text-[16px] font-bold tracking-normal text-ink">{title}</h2>
          <AButton variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X size={18} /></AButton>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({ title, subtitle, onClose, children, footer, width = 'max-w-2xl' }) {
  const panel = useDialog(onClose);
  return createPortal(
    <div className="fixed inset-0 z-[80] bg-navy/40 backdrop-blur-[2px]" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <aside ref={panel} role="dialog" aria-modal="true" aria-label={title} className={cx('absolute inset-y-0 right-0 flex w-full flex-col bg-[#f6f7f9] shadow-panel', width)}>
        <header className="flex items-start justify-between gap-3 border-b border-line bg-white px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate font-sans text-[16px] font-bold tracking-normal text-ink">{title}</h2>
            {subtitle && <p className="truncate text-[12.5px] text-ink/55">{subtitle}</p>}
          </div>
          <AButton variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X size={18} /></AButton>
        </header>
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">{children}</div>
        {footer && <footer className="flex flex-wrap justify-end gap-2 border-t border-line bg-white px-5 py-3">{footer}</footer>}
      </aside>
    </div>,
    document.body,
  );
}

export function ConfirmProvider({ children }) {
  const [request, setRequest] = useState(null);
  const resolver = useRef(null);
  const confirm = useCallback((options) => new Promise((resolve) => {
    resolver.current = resolve;
    setRequest(options);
  }), []);
  const close = useCallback((answer) => {
    resolver.current?.(answer);
    resolver.current = null;
    setRequest(null);
  }, []);
  const cancel = useCallback(() => close(false), [close]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {request && (
        <Modal
          title={request.title}
          onClose={cancel}
          size="sm"
          footer={
            <>
              <AButton variant="secondary" onClick={cancel}>Cancel</AButton>
              <AButton variant={request.danger ? 'danger' : 'primary'} onClick={() => close(true)}>{request.confirmLabel ?? 'Confirm'}</AButton>
            </>
          }
        >
          <p className="text-[14px] leading-relaxed text-ink/75">{request.message}</p>
        </Modal>
      )}
    </ConfirmContext.Provider>
  );
}

