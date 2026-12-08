// The admin dashboard's building blocks. Kept in one file so every page looks the same.
import { useCallback, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, Loader2, Search, X } from 'lucide-react';
import { useDialog } from '../lib/useDialog';
import { ConfirmContext, cx } from './hooks';


// ---- Buttons and badges ----------------------------------------------------------------

const BUTTONS = {
  primary: 'bg-brand text-white hover:bg-navy',
  secondary: 'border border-line bg-white text-navy hover:bg-mist',
  danger: 'bg-red text-white hover:bg-[#c51c28]',
  ghost: 'text-navy hover:bg-mist',
  link: 'text-blue hover:text-brand underline-offset-2 hover:underline',
};

export function AButton({ variant = 'primary', size = 'md', to, loading = false, className = '', children, ...props }) {
  const classes = cx(
    'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
    size === 'sm' ? 'h-8 px-3 text-[13px]' : size === 'icon' ? 'size-9' : 'h-10 px-4 text-[14px]',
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
  neutral: 'bg-mist text-ink/75 ring-line',
  blue: 'bg-sky text-brand ring-brand/15',
  green: 'bg-[#e7f6ee] text-success ring-success/20',
  amber: 'bg-[#fff4dc] text-[#8a5a00] ring-[#f2a600]/30',
  red: 'bg-[#fdecee] text-[#b3141f] ring-red/20',
  navy: 'bg-navy text-white ring-navy',
};

export function Badge({ tone = 'neutral', children, className = '' }) {
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded px-2 py-0.5 text-[12px] font-semibold ring-1 ring-inset', TONES[tone], className)}>{children}</span>;
}

const STATUS_TONES = {
  pending: 'amber', confirmed: 'blue', processing: 'blue', packed: 'blue', shipped: 'blue', delivery_failed: 'red', delivered: 'green', cancelled: 'red', returned: 'red',
  paid: 'green', failed: 'red', refunded: 'red', active: 'green', draft: 'neutral', archived: 'red', new: 'amber', in_progress: 'blue', replied: 'green', closed: 'neutral',
  out: 'red', low: 'amber', ok: 'green', untracked: 'neutral',
};
export const StatusBadge = ({ status, label }) => (
  <Badge tone={STATUS_TONES[status] ?? 'neutral'}>{label ?? ({ in_progress: 'In progress', delivery_failed: 'Delivery failed' }[status] || String(status).replace(/^\w/, (c) => c.toUpperCase()))}</Badge>
);

// ---- Layout pieces -------------------------------------------------------------------

export function PageHeader({ title, description, actions }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-sans text-[22px] font-bold tracking-[-0.01em] text-ink sm:text-[24px]">{title}</h1>
        {description && <p className="mt-1 text-[14px] text-ink/60">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className = '', bodyClass = 'p-4 sm:p-5' }) {
  return (
    <section className={cx('rounded-lg border border-line bg-white shadow-[0_1px_2px_rgb(16_24_40/0.04)]', className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <h2 className="font-sans text-[15px] font-bold tracking-normal text-ink">{title}</h2>
          {actions}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

export function StatCard({ label, value, note, icon: Icon, tone = 'blue', to }) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[13px] font-medium text-ink/60">{label}</p>
        {Icon && (
          <span className={cx('grid size-8 shrink-0 place-items-center rounded-md', tone === 'red' ? 'bg-[#fdecee] text-[#b3141f]' : tone === 'amber' ? 'bg-[#fff4dc] text-[#8a5a00]' : 'bg-sky text-brand')}>
            <Icon size={16} aria-hidden="true" />
          </span>
        )}
      </div>
      <p className="mt-2 font-mono text-[22px] font-bold leading-none text-ink sm:text-[24px]">{value}</p>
      {note && <p className="mt-1.5 text-[12px] text-ink/55">{note}</p>}
    </>
  );
  const classes = 'block rounded-lg border border-line bg-white p-4 shadow-[0_1px_2px_rgb(16_24_40/0.04)]';
  return to ? <Link to={to} className={cx(classes, 'transition-colors hover:border-brand/40')}>{body}</Link> : <div className={classes}>{body}</div>;
}

export function Skeleton({ className = '' }) {
  return <span aria-hidden="true" className={cx('block animate-pulse rounded bg-line/70', className)} />;
}

export function TableSkeleton({ rows = 6, columns = 5 }) {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-3 p-4">
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="grid gap-3" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
          {Array.from({ length: columns }, (__, col) => <Skeleton key={col} className="h-4" />)}
        </div>
      ))}
    </div>
  );
}

