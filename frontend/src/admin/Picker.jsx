import { useState } from 'react';
import { X } from 'lucide-react';
import { SearchInput } from './ui';

/** Search-and-add list of ids (products or categories), shown as removable chips. */
export default function Picker({ items, value, onChange, placeholder }) {
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const matches = term ? items.filter((item) => !value.includes(item.id) && item.label.toLowerCase().includes(term)).slice(0, 8) : [];
  return (
    <div>
      {value.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {value.map((id) => (
            <li key={id} className="inline-flex max-w-full items-center gap-1 rounded bg-sky py-0.5 pl-2 pr-1 text-[12.5px] text-brand">
              <span className="truncate">{items.find((item) => item.id === id)?.label ?? `${id} (not available)`}</span>
              <button type="button" onClick={() => onChange(value.filter((other) => other !== id))} aria-label="Remove" className="grid size-5 place-items-center rounded hover:bg-brand/10"><X size={12} /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <SearchInput value={query} onChange={setQuery} placeholder={placeholder} />
        {matches.length > 0 && (
          <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-md border border-line bg-white py-1 shadow-panel">
            {matches.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => { onChange([...value, item.id]); setQuery(''); }} className="w-full px-3 py-1.5 text-left text-[13px] hover:bg-mist">{item.label}</button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

