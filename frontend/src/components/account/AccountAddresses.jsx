import { useState } from 'react';
import { CheckCircle2, Loader2, MapPin, Pencil, Phone, Plus, Star, Trash2, User } from 'lucide-react';
import { useAuth } from '../../context/auth';
import { MAX_ADDRESSES } from '../../lib/customerProfile';
import { EMIRATES, rules } from '../../lib/validation';
import Button from '../ui/Button';
import Field from '../ui/Field';

const EMPTY = { label: '', name: '', phone: '', emirate: 'Dubai', city: '', address: '', buildingVilla: '' };
const newId = () => Math.random().toString(36).slice(2, 10);

function check(values) {
  const found = {};
  if (values.name.trim().length < 2) found.name = 'Please enter the name for delivery.';
  if (rules.phone(values.phone)) found.phone = rules.phone(values.phone);
  if (!EMIRATES.includes(values.emirate)) found.emirate = 'Please choose an emirate.';
  if (values.address.trim().length < 5) found.address = 'Please enter the street address.';
  return found;
}

function AddressForm({ initial, onSave, onCancel, busy }) {
  const [values, setValues] = useState({ ...EMPTY, ...initial });
  const [errors, setErrors] = useState({});
  const bind = (name) => ({
    value: values[name] ?? '',
    error: errors[name],
    onChange: (event) => {
      setValues((current) => ({ ...current, [name]: event.target.value }));
      setErrors((current) => ({ ...current, [name]: undefined }));
    },
  });
  const submit = (event) => {
    event.preventDefault();
    const found = check(values);
    setErrors(found);
    if (Object.keys(found).length) return;
    onSave(Object.fromEntries(Object.entries(values).map(([key, value]) => [key, typeof value === 'string' ? value.trim() : value])));
  };
  return (
    <form onSubmit={submit} noValidate className="rounded-md border border-blue/30 bg-mist/40 p-4 sm:p-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Label" placeholder="Home, Shop, Office…" maxLength={40} {...bind('label')} />
        <Field label="Name for delivery" icon={User} required autoComplete="name" maxLength={100} {...bind('name')} />
        <Field label="Phone" icon={Phone} type="tel" inputMode="tel" required autoComplete="tel" placeholder="050 123 4567" {...bind('phone')} />
        <Field as="select" label="Emirate" required {...bind('emirate')}>
          {EMIRATES.map((emirate) => <option key={emirate}>{emirate}</option>)}
        </Field>
        <Field label="Area or city" icon={MapPin} autoComplete="address-level2" maxLength={100} {...bind('city')} />
        <Field label="Building, villa or office" maxLength={200} {...bind('buildingVilla')} />
        <Field label="Street address" required autoComplete="street-address" maxLength={300} className="sm:col-span-2" {...bind('address')} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>{busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}{busy ? 'Saving…' : 'Save address'}</Button>
        <Button variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>
      </div>
    </form>
  );
}

/** Saved delivery addresses: add, edit, delete and choose the default one used at checkout. */
export default function AccountAddresses() {
  const { account, saveAddresses } = useAuth();
  const addresses = account.profile?.addresses ?? [];
  const [editing, setEditing] = useState(null); // an address id, 'new' or null
  const [confirming, setConfirming] = useState(null);
  const [state, setState] = useState({ status: 'idle', message: '' });

  const save = async (next, message) => {
    setState({ status: 'saving', message: '' });
    try {
      // Exactly one default: the first one, unless another is marked.
      const list = next.some((item) => item.isDefault) ? next : next.map((item, index) => ({ ...item, isDefault: index === 0 }));
      await saveAddresses(list);
      setEditing(null);
      setConfirming(null);
      setState({ status: 'saved', message });
    } catch (error) {
      setState({ status: 'error', message: error.message });
    }
  };

  const busy = state.status === 'saving';
  return (
    <div className="space-y-4">
      {state.status === 'error' && <p role="alert" className="rounded-md border border-red/30 px-4 py-3 text-[14px] font-medium text-red">{state.message}</p>}
      {state.status === 'saved' && <p role="status" className="flex items-center gap-2 text-[14.5px] font-semibold text-navy"><CheckCircle2 size={18} className="text-blue" aria-hidden="true" /> {state.message}</p>}

      {!addresses.length && editing !== 'new' && (
        <div className="flex flex-col items-center rounded-md border border-dashed border-line px-6 py-10 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-sky text-blue"><MapPin size={22} aria-hidden="true" /></span>
          <p className="mt-3 text-[16px] font-bold text-navy">No saved addresses</p>
          <p className="mt-1 max-w-sm text-[14px] text-ink/70">Save a delivery address and checkout fills it in for you.</p>
        </div>
      )}

      <ul className="grid gap-3 md:grid-cols-2">
        {addresses.map((item) =>
          editing === item.id ? (
            <li key={item.id} className="md:col-span-2">
              <AddressForm initial={item} busy={busy} onCancel={() => setEditing(null)} onSave={(values) => save(addresses.map((a) => (a.id === item.id ? { ...a, ...values } : a)), 'Address updated.')} />
            </li>
          ) : (
            <li key={item.id} className={`flex flex-col rounded-md border p-4 ${item.isDefault ? 'border-blue/40 bg-sky/30' : 'border-line'}`}>
              <div className="flex items-start justify-between gap-2">
                <p className="text-[15px] font-bold text-navy">{item.label || 'Address'}</p>
                {item.isDefault && <span className="inline-flex items-center gap-1 rounded-full bg-blue px-2 py-0.5 text-[11.5px] font-bold text-white"><Star size={11} aria-hidden="true" /> Default</span>}
              </div>
              <p className="mt-1 text-[14px] text-ink/80">{item.name} · {item.phone}</p>
              <p className="text-[14px] text-ink/70">{[item.buildingVilla, item.address, item.city, item.emirate].filter(Boolean).join(', ')}</p>
              {confirming === item.id ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-[13.5px]">
                  <span className="font-semibold text-red">Delete this address?</span>
                  <Button size="sm" variant="red" disabled={busy} onClick={() => save(addresses.filter((a) => a.id !== item.id), 'Address deleted.')}>Delete</Button>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirming(null)}>Keep it</Button>
                </div>
              ) : (
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => setEditing(item.id)}><Pencil size={14} aria-hidden="true" /> Edit</Button>
                  {!item.isDefault && <Button size="sm" variant="outline" disabled={busy} onClick={() => save(addresses.map((a) => ({ ...a, isDefault: a.id === item.id })), 'Default address changed.')}><Star size={14} aria-hidden="true" /> Make default</Button>}
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirming(item.id)} aria-label={`Delete ${item.label || 'address'}`}><Trash2 size={14} aria-hidden="true" /> Delete</Button>
                </div>
              )}
            </li>
          ),
        )}
      </ul>

      {editing === 'new' ? (
        <AddressForm busy={busy} initial={{ name: account.profile?.name ?? '', phone: account.profile?.phone ?? '' }} onCancel={() => setEditing(null)} onSave={(values) => save([...addresses, { ...values, id: newId(), isDefault: !addresses.length }], 'Address saved.')} />
      ) : addresses.length < MAX_ADDRESSES ? (
        <Button variant="outline" onClick={() => setEditing('new')} disabled={busy}><Plus size={16} aria-hidden="true" /> Add an address</Button>
      ) : (
        <p className="text-[13.5px] text-ink/65">You can save up to {MAX_ADDRESSES} addresses.</p>
      )}
    </div>
  );
}
