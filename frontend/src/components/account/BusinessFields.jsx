import { FileText, MapPin, Phone, Store, User } from 'lucide-react';
import { EMIRATES } from '../../lib/validation';
import Field from '../ui/Field';


/** Shop details that unlock wholesale packs. Used on the register and account pages. */
// compact: for the pop-up. No separate contact person (the account name is used) and a
// three-column layout on wider screens so the whole form fits without scrolling.
// licence: also ask for the trade licence number (optional), on the wholesale application.
// lean: the wholesale sign-up, which already asks for the name and phone: shop name and
// licence, emirate and area, then the address, in three even rows.
export default function BusinessFields({ values, errors = {}, onChange, compact = false, licence = false, lean = false }) {
  const bind = (name) => ({
    name,
    value: values[name] ?? '',
    error: errors[name],
    onChange: (event) => onChange(name, event.target.value),
  });

  if (lean) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 short:gap-3">
        <Field label="Shop or business name" icon={Store} required autoComplete="organization" {...bind('businessName')} />
        <Field label="Trade licence no. (optional)" icon={FileText} maxLength={60} {...bind('tradeLicense')} />
        <Field as="select" label="Emirate" required {...bind('emirate')}>
          {EMIRATES.map((emirate) => (
            <option key={emirate}>{emirate}</option>
          ))}
        </Field>
        <Field label="Area or city" icon={MapPin} required autoComplete="address-level2" {...bind('area')} />
        <Field label="Shop address" required autoComplete="street-address" placeholder="Shop number, building, street" className="sm:col-span-2" {...bind('address')} />
      </div>
    );
  }

  return (
    <div className={compact ? 'grid gap-3.5 sm:grid-cols-3' : 'grid gap-4 sm:grid-cols-2'}>
      <Field label="Shop or business name" icon={Store} required autoComplete="organization" className={compact ? '' : 'sm:col-span-2'} {...bind('businessName')} />
      {!compact && <Field label="Contact person" icon={User} autoComplete="name" {...bind('contactName')} />}
      <Field label="Phone" icon={Phone} type="tel" inputMode="tel" required autoComplete="tel" placeholder="050 123 4567" {...bind('phone')} />
      <Field as="select" label="Emirate" required {...bind('emirate')}>
        {EMIRATES.map((emirate) => (
          <option key={emirate}>{emirate}</option>
        ))}
      </Field>
      <Field label="Area or city" icon={MapPin} required autoComplete="address-level2" {...bind('area')} />
      <Field label="Shop address" required autoComplete="street-address" placeholder="Shop number, building, street" className="sm:col-span-2" {...bind('address')} />
      {licence && <Field label="Trade licence number (optional)" icon={FileText} maxLength={60} className={compact ? '' : 'sm:col-span-2'} {...bind('tradeLicense')} />}
    </div>
  );
}
