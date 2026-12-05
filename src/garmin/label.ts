/* Text for Garmin activities. Names are never exported (they can contain place names), so everything here comes from the TYPE key. */
import type { GarminActivity } from './types';

const KNOWN = new Map([['running', 'Run'], ['strength_training', 'Strength'], ['tennis_v2', 'Tennis'], ['breathwork', 'Breathwork']]);

/** Friendly label for a type key. Unknown keys are humanised; the result is plain a-z0-9 text (safe to render). */
export function activityLabel(type: string | null | undefined): string {
  if (!type) return 'Activity';
  const known = KNOWN.get(type);
  if (known) return known;
  const words = type.toLowerCase().replace(/_v\d+$/, '').replace(/_/g, ' ').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  const label = words.map(w => w[0].toUpperCase() + w.slice(1)).join(' ').slice(0, 24).trim();
  return label || 'Activity';
}

const dur = (sec: number) => {
  const m = Math.max(1, Math.round(sec / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
};
const dist = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);

/** "19:35 · 48 min · avg HR 89 · max 137 · 123 kcal". Zero/missing values are left out (the watch reports 0 distance for lifting). */
export function activityLine(a: GarminActivity): string {
  const parts: string[] = [];
  if (a.start) parts.push(a.start);
  if (a.durationSec) parts.push(dur(a.durationSec));
  if (a.distanceM) parts.push(dist(a.distanceM));
  if (a.avgHr) parts.push(`avg HR ${Math.round(a.avgHr)}`);
  if (a.maxHr) parts.push(`max ${Math.round(a.maxHr)}`);
  if (a.calories) parts.push(`${Math.round(a.calories)} kcal`);
  return parts.length ? parts.join(' · ') : 'No details';
}
