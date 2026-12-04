/* Validation: never let one bad record break the app. Applied on load, import, incoming sync and the saved draft. */
import type { Coll, Db, Exercise, RecordOf, Routine, Session } from './types';

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export const cStr = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
export function cNum(v: unknown): number | null {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') { const n = Number(v.replace(',', '.')); return isFinite(n) ? n : null; }
  return null;
}
export const cId = (v: unknown): string | null => (typeof v === 'string' && ID_RE.test(v) ? v : null);
export function cDate(s: unknown): string | null {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number), t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d ? s : null;
}
const finite = (v: unknown): v is number => typeof v === 'number' && isFinite(v);

export function cleanRecord<C extends Coll>(coll: C, r: unknown, idOverride?: string): RecordOf<C> | null {
  if (!isObj(r)) return null;
  const id = cId(idOverride !== undefined ? idOverride : r.id);
  if (!id) return null;
  const updatedAt = finite(r.updatedAt) ? { updatedAt: r.updatedAt } : {};
  if (coll === 'exercises') {
    const unit = r.unit === 'bw' || r.unit === 'other' ? r.unit : 'kg';
    const out: Exercise = {
      id, ...updatedAt,
      name: cStr(r.name, 100).trim() || 'Unnamed exercise', unit,
      label: unit === 'other' ? cStr(r.label, 30) : '',
      ...(r.archived === true ? { archived: true as const } : {})
    };
    return out as RecordOf<C>;
  }
  if (coll === 'workouts') {
    const items = (Array.isArray(r.items) ? r.items : []).slice(0, 100).flatMap(i => {
      const exId = isObj(i) ? cId(i.exId) : null;
      if (!exId || !isObj(i)) return [];
      return [{
        exId,
        sets: Math.min(99, Math.max(1, parseInt(String(i.sets)) || 3)),
        reps: Math.min(999, Math.max(1, parseInt(String(i.reps)) || 10))
      }];
    });
    const out: Routine = { id, ...updatedAt, name: cStr(r.name, 100).trim() || 'Workout', items };
    return out as RecordOf<C>;
  }
  if (coll === 'sessions') {
    const created = finite(r.created) ? r.created : null;
    let date = cDate(r.date);
    if (!date && created != null) {
      const d = new Date(created);
      if (isFinite(d.getTime())) date = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    if (!date) return null;
    const entries = (Array.isArray(r.entries) ? r.entries : []).slice(0, 100).flatMap(e => {
      const exId = isObj(e) ? cId(e.exId) : null;
      if (!exId || !isObj(e)) return [];
      const sets = (Array.isArray(e.sets) ? e.sets : []).slice(0, 200).filter(isObj)
        .map(x => ({ reps: cNum(x.reps), weight: cNum(x.weight) }));
      return [{ exId, sets }];
    });
    const out: Session = {
      id, ...updatedAt, workoutId: cId(r.workoutId), name: cStr(r.name, 100).trim() || 'Workout', date,
      ...(created != null ? { created } : {}),
      ...(cId(r.garminId) ? { garminId: cId(r.garminId)! } : {}),   // kept only when it is a valid id string
      entries
    };
    return out as RecordOf<C>;
  }
  return null;
}

/** Returns the cleaned database plus how many records were dropped, or null if `d` isn't a Lift Log export. */
export function cleanDb(d: unknown): { db: Db; dropped: number } | null {
  if (!isObj(d) || !Array.isArray(d.exercises) || !Array.isArray(d.workouts) || !Array.isArray(d.sessions)) return null;
  let dropped = 0;
  const clean = <C extends Coll>(coll: C, list: unknown[]): RecordOf<C>[] => {
    const seen = new Set<string>(), out: RecordOf<C>[] = [];
    for (const r of list) {
      const x = cleanRecord(coll, r);
      if (!x || seen.has(x.id)) { dropped++; continue; }
      seen.add(x.id); out.push(x);
    }
    return out;
  };
  return { db: { v: 1, exercises: clean('exercises', d.exercises), workouts: clean('workouts', d.workouts), sessions: clean('sessions', d.sessions) }, dropped };
}
