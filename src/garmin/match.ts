/* Which logged workout (if any) a Garmin STRENGTH activity belongs to. Pure and deterministic: no clock, storage or React.
   Phase 2a only DISPLAYS the result (nothing is written). Only strength activities ever match; runs etc. are 'other'. */
import type { GarminActivity } from './types';

export const STRENGTH_TYPES: readonly string[] = ['strength_training'];
export const isStrength = (a: GarminActivity) => a.type != null && STRENGTH_TYPES.includes(a.type);

export interface MatchSession {
  id: string; date: string; created?: number; garminId?: string;
  /** activity ids the user unlinked from this session: never linked to it automatically again */
  garminSkip?: readonly string[];
  /** false when the session has no logged set (only used by planAutoLinks; absent = true) */
  hasSets?: boolean;
}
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
      if (cands[0].garminSkip?.includes(acts[0].id)) { out.activities.set(acts[0].id, { kind: 'placeholder' }); continue; }   // the user unlinked this pair: never re-pair it by itself
      out.activities.set(acts[0].id, { kind: 'single', sessionId: cands[0].id });
      out.sessions.set(cands[0].id, { activityId: acts[0].id, dateMismatch: false, byDate: true });
    } else for (const a of acts) out.activities.set(a.id, { kind: 'ambiguous', candidates: cands.length });
  }
  return out;
}

export interface AutoLinkPlan {
  /** write `garminId` = activityId onto this session */
  link: { sessionId: string; activityId: string }[];
  /** remove the link from these sessions: their date no longer matches the activity's (no "skip" note, so they can re-match) */
  drop: string[];
}

/** What to write so the data matches what History already shows. Only the unambiguous case is ever linked: exactly one unlinked
 *  strength activity and exactly one unlinked logged workout (with at least one set) on that date, and the user has not
 *  unlinked that pair before. Anything unclear (2+ workouts, 2+ activities) is left for the user to choose. Pure and idempotent:
 *  applying the plan and planning again gives an empty plan. */
export function planAutoLinks(sessions: readonly MatchSession[], activities: readonly GarminActivity[]): AutoLinkPlan {
  const m = matchActivities(sessions, activities);
  const hasSets = new Map(sessions.map(s => [s.id, s.hasSets !== false]));
  const plan: AutoLinkPlan = { link: [], drop: [] };
  for (const [activityId, st] of m.activities) {
    if (st.kind === 'single' && hasSets.get(st.sessionId)) plan.link.push({ sessionId: st.sessionId, activityId });
    if (st.kind === 'linked' && st.dateMismatch) plan.drop.push(st.sessionId);
  }
  plan.link.sort((a, b) => (a.sessionId < b.sessionId ? -1 : a.sessionId > b.sessionId ? 1 : 0));
  plan.drop.sort();
  return plan;
}
