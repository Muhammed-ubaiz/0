import { useState } from 'react';
import { isoDay } from './lib';

const today = () => isoDay(0);
const startOf = (unit) => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return unit === 'year' ? `${d.getFullYear()}-01-01` : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
};

// [key, label, first day]
export const PRESETS = [
  ['today', 'Today', () => today()],
  ['7d', 'Last 7 days', () => isoDay(-6)],
  ['30d', 'Last 30 days', () => isoDay(-29)],
  ['month', 'This month', () => startOf('month')],
  ['90d', 'Last 90 days', () => isoDay(-89)],
  ['year', 'This year', () => startOf('year')],
  ['365d', 'Last 12 months', () => isoDay(-364)],
];

/**
 * Date range filter shared by the dashboard and reports. With a sales launch date set,
 * a range never starts before it, and "Since sales launch" covers every real sale.
 */
export function useDateRange(initial = '30d', salesStart = '') {
  const [preset, setPreset] = useState(initial);
  const [custom, setCustom] = useState({ from: isoDay(-29), to: today() });
  const found = PRESETS.find(([key]) => key === preset);
  const picked = preset === 'launch' && salesStart ? { from: salesStart, to: today() } : found ? { from: found[2](), to: today() } : custom;
  const from = salesStart && picked.from < salesStart ? salesStart : picked.from;
  // A launch date still in the future: an empty range ending today.
  const range = { from: from > picked.to ? picked.to : from, to: picked.to };
  return { preset, setPreset, range, setCustom, custom, salesStart };
}
