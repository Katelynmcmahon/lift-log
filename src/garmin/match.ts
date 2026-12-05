/* Which logged workout (if any) a Garmin STRENGTH activity belongs to. Pure and deterministic: no clock, storage or React.
   Phase 2a only DISPLAYS the result (nothing is written). Only strength activities ever match; runs etc. are 'other'. */
import type { GarminActivity } from './types';

export const STRENGTH_TYPES: readonly string[] = ['strength_training'];
export const isStrength = (a: GarminActivity) => a.type != null && STRENGTH_TYPES.includes(a.type);

export interface MatchSession { id: string; date: string; created?: number; garminId?: string }
export type ActivityState =
  | { kind: 'other' }
  | { kind: 'linked'; sessionId: string; dateMismatch: boolean }   // an explicit garminId points here
  | { kind: 'single'; sessionId: string }                           // display-only: exactly one candidate that day
  | { kind: 'placeholder' }                                         // no logged workout that day
  | { kind: 'ambiguous'; candidates: number };                      // can't tell which
export interface MatchResult {
  activities: Map<string, ActivityState>;
  /** session id -> the activity shown on it (linked or single) */
  sessions: Map<string, { activityId: string; dateMismatch: boolean; byDate: boolean }>;
}

const bySession = (a: MatchSession, b: MatchSession) => (a.created ?? 0) - (b.created ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const byActivity = (a: GarminActivity, b: GarminActivity) =>
  (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) || (a.start ?? '99:99').localeCompare(b.start ?? '99:99') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function matchActivities(sessionsIn: readonly MatchSession[], activitiesIn: readonly GarminActivity[]): MatchResult {
  const sessions = [...sessionsIn].sort(bySession), activities = [...activitiesIn].sort(byActivity);
  const out: MatchResult = { activities: new Map(), sessions: new Map() };
  const strength = activities.filter(isStrength);
  for (const a of activities) if (!isStrength(a)) out.activities.set(a.id, { kind: 'other' });

  // explicit links first: earliest-created claimant wins; others stay plain sessions
  const claimed = new Map<string, MatchSession[]>();
  for (const s of sessions) if (s.garminId) claimed.set(s.garminId, [...(claimed.get(s.garminId) ?? []), s]);
  const unlinked: GarminActivity[] = [];
  for (const a of strength) {
    const winner = claimed.get(a.id)?.[0];
    if (winner) {
      const dateMismatch = winner.date !== a.date;
      out.activities.set(a.id, { kind: 'linked', sessionId: winner.id, dateMismatch });
      out.sessions.set(winner.id, { activityId: a.id, dateMismatch, byDate: false });
    } else unlinked.push(a);
  }

  // candidates: sessions with no garminId at all (a dangling garminId still counts as a claim, so it is never a candidate)
  const candidates = new Map<string, MatchSession[]>();
  for (const s of sessions) if (!s.garminId) candidates.set(s.date, [...(candidates.get(s.date) ?? []), s]);
  const perDay = new Map<string, GarminActivity[]>();
  for (const a of unlinked) perDay.set(a.date, [...(perDay.get(a.date) ?? []), a]);
  for (const [date, acts] of perDay) {
    const cands = candidates.get(date) ?? [];
    if (!cands.length) { for (const a of acts) out.activities.set(a.id, { kind: 'placeholder' }); continue; }
    if (acts.length === 1 && cands.length === 1) {
      out.activities.set(acts[0].id, { kind: 'single', sessionId: cands[0].id });
      out.sessions.set(cands[0].id, { activityId: acts[0].id, dateMismatch: false, byDate: true });
    } else for (const a of acts) out.activities.set(a.id, { kind: 'ambiguous', candidates: cands.length });
  }
  return out;
}