export function Empty({ icon: Icon = Inbox, title, text, children }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-mist text-ink/50"><Icon size={22} aria-hidden="true" /></span>
      <p className="mt-3 text-[15px] font-semibold text-ink">{title}</p>
      {text && <p className="mt-1 max-w-sm text-[13.5px] text-ink/60">{text}</p>}
      {children && <div className="mt-4 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

export function ErrorNote({ error, onRetry }) {
  if (!error) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red/30 bg-[#fdecee] px-4 py-3 text-[14px] text-[#8a0f18]">
      <span className="flex items-center gap-2"><AlertTriangle size={16} aria-hidden="true" /> {error.message || String(error)}</span>
      {onRetry && <AButton size="sm" variant="secondary" onClick={onRetry}>Try again</AButton>}
    </div>
  );
}

// ---- Tables --------------------------------------------------------------------------

export function Table({ head, children, minWidth = 720, empty }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-[13.5px]" style={{ minWidth }}>
        <thead>
          <tr className="border-b border-line bg-mist/70">
            {head.map((label, index) => (
              <th key={index} scope="col" className="whitespace-nowrap px-3 py-2.5 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-ink/55 first:pl-4 last:pr-4">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
      {empty}
    </div>
  );
}
export const td = 'px-3 py-2.5 align-middle first:pl-4 last:pr-4';

export function Pagination({ page, pages, total, onChange }) {
  if (pages <= 1) return <p className="border-t border-line px-4 py-3 text-[12.5px] text-ink/55">{total} {total === 1 ? 'record' : 'records'}</p>;
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-[13px] text-ink/60">
      <span>{total} records · page {page} of {pages}</span>
      <div className="flex gap-1">
        <AButton size="icon" variant="secondary" onClick={() => onChange(page - 1)} disabled={page <= 1} aria-label="Previous page"><ChevronLeft size={16} /></AButton>
        <AButton size="icon" variant="secondary" onClick={() => onChange(page + 1)} disabled={page >= pages} aria-label="Next page"><ChevronRight size={16} /></AButton>
      </div>
    </div>
  );
}


// ---- Form controls ---------------------------------------------------------------------

const control = 'w-full rounded-md border border-line bg-white px-3 text-[14px] text-ink transition-colors placeholder:text-ink/40 hover:border-navy/30 focus:border-blue focus:outline-none focus:ring-2 focus:ring-blue/15 disabled:bg-mist';

export function Field({ label, hint, error, required, className = '', children }) {
  const id = useId();
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="mb-1 block text-[13px] font-semibold text-ink/80">
          {label}{required && <span className="text-red"> *</span>}
        </label>
      )}
      {typeof children === 'function' ? children({ id, className: cx(control, error && 'border-red') , 'aria-invalid': error ? true : undefined }) : children}
      {error ? <p className="mt-1 text-[12.5px] font-medium text-red">{error}</p> : hint && <p className="mt-1 text-[12px] text-ink/50">{hint}</p>}
    </div>
  );
}

export const Input = ({ label, hint, error, required, className, ...props }) => (
  <Field label={label} hint={hint} error={error} required={required} className={className}>
    {(field) => <input {...field} className={cx(field.className, 'h-10')} required={required} {...props} />}
  </Field>
);

export const Textarea = ({ label, hint, error, required, className, rows = 4, ...props }) => (
  <Field label={label} hint={hint} error={error} required={required} className={className}>
    {(field) => <textarea {...field} rows={rows} className={cx(field.className, 'py-2')} {...props} />}
  </Field>
);

export const Select = ({ label, hint, error, required, className, children, ...props }) => (
  <Field label={label} hint={hint} error={error} required={required} className={className}>
    {(field) => <select {...field} className={cx(field.className, 'h-10 pr-8')} {...props}>{children}</select>}
  </Field>
);

export function Toggle({ checked, onChange, label, description }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-1">
      <span>
        <span className="block text-[14px] font-semibold text-ink">{label}</span>
        {description && <span className="block text-[12.5px] text-ink/55">{description}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} className="peer sr-only" />
      <span aria-hidden="true" className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full bg-line transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-brand peer-checked:after:translate-x-4 peer-focus-visible:ring-2 peer-focus-visible:ring-blue" />
    </label>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search', className = '' }) {
  return (
    <label className={cx('relative block', className)}>
      <span className="sr-only">{placeholder}</span>
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/40" aria-hidden="true" />
      <input type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className={cx(control, 'h-10 pl-9')} />
    </label>
  );
}

export function FilterSelect({ value, onChange, label, children }) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} className={cx(control, 'h-10 w-auto pr-8')}>{children}</select>
    </label>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div role="tablist" className="no-scrollbar -mb-px flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map(([key, label, count]) => (
        <button key={key} type="button" role="tab" aria-selected={value === key} onClick={() => onChange(key)} className={cx('flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-3 text-[13.5px] font-semibold transition-colors', value === key ? 'border-brand text-brand' : 'border-transparent text-ink/55 hover:text-ink')}>
          {label}
          {count != null && <span className="rounded bg-mist px-1.5 text-[11.5px] font-semibold text-ink/60">{count}</span>}
        </button>
      ))}
    </div>
  );
}

// ---- Overlays ------------------------------------------------------------------------

export function Modal({ title, onClose, children, footer, size = 'md' }) {
  const panel = useDialog(onClose);
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-navy/50 p-0 sm:items-center sm:p-6" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={panel} role="dialog" aria-modal="true" aria-label={title} className={cx('flex max-h-[92vh] w-full flex-col rounded-t-xl bg-white shadow-panel sm:rounded-xl', size === 'lg' ? 'sm:max-w-3xl' : size === 'sm' ? 'sm:max-w-md' : 'sm:max-w-xl')}>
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
    <div className="fixed inset-0 z-[80] bg-navy/50" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <aside ref={panel} role="dialog" aria-modal="true" aria-label={title} className={cx('absolute inset-y-0 right-0 flex w-full flex-col bg-mist shadow-panel', width)}>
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

