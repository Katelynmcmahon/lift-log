/* The History list model: the user's own sessions plus Garmin activities, newest first. Pure. Garmin rows are DERIVED here and
   are never part of db.sessions, so PRs, exercise graphs and workout counts can't change. */
import type { GarminActivity } from './types';
import { matchActivities, type MatchSession } from './match';

export type HistoryRow<S extends MatchSession> =
  | { kind: 'session'; key: string; session: S; garmin?: GarminActivity; dateMismatch?: boolean; byDate?: boolean }
  | { kind: 'strength'; key: string; activity: GarminActivity; note?: string; choices: S[] }   // choices: this day's unlinked logged workouts (for "Link to…")
  | { kind: 'other'; key: string; activity: GarminActivity };

const byStartDesc = (a: GarminActivity, b: GarminActivity) =>
  (a.start === null) !== (b.start === null) ? (a.start === null ? 1 : -1)
    : (b.start ?? '').localeCompare(a.start ?? '') || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** `sessions` must already be in display order for a day (newest first), as HistoryTab passes them. */
export function buildHistoryRows<S extends MatchSession>(sessions: readonly S[], activities: readonly GarminActivity[]): HistoryRow<S>[] {
  const m = matchActivities(sessions, activities);
  const actById = new Map(activities.map(a => [a.id, a]));
  const byDate = new Map<string, { s: HistoryRow<S>[]; a: GarminActivity[] }>();
  const day = (d: string) => { let e = byDate.get(d); if (!e) byDate.set(d, e = { s: [], a: [] }); return e; };

  for (const s of sessions) {
    const link = m.sessions.get(s.id);
    day(s.date).s.push({ kind: 'session', key: 's:' + s.id, session: s, ...(link ? { garmin: actById.get(link.activityId), dateMismatch: link.dateMismatch, byDate: link.byDate } : {}) });
  }
  for (const a of activities) {
    const st = m.activities.get(a.id);
    if (st && (st.kind === 'linked' || st.kind === 'single')) continue;      // merged into its session row
    day(a.date).a.push(a);
  }
  const rows: HistoryRow<S>[] = [];
  for (const d of [...byDate.keys()].sort().reverse()) {
    const e = byDate.get(d)!;
    rows.push(...e.s);
    for (const a of [...e.a].sort(byStartDesc)) {
      const st = m.activities.get(a.id);
      const choices = sessions.filter(x => x.date === d && !x.garminId);
      if (st?.kind === 'placeholder') rows.push({ kind: 'strength', key: 'a:' + a.id, activity: a, choices });
      else if (st?.kind === 'ambiguous') rows.push({ kind: 'strength', key: 'a:' + a.id, activity: a, choices,
        note: st.candidates === 1 ? 'Several Garmin strength workouts that day – can’t tell which one is your logged workout'
          : `${st.candidates} logged workouts that day – can’t tell which` });
      else rows.push({ kind: 'other', key: 'a:' + a.id, activity: a });
    }
  }
  return rows;
}
