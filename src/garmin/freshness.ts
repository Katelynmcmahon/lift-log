import type { GarminStatus } from './types';

export type FreshKind = 'none' | 'fresh' | 'stale' | 'failed';
export const STALE_HOURS = 36;

function ago(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 2) return 'just now';
  if (m < 90) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

/** What the freshness line says. Computed from the exporter's own timestamps, never trusting a status that could not be written. */
export function freshness(status: GarminStatus | null, now = Date.now()): { kind: FreshKind; text: string } {
  if (!status || (!status.lastOk && !status.lastError)) return { kind: 'none', text: 'The Garmin exporter hasn’t reported yet.' };
  const ok = status.lastOk ? Date.parse(status.lastOk) : NaN;
  const run = status.lastRun ? Date.parse(status.lastRun) : NaN;
  if (status.lastError && (isNaN(ok) || (!isNaN(run) && run > ok)))
    return { kind: 'failed', text: 'The last Garmin sync failed – showing older data.' };
  if (isNaN(ok)) return { kind: 'none', text: 'The Garmin exporter hasn’t reported yet.' };
  const age = now - ok;
  if (age > STALE_HOURS * 3600e3) return { kind: 'stale', text: `Garmin data is out of date (last update ${ago(age)}). Is the exporter running?` };
  return { kind: 'fresh', text: `Garmin data updated ${ago(age)}` };
}
