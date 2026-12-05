import type { Db, Exercise, Routine, Session, Unit } from './types';
import { getDb, commit } from './store';
import { uid } from './format';

export function addExercise(name: string, unit: Unit, label: string): Exercise {
  const ex: Exercise = { id: uid(), name, unit, label: unit === 'other' ? label : '' };
  const db = getDb();
  commit({ ...db, exercises: [...db.exercises, ex] });
  return ex;
}
export function updateExercise(id: string, patch: Partial<Pick<Exercise, 'name' | 'unit' | 'label'>>) {
  const db = getDb();
  return commit({ ...db, exercises: db.exercises.map(e => (e.id === id ? { ...e, ...patch, label: (patch.unit ?? e.unit) === 'other' ? (patch.label ?? e.label) : '' } : e)) });
}
export function setArchived(id: string, archived: boolean) {
  const db = getDb();
  return commit({
    ...db,
    exercises: db.exercises.map(e => {
      if (e.id !== id) return e;
      const { archived: _drop, ...rest } = e; void _drop;
      return archived ? { ...rest, archived: true as const } : rest;
    })
  });
}
export function deleteExercisePermanently(id: string) {
  const db = getDb();
  const sessions = db.sessions.map(s => ({ ...s, entries: s.entries.filter(e => e.exId !== id) })).filter(s => s.entries.length);
  return commit({
    ...db, exercises: db.exercises.filter(e => e.id !== id),
    workouts: db.workouts.map(w => ({ ...w, items: w.items.filter(i => i.exId !== id) })), sessions
  });
}
export function upsertRoutine(r: Routine) {
  const db = getDb();
  const exists = db.workouts.some(w => w.id === r.id);
  return commit({ ...db, workouts: exists ? db.workouts.map(w => (w.id === r.id ? { ...w, ...r } : w)) : [...db.workouts, r] });
}
export const deleteRoutine = (id: string) => { const db = getDb(); return commit({ ...db, workouts: db.workouts.filter(w => w.id !== id) }); };
export function upsertSession(s: Session) {
  const db = getDb();
  const exists = db.sessions.some(x => x.id === s.id);
  return commit({ ...db, sessions: exists ? db.sessions.map(x => (x.id === s.id ? s : x)) : [...db.sessions, s] });
}
export const deleteSession = (id: string) => { const db = getDb(); return commit({ ...db, sessions: db.sessions.filter(s => s.id !== id) }); };
export const replaceAll = (next: Db) => commit(next);

/* Garmin links. The only writes the Garmin feature ever makes: they set or clear `garminId` (and the "unlinked" note) on a session
   and never touch its exercises, sets or weights. */
const patchSessions = (fn: (s: Session) => Session | null) => {
  const db = getDb();
  let changed = false;
  const sessions = db.sessions.map(s => { const n = fn(s); if (n && n !== s) { changed = true; return n; } return s; });
  return changed ? commit({ ...db, sessions }) : true;
};
const withoutLink = (s: Session): Session => { const { garminId: _g, ...rest } = s; void _g; return rest; };
const withoutSkip = (s: Session, activityId: string): Session => {
  const left = (s.garminSkip ?? []).filter(x => x !== activityId);
  const { garminSkip: _k, ...rest } = s; void _k;
  return left.length ? { ...rest, garminSkip: left } : rest;
};
/** Link a session to a Garmin activity (also clears any earlier "unlinked" note for that pair). */
export const linkSession = (sessionId: string, activityId: string) =>
  patchSessions(s => (s.id !== sessionId || s.garminId === activityId && !s.garminSkip?.includes(activityId) ? null : { ...withoutSkip(s, activityId), garminId: activityId }));
/** The user unlinks: remember the activity so it is never linked to this session again by itself. */
export const unlinkSession = (sessionId: string) =>
  patchSessions(s => {
    if (s.id !== sessionId || !s.garminId) return null;
    const skip = [...new Set([...(s.garminSkip ?? []), s.garminId])].slice(-20);
    return { ...withoutLink(s), garminSkip: skip };
  });
/** Apply a plan from planAutoLinks in ONE commit. Skips anything that changed since it was planned. */
export function applyAutoLinks(plan: { link: { sessionId: string; activityId: string }[]; drop: string[] }) {
  const link = new Map(plan.link.map(l => [l.sessionId, l.activityId])), drop = new Set(plan.drop);
  return patchSessions(s => {
    const a = link.get(s.id);
    if (a && !s.garminId) return { ...withoutSkip(s, a), garminId: a };
    if (drop.has(s.id) && s.garminId) return withoutLink(s);
    return null;
  });
}
