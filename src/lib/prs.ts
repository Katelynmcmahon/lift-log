/* Personal records.
   kg exercises: heaviest weight. Bodyweight: most reps in a set. Custom units: no PRs.
   A PR must strictly beat every earlier log of that exercise; the first-ever log is never a PR.
   Computed on the fly from the logs (nothing stored or synced), so edits, deletes and back-dated logs stay correct. */
import type { Db, DraftEntry, DraftSession, Exercise, SetRec, Session } from './types';
import { num } from './format';

export const sessionsAsc = (db: Db): Session[] =>
  [...db.sessions].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.created || 0) - (b.created || 0)));
export const exById = (db: Db, id: string) => db.exercises.find(e => e.id === id);

export function topValue(ex: Exercise, sets: SetRec[]): number | null {
  const vals = (ex.unit === 'bw' ? sets.map(s => s.reps) : sets.map(s => s.weight)).filter((x): x is number => x != null);
  return vals.length ? Math.max(...vals) : null;
}

export function lastPerf(db: Db, exId: string, excludeId?: string | null) {
  const list = sessionsAsc(db).filter(s => s.id !== excludeId).reverse();
  for (const s of list) {
    const e = s.entries.find(x => x.exId === exId);
    if (e && e.sets.length) return { date: s.date, sets: e.sets };
  }
  return null;
}

/** sessionId -> set of exercise ids where that session set a PR. */
export function computePRs(db: Db): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>(), best: Record<string, number> = {};
  for (const s of sessionsAsc(db)) {
    for (const id of new Set(s.entries.map(e => e.exId))) {
      const ex = exById(db, id);
      if (!ex || ex.unit === 'other') continue;
      const v = topValue(ex, s.entries.filter(e => e.exId === id).flatMap(e => e.sets));
      if (v == null) continue;
      if (best[id] != null && v > best[id]) { if (!out.has(s.id)) out.set(s.id, new Set()); out.get(s.id)!.add(id); }
      if (best[id] == null || v > best[id]) best[id] = v;
    }
  }
  return out;
}

export function priorBest(db: Db, ex: Exercise, date: string, excludeId: string | null, created?: number): number | null {
  let m: number | null = null;
  for (const s of sessionsAsc(db)) {
    if (s.id === excludeId) continue;
    if (!(s.date < date || (s.date === date && (s.created || 0) < (created || Infinity)))) continue;
    for (const e of s.entries) if (e.exId === ex.id) { const v = topValue(ex, e.sets); if (v != null && (m == null || v > m)) m = v; }
  }
  return m;
}

/** Live check while logging: does a ticked set in this entry beat the previous best? */
export function livePR(db: Db, en: DraftEntry, sess: DraftSession) {
  const ex = exById(db, en.exId);
  if (!ex || ex.unit === 'other') return null;
  let best: number | null = null, idx = -1;
  en.sets.forEach((st, j) => {
    if (!st.done) return;
    const v = num(ex.unit === 'bw' ? st.reps : st.weight);
    if (v != null && (best == null || v > best)) { best = v; idx = j; }
  });
  if (best == null) return null;
  const prior = priorBest(db, ex, sess.date, sess.id, sess.created);
  return prior != null && best > prior ? { idx, value: best as number, prev: prior } : null;
}
