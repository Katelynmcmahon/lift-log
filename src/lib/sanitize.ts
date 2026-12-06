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
/** The "don't auto-link these activities" list: valid ids only, no duplicates, the newest 20 kept. */
export const cSkip = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.map(cId).filter((x): x is string => x !== null))].slice(-20) : [];
const finite = (v: unknown): v is number => typeof v === 'number' && isFinite(v);

/* Unknown fields. A newer app version may add fields this version has never heard of. The validator rebuilds every
   record, so without this an older device would silently erase them the next time it edits or re-pushes the record.
   We keep top-level unknown fields, but only small, plain, JSON-safe values under tame names (no __proto__ etc.). */
const EXTRA_KEY_RE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const BANNED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_EXTRAS = 20, MAX_EXTRA_CHARS = 2000;
const KNOWN: Record<Coll, Set<string>> = {
  exercises: new Set(['id', 'updatedAt', 'name', 'unit', 'label', 'archived']),
  workouts: new Set(['id', 'updatedAt', 'name', 'items']),
  sessions: new Set(['id', 'updatedAt', 'workoutId', 'name', 'date', 'created', 'garminId', 'garminSkip', 'entries'])
};
function jsonSafe(v: unknown, depth = 0): boolean {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return true;
  if (typeof v === 'number') return isFinite(v);
  if (depth >= 4) return false;
  if (Array.isArray(v)) return v.length <= 100 && v.every(x => !Array.isArray(x) && jsonSafe(x, depth + 1));   // Firestore rejects arrays directly inside arrays
  if (isObj(v)) {
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return false;
    const ks = Object.keys(v);
    return ks.length <= 50 && ks.every(k => EXTRA_KEY_RE.test(k) && !BANNED_KEYS.has(k) && jsonSafe(v[k], depth + 1));   // same tame names as top level (Firestore also rejects empty and __x__ keys)
  }
  return false;
}
function keepUnknown(coll: Coll, r: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let n = 0;
  for (const k of Object.keys(r).sort()) {
    if (KNOWN[coll].has(k) || BANNED_KEYS.has(k) || !EXTRA_KEY_RE.test(k)) continue;
    const v = r[k];
    if (v === undefined || !jsonSafe(v)) continue;
    let size = 0;
    try { size = JSON.stringify(v).length; } catch { continue; }
    if (size > MAX_EXTRA_CHARS || n >= MAX_EXTRAS) continue;
    Object.defineProperty(out, k, { value: v, enumerable: true, writable: true, configurable: true }); n++;
  }
  return out;
}

export function cleanRecord<C extends Coll>(coll: C, r: unknown, idOverride?: string): RecordOf<C> | null {
  if (!isObj(r)) return null;
  const id = cId(idOverride !== undefined ? idOverride : r.id);
  if (!id) return null;
  const updatedAt = finite(r.updatedAt) ? { updatedAt: r.updatedAt } : {};
  const extra = KNOWN[coll] ? keepUnknown(coll, r) : {};   // spread FIRST so a known field can never be overridden by it
  if (coll === 'exercises') {
    const unit = r.unit === 'bw' || r.unit === 'other' ? r.unit : 'kg';
    const out: Exercise = {
      ...extra, id, ...updatedAt,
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
    const out: Routine = { ...extra, id, ...updatedAt, name: cStr(r.name, 100).trim() || 'Workout', items };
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
      ...extra, id, ...updatedAt, workoutId: cId(r.workoutId), name: cStr(r.name, 100).trim() || 'Workout', date,
      ...(created != null ? { created } : {}),
      ...(cId(r.garminId) ? { garminId: cId(r.garminId)! } : {}),   // kept only when it is a valid id string
      ...(cSkip(r.garminSkip).length ? { garminSkip: cSkip(r.garminSkip) } : {}),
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
