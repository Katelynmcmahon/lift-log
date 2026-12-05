/* Defensive parsing of Garmin documents from the cloud/cache: anything malformed is dropped, never thrown. */
import { METRIC_KEYS, type DayValues, type GarminActivity, type GarminDays, type GarminStatus } from './types';
import { cId, cDate } from '../lib/sanitize';

const MONTH_RE = /^\d{4}-\d{2}$/, DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function cleanDay(v: unknown): DayValues | null {
  if (!isObj(v)) return null;
  const out = {} as DayValues;
  for (const k of METRIC_KEYS) out[k] = numOrNull(v[k]);
  return out;
}

/** A month document -> its days. The document id must be YYYY-MM and every day must belong to that month. */
export function cleanGarminMonth(id: string, data: unknown): GarminDays | null {
  if (!MONTH_RE.test(id) || !isObj(data) || !isObj(data.days)) return null;
  const out: GarminDays = {};
  for (const [date, v] of Object.entries(data.days)) {
    if (!DATE_RE.test(date) || !date.startsWith(id)) continue;
    const day = cleanDay(v);
    if (day) out[date] = day;
  }
  return out;
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}T/;
export function cleanGarminStatus(data: unknown): GarminStatus | null {
  if (!isObj(data)) return null;
  const iso = (v: unknown) => (typeof v === 'string' && ISO_RE.test(v) && !isNaN(Date.parse(v)) ? v : undefined);
  const s: GarminStatus = {};
  const lastRun = iso(data.lastRun), lastOk = iso(data.lastOk);
  if (lastRun) s.lastRun = lastRun;
  if (lastOk) s.lastOk = lastOk;
  if (typeof data.lastError === 'string' && data.lastError) s.lastError = data.lastError.slice(0, 200);
  if (typeof data.lastDataDate === 'string' && DATE_RE.test(data.lastDataDate)) s.lastDataDate = data.lastDataDate;
  return s;
}

/* ── activities ── */
export const MAX_ACTIVITIES_PER_MONTH = 500;
const START_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const bounded = (v: unknown, lo: number, hi: number): number | null =>
  (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

export function cleanActivity(v: unknown): GarminActivity | null {
  if (!isObj(v)) return null;
  const rawId = typeof v.id === 'number' && Number.isSafeInteger(v.id) && v.id >= 0 ? String(v.id) : v.id;
  const id = cId(rawId), date = cDate(v.date);
  if (!id || !date) return null;
  const type = typeof v.type === 'string' ? v.type.trim().toLowerCase().slice(0, 40) : '';
  return {
    id, date,
    type: type || null,
    start: typeof v.start === 'string' && START_RE.test(v.start) ? v.start : null,
    durationSec: bounded(v.durationSec, 0, 172800),
    calories: bounded(v.calories, 0, 20000),
    avgHr: bounded(v.avgHr, 20, 260),
    maxHr: bounded(v.maxHr, 20, 260),
    distanceM: bounded(v.distanceM, 0, 1_000_000)
  };
}

/** A garmin_activities month document -> its activities. Doc id must be YYYY-MM and every activity must belong to that month. */
export function cleanActivitiesMonth(id: string, data: unknown): GarminActivity[] | null {
  if (!MONTH_RE.test(id) || !isObj(data) || !Array.isArray(data.activities)) return null;
  const seen = new Set<string>(), out: GarminActivity[] = [];
  for (const raw of data.activities.slice(0, MAX_ACTIVITIES_PER_MONTH)) {     // cap BEFORE cleaning: junk is never iterated
    const a = cleanActivity(raw);
    if (!a || !a.date.startsWith(id) || seen.has(a.id)) continue;
    seen.add(a.id); out.push(a);
  }
  return out;
}
