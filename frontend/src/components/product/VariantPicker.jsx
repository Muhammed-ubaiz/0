import { variantsOf } from '../../lib/wholesale';

/** Size, colour or pack options of a product (set in the admin). Nothing shows for a product without options. */
export default function VariantPicker({ product, value, onChange, className = '' }) {
  const options = variantsOf(product);
  if (!options.length) return null;
  const chosen = options.find((option) => option.id === value);

  return (
    <fieldset className={className}>
      <legend className="text-[13.5px] font-semibold text-navy">
        Option{chosen && <span className="font-normal text-ink/70">: {chosen.name}</span>}
      </legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {options.map((option) => {
          const active = option.id === value;
          const soldOut = option.in_stock === false;
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.id)}
              className={`min-h-11 rounded-md border px-4 py-2 text-[13.5px] font-semibold transition-colors ${
                active ? 'border-brand bg-sky text-brand ring-1 ring-brand' : 'border-line text-navy hover:border-navy/40'
              } ${soldOut ? 'line-through opacity-60' : ''}`}
            >
              {option.name}
              {soldOut && <span className="sr-only"> (out of stock)</span>}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
