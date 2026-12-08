// Charts for the dashboard and reports, built from plain HTML so they stay sharp and
// responsive. Retail/wholesale colours were checked for colour-blind separation
// (dataviz validator: ΔE 28 protan); every chart has a legend or title and a table view.
import { useState } from 'react';
import { Table as TableIcon, BarChart3, TrendingUp } from 'lucide-react';
import { SERIES, axisAed } from './lib';

// A round top value for the axis (1, 2, 2.5, 5 or 10 times a power of ten).
const niceMax = (value) => {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 2.5, 5, 10].find((n) => n * power >= value) * power;
};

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
 * `format` is used in tooltips and the table; `axisFormat` gives the short axis labels.
 */
export function ColumnChart({ data, series, format, axisFormat = axisAed, height = 220, caption, empty = 'No sales in this period yet' }) {
  const [hover, setHover] = useState(null);
  const [table, setTable] = useState(false);
  const totals = data.map((row) => series.reduce((sum, item) => sum + (row[item.key] || 0), 0));
  const hasData = totals.some((total) => total > 0);
  const max = niceMax(Math.max(0, ...totals));
  const ticks = height >= 180 ? [1, 0.75, 0.5, 0.25, 0] : [1, 0.5, 0];
  // About seven date labels, whatever the period, so none of them get cut off.
  const labelEvery = Math.max(1, Math.ceil(data.length / 7));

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
        <div className="flex gap-2">
          {/* Value axis */}
          <div className="relative w-16 shrink-0" style={{ height }} aria-hidden="true">
            {(hasData ? ticks : [0]).map((fraction) => (
              <span key={fraction} className="absolute right-0 translate-y-1/2 whitespace-nowrap font-mono text-[10.5px] text-ink/45" style={{ bottom: `${fraction * 100}%` }}>
                {axisFormat(max * fraction)}
              </span>
            ))}
          </div>

          <div className="min-w-0 flex-1">
            <div className="relative" style={{ height }}>
              {/* Grid lines; the baseline is solid */}
              <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                {ticks.map((fraction) => (
                  <div key={fraction} className={`absolute inset-x-0 border-t ${fraction === 0 ? 'border-solid border-ink/15' : 'border-dashed border-line'}`} style={{ bottom: `${fraction * 100}%` }} />
                ))}
              </div>

              {hasData ? (
                <div className="absolute inset-0 flex items-end gap-[3px]" role="img" aria-label={caption}>
                  {data.map((row, index) => (
                    <div
                      key={row.key}
                      className={`relative flex h-full min-w-0 flex-1 cursor-default flex-col justify-end rounded-t-md transition-colors ${hover === index ? 'bg-sky/70' : ''}`}
                      onMouseEnter={() => setHover(index)}
                      onMouseLeave={() => setHover(null)}
                      onFocus={() => setHover(index)}
                      onBlur={() => setHover(null)}
                      tabIndex={0}
                    >
                      <div className="mx-auto flex w-[70%] max-w-[28px] flex-col-reverse gap-[2px]">
                        {series.map((item, seriesIndex) => {
                          const value = row[item.key] || 0;
                          if (!value) return null;
                          const top = series.slice(seriesIndex + 1).every((next) => !(row[next.key] > 0));
                          return (
                            <div
                              key={item.key}
                              className={top ? 'rounded-t-[4px]' : ''}
                              style={{ height: `${Math.max(3, (value / max) * (height - 4))}px`, background: item.color, opacity: hover == null || hover === index ? 1 : 0.5 }}
                            />
                          );
                        })}
                      </div>
                      {hover === index && (
                        <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 min-w-40 -translate-x-1/2 rounded-md bg-ink px-3 py-2 text-[12px] text-white shadow-panel">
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
              ) : (
                <div className="absolute inset-0 grid place-items-center" role="img" aria-label={`${caption}: ${empty}`}>
                  <div className="flex flex-col items-center rounded-lg bg-white/90 px-5 py-3 text-center">
                    <span className="grid size-9 place-items-center rounded-full bg-sky text-blue" aria-hidden="true"><TrendingUp size={18} /></span>
                    <p className="mt-2 text-[13.5px] font-semibold text-ink">{empty}</p>
                    {height >= 180 && <p className="mt-0.5 text-[12.5px] text-ink/55">The chart fills in as orders come in.</p>}
                  </div>
                </div>
              )}
            </div>

            {/* Date axis: each label centred under its column, never cut off */}
            <div className="relative mt-2 h-4" aria-hidden="true">
              {data.map((row, index) =>
                index % labelEvery === 0 || index === data.length - 1 ? (
                  <span
                    key={row.key}
                    className="absolute top-0 whitespace-nowrap text-[11px] text-ink/50"
                    style={{
                      left: `${((index + 0.5) / data.length) * 100}%`,
                      // The first and last labels stay inside the chart.
                      transform: index === 0 ? 'translateX(-25%)' : index === data.length - 1 ? 'translateX(-75%)' : 'translateX(-50%)',
                      // Skip the last label when it would sit on top of the one before it.
                      visibility: index === data.length - 1 && index % labelEvery !== 0 && index % labelEvery < labelEvery / 2 ? 'hidden' : 'visible',
                    }}
                  >
                    {row.label}
                  </span>
                ) : null,
              )}
            </div>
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
