/* Built-in SAMPLE data for preview/dev builds, where cloud sync is off. Clearly labelled in the UI; never real. */
import { METRIC_KEYS, type DayValues, type GarminData, type GarminDays } from './types';
import { pad } from '../lib/format';

const iso = (d: Date) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

export function syntheticData(now = new Date(), days = 120): GarminData {
  const out: GarminDays = {};
  for (let i = 0; i < days; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const wave = (p: number) => Math.sin((i + p) / 3.1);
    if (i === 1 || (i > 20 && i < 24)) continue;                                  // gaps: watch not synced
    const day = {} as DayValues;
    for (const k of METRIC_KEYS) day[k] = null;
    day.sleep_score = Math.round(76 + 8 * wave(0));
    day.resting_hr = Math.round(58 + 3 * wave(1));
    day.bb_highest = Math.round(78 + 12 * wave(2));
    day.bb_lowest = Math.round(22 + 6 * wave(3));
    day.stress_avg = Math.round(32 + 6 * wave(4));
    day.steps = Math.round(8200 + 2500 * wave(5));
    day.calories_total = Math.round(2300 + 150 * wave(6));
    day.calories_active = Math.round(500 + 120 * wave(7));
    day.floors = Math.round(9 + 4 * wave(8));
    day.spo2_avg = Math.round(95 + wave(9));
    day.intensity_moderate = Math.max(0, Math.round(25 + 20 * wave(10)));
    day.intensity_vigorous = Math.max(0, Math.round(8 + 8 * wave(11)));
    day.activity_count = i % 3 === 0 ? 1 : 0;
    if (i === 0) { day.sleep_score = null; day.resting_hr = null; }               // today: sleep not in yet
    out[iso(d)] = day;
  }
  const dates = Object.keys(out).filter(d => out[d].steps != null).sort();
  return {
    days: out, loaded: true, synthetic: true, error: '',
    status: { lastRun: now.toISOString(), lastOk: now.toISOString(), lastDataDate: dates[dates.length - 1] }
  };
}
