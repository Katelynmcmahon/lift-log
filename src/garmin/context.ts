/* "Context strip": how the body was doing on a given day, from Garmin's daily numbers. Pure; no clock, storage or React. */
import type { GarminDays } from './types';

export interface ContextItem { label: string; value: string }

const show = (v: number | null | undefined) => (typeof v === 'number' && isFinite(v) ? String(Math.round(v)) : null);

/** The numbers worth a glance before/after a workout, in a fixed order. Missing values are left out (never shown as 0). */
export function contextItems(days: GarminDays, date: string): ContextItem[] {
  const d = days[date];
  if (!d) return [];
  const out: ContextItem[] = [];
  const add = (label: string, v: number | null | undefined, suffix = '') => { const s = show(v); if (s !== null) out.push({ label, value: s + suffix }); };
  add('Sleep', d.sleep_score);
  add('Body battery', d.bb_highest);
  add('Resting HR', d.resting_hr, ' bpm');
  add('Stress', d.stress_avg);
  return out;
}
