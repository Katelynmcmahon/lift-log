/* Defensive parsing of Garmin documents from the cloud/cache: anything malformed is dropped, never thrown. */
import { METRIC_KEYS, type DayValues, type GarminDays, type GarminStatus } from './types';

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
