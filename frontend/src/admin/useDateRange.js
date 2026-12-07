import { useState } from 'react';
import { isoDay } from './lib';

export const PRESETS = [
  ['7d', 'Last 7 days', -6],
  ['30d', 'Last 30 days', -29],
  ['90d', 'Last 90 days', -89],
  ['365d', 'Last 12 months', -364],
];

/** Date range filter shared by the dashboard and reports. */
export function useDateRange(initial = '30d') {
  const [preset, setPreset] = useState(initial);
  const [custom, setCustom] = useState({ from: isoDay(-29), to: isoDay(0) });
  const found = PRESETS.find(([key]) => key === preset);
  const range = found ? { from: isoDay(found[2]), to: isoDay(0) } : custom;
  return { preset, setPreset, range, setCustom, custom };
}

