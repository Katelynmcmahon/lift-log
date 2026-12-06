/* In-memory Garmin data (read-only mirror of the exporter's documents) + a local cache so the Health tab works offline.
   The app never writes Garmin documents; the Firestore rules forbid it. */
import { useSyncExternalStore } from 'react';
import type { GarminData, GarminDays, GarminStatus } from './types';
import { cleanGarminMonth, cleanGarminStatus } from './validate';
import { syntheticData } from './synthetic';

export interface GarminChange { id: string; data?: unknown }
/** The slice of the sync engine this module needs (a fake in tests). */
export interface GarminEngine {
  subscribe(f: () => void): () => void;
  getSnapshot(): { enabled: boolean; authReady: boolean; uid: string | null };
  /** Starts a read-only listener on the signed-in user's Garmin documents; null if unavailable. */
  listenGarmin(onChanges: (c: GarminChange[]) => void, onError: (e: unknown) => void): (() => void) | null;
}
export interface GarminIO { load(key: string): string | null; save(key: string, v: string): void; del(key: string): void; key: string }

const EMPTY: GarminData = { days: {}, status: null, loaded: false, synthetic: false, error: '' };
let data: GarminData = EMPTY;
let months: Record<string, GarminDays> = {};
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());

export const getGarmin = () => data;
export const subscribeGarmin = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useGarmin = (): GarminData => useSyncExternalStore(subscribeGarmin, getGarmin);

function rebuild(patch: Partial<GarminData> = {}) {
  const days: GarminDays = {};
  for (const m of Object.keys(months).sort()) Object.assign(days, months[m]);
  data = { ...data, days, ...patch };
  emit();
}
/** Test/dev hook: replace everything. */
export function setGarminForTest(d: Partial<GarminData> | null) {
  months = {};
  data = d ? { ...EMPTY, loaded: true, ...d } : EMPTY;
  emit();
}

interface Cache { uid: string; months: Record<string, GarminDays>; status: GarminStatus | null }

export function connectGarmin(engine: GarminEngine, io: GarminIO) {
  let unlisten: (() => void) | null = null, curUid: string | null | undefined, cacheUid: string | null = null, saveTimer: ReturnType<typeof setTimeout> | undefined, cachedStatus: GarminStatus | null = null;

  if (!engine.getSnapshot().enabled) { data = syntheticData(); months = {}; return () => {}; }   // preview/dev: sample data only

  // 1) cache first, so the tab works offline right at launch
  try {
    const c = JSON.parse(io.load(io.key) ?? 'null') as Cache | null;
    if (c && typeof c.uid === 'string' && c.months && typeof c.months === 'object') {
      const m: Record<string, GarminDays> = {};
      for (const [id, doc] of Object.entries(c.months)) { const d = cleanGarminMonth(id, { days: doc }); if (d) m[id] = d; }
      months = m; cacheUid = c.uid; cachedStatus = cleanGarminStatus(c.status);   // kept aside: shown only once sign-in confirms it is THIS account
    }
  } catch { /* corrupt cache: ignore */ }

  const persist = () => {
    clearTimeout(saveTimer);
    const uid = curUid;
    if (!uid) return;
    const body = JSON.stringify({ uid, months, status: data.status } satisfies Cache);   // snapshot NOW, for THIS account
    saveTimer = setTimeout(() => { if (curUid === uid) io.save(io.key, body); }, 50);
  };
  const apply = (changes: GarminChange[]) => {
    let status = data.status;
    for (const ch of changes) {
      if (ch.id === '_status') { status = ch.data === undefined ? null : cleanGarminStatus(ch.data); continue; }
      if (ch.data === undefined) { delete months[ch.id]; continue; }
      const d = cleanGarminMonth(ch.id, ch.data);
      if (d) months[ch.id] = d;
    }
    rebuild({ status, loaded: true, error: '' });
    persist();
  };
  const fail = (e: unknown) => {
    const code = String((e as { code?: string })?.code ?? '');
    if (code.includes('unavailable') || code.includes('network')) {             // offline: keep showing the cache
      if (!data.loaded) rebuild({ loaded: true, error: 'You’re offline and there’s no saved Garmin data on this device yet.' });
      return;
    }
    rebuild({ loaded: true, error: code.includes('permission-denied')
      ? 'Garmin data can’t be read yet – the updated Firestore rules haven’t been published.' : 'Couldn’t load Garmin data.' });
  };

  const onAuth = () => {
    const s = engine.getSnapshot();
    if (!s.authReady || s.uid === curUid) return;
    unlisten?.(); unlisten = null; curUid = s.uid;
    clearTimeout(saveTimer);                                                    // a pending save belongs to the previous account
    if (!s.uid) {                                                               // signed out: forget the health data on this device
      months = {}; io.del(io.key); cacheUid = null; data = { ...EMPTY, loaded: true }; emit(); return;
    }
    if (cacheUid && cacheUid !== s.uid) { months = {}; io.del(io.key); data = EMPTY; cachedStatus = null; }
    else if (cacheUid) rebuild({ status: cachedStatus, loaded: true });          // same account: show what was saved, right away (works offline)
    cacheUid = s.uid;
    unlisten = engine.listenGarmin(apply, fail);
    if (!unlisten) rebuild({ loaded: true });
  };
  const off = engine.subscribe(onAuth);
  onAuth();
  return () => { off(); unlisten?.(); clearTimeout(saveTimer); };
}
