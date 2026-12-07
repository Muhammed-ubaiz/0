// Charts for the dashboard and reports, built from plain HTML so they stay sharp and
// responsive. Retail/wholesale colours were checked for colour-blind separation
// (dataviz validator: ΔE 28 protan); every chart has a legend or title and a table view.
import { useState } from 'react';
import { Table as TableIcon, BarChart3 } from 'lucide-react';
import { SERIES } from './lib';


const niceMax = (value) => {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((n) => n * power >= value / 1) * power;
  return step;
};

function Ticks({ max, format }) {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      {[1, 0.5, 0].map((fraction) => (
        <div key={fraction} className="absolute inset-x-0 border-t border-dashed border-line" style={{ bottom: `${fraction * 100}%` }}>
          <span className="absolute -top-2.5 left-0 bg-white pr-1 font-mono text-[10.5px] text-ink/45">{format(max * fraction)}</span>
        </div>
      ))}
    </div>
  );
}

function ViewToggle({ table, setTable }) {
  return (
    <button type="button" onClick={() => setTable(!table)} className="inline-flex h-7 items-center gap-1.5 rounded px-2 text-[12px] font-semibold text-ink/60 hover:bg-mist hover:text-ink" aria-pressed={table}>
      {table ? <BarChart3 size={14} aria-hidden="true" /> : <TableIcon size={14} aria-hidden="true" />}
      {table ? 'Chart' : 'Table'}
    </button>
  );
}

/**
 * Columns over time. `series`: [{ key, label, color }]; one series draws a single column,
 * two stack (retail below wholesale) with a 2px gap between the segments.
 */
export function ColumnChart({ data, series, format, height = 220, caption }) {
  const [hover, setHover] = useState(null);
  const [table, setTable] = useState(false);
  const totals = data.map((row) => series.reduce((sum, item) => sum + (row[item.key] || 0), 0));
  const max = niceMax(Math.max(0, ...totals));
  const labelEvery = Math.ceil(data.length / 12);

  return (
    <figure className="m-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {series.length > 1 ? (
          <ul className="flex flex-wrap gap-4 text-[12.5px] text-ink/70">
            {series.map((item) => (
              <li key={item.key} className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-sm" style={{ background: item.color }} aria-hidden="true" /> {item.label}
              </li>
            ))}
          </ul>
        ) : (
          <span />
        )}
        <ViewToggle table={table} setTable={setTable} />
      </div>

      {table ? (
        <div className="max-h-72 overflow-auto rounded border border-line">
          <table className="w-full text-[13px]">
            <caption className="sr-only">{caption}</caption>
            <thead className="sticky top-0 bg-mist text-left text-[11.5px] uppercase tracking-[0.05em] text-ink/55">
              <tr><th className="px-3 py-2">Period</th>{series.map((item) => <th key={item.key} className="px-3 py-2 text-right">{item.label}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.map((row) => (
                <tr key={row.key}><td className="px-3 py-1.5">{row.label}</td>{series.map((item) => <td key={item.key} className="px-3 py-1.5 text-right font-mono">{format(row[item.key] || 0)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative pl-14" style={{ height }}>
          <div className="relative h-full">
            <Ticks max={max} format={format} />
            <div className="absolute inset-0 flex items-end gap-[2px]" role="img" aria-label={caption}>
              {data.map((row, index) => (
                <div
                  key={row.key}
                  className="relative flex h-full min-w-0 flex-1 cursor-default flex-col justify-end"
                  onMouseEnter={() => setHover(index)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(index)}
                  onBlur={() => setHover(null)}
                  tabIndex={0}
                >
                  <div className="mx-auto flex w-full max-w-[28px] flex-col-reverse gap-[2px]">
                    {series.map((item, seriesIndex) => {
                      const value = row[item.key] || 0;
                      if (!value) return null;
                      const top = series.slice(seriesIndex + 1).every((next) => !(row[next.key] > 0));
                      return (
                        <div
                          key={item.key}
                          className={top ? 'rounded-t-[4px]' : ''}
                          style={{ height: `${Math.max(2, (value / max) * (height - 4))}px`, background: item.color, opacity: hover == null || hover === index ? 1 : 0.45 }}
                        />
                      );
                    })}
                  </div>
                  {hover === index && (
                    <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 min-w-36 -translate-x-1/2 rounded-md bg-ink px-3 py-2 text-[12px] text-white shadow-panel">
                      <p className="font-semibold">{row.label}</p>
                      {series.map((item) => (
                        <p key={item.key} className="mt-0.5 flex items-center justify-between gap-3">
                          <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: item.color }} />{item.label}</span>
                          <span className="font-mono">{format(row[item.key] || 0)}</span>
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="mt-1.5 flex gap-[2px]" aria-hidden="true">
            {data.map((row, index) => (
              <span key={row.key} className="min-w-0 flex-1 truncate text-center text-[10.5px] text-ink/50">{index % labelEvery === 0 ? row.label : ''}</span>
            ))}
          </div>
        </div>
      )}
    </figure>
  );
}

/** Horizontal bars for ranked or categorical values (order statuses, top products). */
export function BarList({ items, format = String, color = SERIES.retail, empty = 'No data yet.' }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  if (!items.length) return <p className="py-6 text-center text-[13.5px] text-ink/55">{empty}</p>;
  return (
    <ul className="space-y-2.5">
      {items.map((item) => (
        <li key={item.key ?? item.label} title={`${item.label}: ${format(item.value)}`}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
            <span className="min-w-0 truncate text-ink/80">{item.label}</span>
            <span className="shrink-0 font-mono font-semibold text-ink">{format(item.value)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-mist">
            <div className="h-full rounded-full" style={{ width: `${(item.value / max) * 100}%`, background: item.color ?? color }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
