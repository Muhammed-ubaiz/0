import { PRESETS } from "./useDateRange";

/** Date range filter shared by the dashboard and reports. */
export default function DateRange({
  preset,
  setPreset,
  custom,
  setCustom,
  salesStart,
}) {
  const input = "h-9 rounded-md border border-line bg-white px-2 text-[13px]";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Date range"
        value={preset}
        onChange={(event) => setPreset(event.target.value)}
        className={`${input} pr-7`}
      >
        {PRESETS.map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
        {salesStart && <option value="launch">Since sales launch</option>}
        <option value="custom">Custom range</option>
      </select>
      {preset === "custom" && (
        <>
          <input
            type="date"
            aria-label="From"
            value={custom.from}
            min={salesStart || undefined}
            max={custom.to}
            onChange={(event) =>
              setCustom({ ...custom, from: event.target.value })
            }
            className={input}
          />
          <span className="text-ink/40">–</span>
          <input
            type="date"
            aria-label="To"
            value={custom.to}
            min={custom.from}
            onChange={(event) =>
              setCustom({ ...custom, to: event.target.value })
            }
            className={input}
          />
        </>
      )}
    </div>
  );
}
