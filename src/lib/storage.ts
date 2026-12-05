/* localStorage access. Key names are the same as the original app so existing data is picked up as-is.
   A preview build sets VITE_STORAGE_NS=".preview" so it can never touch your real data. */
import type { Db, DraftSession } from './types';
import { cleanDb, cDate, cId, cStr, cSkip } from './sanitize';
import { today } from './format';

const NS = (import.meta.env.VITE_STORAGE_NS as string | undefined) ?? '';
export const KEY = `liftlog${NS}.v1`;
export const DRAFT_KEY = `liftlog${NS}.draft.v1`;
export const EXPORTED_KEY = `liftlog${NS}.lastExport`;
export const PUSHED_KEY = `liftlog${NS}.pushed.v1`;
export const GARMIN_KEY = `liftlog${NS}.garmin.v1`;
export const GARMIN_ACT_KEY = `liftlog${NS}.garminact.v1`;

export const lsGet = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } };
export const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* storage full or blocked */ } };
export const lsDel = (k: string) => { try { localStorage.removeItem(k); } catch { /* ignore */ } };

export const emptyDb = (): Db => ({ v: 1, exercises: [], workouts: [], sessions: [] });

export function loadDb(): Db {
  try { const r = cleanDb(JSON.parse(lsGet(KEY) ?? 'null')); if (r) return r.db; } catch { /* corrupt JSON: start empty */ }
  return emptyDb();
}
export function persistDb(db: Db): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(db)); return true; }
  catch { alert('Could not save data! Storage may be full or blocked. Export a backup now.'); return false; }
}

/* unfinished workout (local only, never synced) */
export function readDraft(): DraftSession | null {
  try {
    const d: unknown = JSON.parse(lsGet(DRAFT_KEY) ?? 'null');
    if (!d || typeof d !== 'object' || !Array.isArray((d as DraftSession).entries)) return null;
    const x = d as Record<string, unknown> & { entries: unknown[] };
    const val = (v: unknown) => (typeof v === 'number' || typeof v === 'string' ? String(v) : '');
    const entries = x.entries.flatMap(e => {
      const rec = e as { exId?: unknown; sets?: unknown } | null;
      const exId = rec ? cId(rec.exId) : null;
      if (!exId || !rec) return [];
      const sets = (Array.isArray(rec.sets) ? rec.sets : []).filter(s => s && typeof s === 'object')
        .map(s => { const q = s as Record<string, unknown>; return { reps: val(q.reps), weight: val(q.weight), done: q.done === true }; });
      return [{ exId, sets }];
    });
    const garminId = cId(x.garminId);
    const garminSkip = cSkip(x.garminSkip);
    return { id: null, workoutId: cId(x.workoutId), name: cStr(x.name, 100), date: cDate(x.date) || today(), entries, ...(garminId ? { garminId } : {}), ...(garminSkip.length ? { garminSkip } : {}) };
  } catch { return null; }
}
export const writeDraft = (s: DraftSession) => { if (!s.id) lsSet(DRAFT_KEY, JSON.stringify(s)); };
export const clearDraft = () => lsDel(DRAFT_KEY);
