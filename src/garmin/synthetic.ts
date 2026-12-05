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

/* ── activities: SAMPLE and TEST data only (never real). Ids are obviously fake ("syn-…"); the one all-9s id exists to exercise the
   11-digit id format. Fixtures use generic types only. ── */
import type { ActivityData, GarminActivity } from './types';
import type { Session } from '../lib/types';

export const SYN_DIGIT_ID = '99999000001';
const ago = (base: Date, n: number) => iso(new Date(base.getFullYear(), base.getMonth(), base.getDate() - n));

export function buildActivities(base: Date): GarminActivity[] {
  const a = (id: string, off: number, over: Partial<GarminActivity> = {}): GarminActivity => ({
    id, type: 'strength_training', date: ago(base, off), start: '18:00', durationSec: 2700, calories: 150, avgHr: 95, maxHr: 140, distanceM: 0, ...over });
  const run = (id: string, off: number, over: Partial<GarminActivity> = {}) =>
    a(id, off, { type: 'running', start: '07:15', durationSec: 1800, calories: 320, avgHr: 150, maxHr: 175, distanceM: 5000, ...over });
  const edge: GarminActivity[] = [
    a('syn-e0', 0), run('syn-e1', 3, { distanceM: null }),
    a('syn-e2', 7, { start: null, calories: null, avgHr: null, maxHr: null }),
    a('syn-e3', 10), a('syn-e4', 14, { start: '09:00' }), a('syn-e5', 14, { start: '19:30' }),
    run('syn-e6', 18), a('syn-e7', 18), a('syn-e8', 22),
    run('syn-e9', 25, { type: 'trail_running_v2' }), run('syn-e10', 26, { type: 'weird thing' }), run('syn-e11', 27, { type: null }),
    a(SYN_DIGIT_ID, 30)
  ];
  const filler = Array.from({ length: 82 }, (_, i) => (i % 3 === 0 ? a(`syn-${i}`, 35 + i * 4) : run(`syn-${i}`, 35 + i * 4, { distanceM: 3000 + i * 50 })));
  return [...edge, ...filler];                                            // 13 + 82 = 95
}

/** Sample activities for preview/dev builds (relative to today). */
export function syntheticActivities(now = new Date()): ActivityData {
  return { activities: buildActivities(now), loaded: true, synthetic: true, error: '' };
}
/** Fixed-date fixtures for tests. */
export const FIXTURE_BASE = new Date(2026, 11, 15);
export const fixtureActivities = (): GarminActivity[] => buildActivities(FIXTURE_BASE);
/** Logged workouts (synthetic) placed on fixture days to exercise every matching case. */
export function fixtureSessions(): Session[] {
  const s = (id: string, off: number, over: Partial<Session> = {}): Session =>
    ({ id, workoutId: null, name: 'Sample ' + id, date: ago(FIXTURE_BASE, off), created: 1000 + off, entries: [], ...over });
  return [
    s('syn-s-single', 10),                                                // one candidate + one strength activity (syn-e3)
    s('syn-s-ambig-a', 14), s('syn-s-ambig-b', 14, { created: 2000 }),    // two sessions, two strength activities
    s('syn-s-run-day', 18, { name: 'Sample run logged by hand' }),        // a strength activity the same day: matched by date only
    s('syn-s-mismatch', 20, { garminId: 'syn-e8' }),                      // linked, dates differ (activity is 2 days earlier)
    s('syn-s-dangling', 5, { garminId: 'syn-gone' }),                     // points at an activity that does not exist
    s('syn-s-none', 12)                                                   // no strength activity that day
  ];
}
/** Malformed month documents for validator/store tests. */
export function hostileActivityDocs(): Record<string, unknown> {
  const ok = { id: 'syn-ok', type: 'running', date: '2026-11-02', start: '08:00', durationSec: 60, calories: 1, avgHr: 100, maxHr: 120, distanceM: 10 };
  return {
    '2026-11': { activities: [ok, { ...ok, id: '__proto__' }, { ...ok, id: 'x y' }, { ...ok, date: '2026-10-31', id: 'syn-wrong-month' }, 'junk', null, { ...ok, id: 'syn-img', type: '<img src=x onerror=alert(1)>' }] },
    junk: { activities: [ok] }, '2026-10': null, '2026-09': { activities: 'nope' }, '_status': { activities: [ok] }
  };
}
