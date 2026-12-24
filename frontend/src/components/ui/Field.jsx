import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

const control =
  'w-full rounded-md border bg-white px-3.5 text-[15px] text-ink transition-colors placeholder:text-ink/65 focus:border-blue';

export default function Field({ label, as = 'input', required, icon: Icon, type, className = '', error, hint, children, ...props }) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  const Control = as;
  const isPassword = type === 'password';
  const messageId = error ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-semibold text-navy">
        {label}
        {required && <span className="text-red" aria-hidden="true"> *</span>}
      </label>
      <span className="relative block">
        {Icon && <Icon size={17} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-blue" />}
        <Control
          id={id}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={messageId}
          type={isPassword && visible ? 'text' : type}
          className={`${control} ${error ? 'border-red' : 'border-navy/20 hover:border-navy/40'} ${as === 'textarea' ? 'min-h-28 py-3' : 'h-11'} ${Icon ? 'pl-10' : ''} ${isPassword ? 'pr-11' : ''}`}
          {...props}
        >
          {children}
        </Control>
        {isPassword && (
          <button
            type="button"
            onClick={() => setVisible((current) => !current)}
            aria-label={visible ? 'Hide password' : 'Show password'}
            className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-sm text-ink/70 hover:bg-mist hover:text-navy"
          >
            {visible ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        )}
      </span>
      {error ? (
        <p id={messageId} className="mt-1.5 text-[13px] font-medium text-red">
          {error}
        </p>
      ) : (
        hint && (
          <p id={messageId} className="mt-1.5 text-[12.5px] text-ink/70">
            {hint}
          </p>
        )
      )}
    </div>
  );
}
