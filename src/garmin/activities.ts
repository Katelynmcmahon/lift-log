/* In-memory Garmin ACTIVITIES (read-only mirror of the exporter's garmin_activities documents) + a local cache for offline use.
   Same behaviour as the daily-metrics store, hardened: months live in a Map (document ids are external text), and the debounced
   cache save is bound to the account it was scheduled for, so it can never write one account's data under another. */
import { useSyncExternalStore } from 'react';
import type { ActivityData, GarminActivity } from './types';
import { cleanActivitiesMonth } from './validate';
import { syntheticActivities } from './synthetic';
import type { GarminChange, GarminIO } from './store';

export interface ActivitiesEngine {
  subscribe(f: () => void): () => void;
  getSnapshot(): { enabled: boolean; authReady: boolean; uid: string | null };
  listenGarminActivities(onChanges: (c: GarminChange[]) => void, onError: (e: unknown) => void): (() => void) | null;
}

// Fixed sentences chosen only from the error CODE; error content is never shown or logged.
export const ERR_DENIED = 'Garmin activities can’t be read yet – the updated Firestore rules haven’t been published.';
export const ERR_OTHER = 'Couldn’t load Garmin activities.';

const EMPTY: ActivityData = { activities: [], loaded: false, synthetic: false, error: '' };
let data: ActivityData = EMPTY;
let months = new Map<string, GarminActivity[]>();
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());

export const getActivities = () => data;
export const subscribeActivities = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useGarminActivities = (): ActivityData => useSyncExternalStore(subscribeActivities, getActivities);

function flatten(): GarminActivity[] {
  const byId = new Map<string, GarminActivity>();                          // later month / later position wins
  for (const m of [...months.keys()].sort()) for (const a of months.get(m)!) byId.set(a.id, a);
  return [...byId.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
function rebuild(patch: Partial<ActivityData> = {}) { data = { ...data, activities: flatten(), ...patch }; emit(); }

/** Test/dev hook: replace everything. */
export function setActivitiesForTest(d: Partial<ActivityData> | null) {
  months = new Map();
  data = d ? { ...EMPTY, loaded: true, ...d } : EMPTY;
  emit();
}

interface Cache { uid: string; months: Record<string, GarminActivity[]> }

export function connectActivities(engine: ActivitiesEngine, io: GarminIO) {
  let unlisten: (() => void) | null = null, curUid: string | null | undefined, cacheUid: string | null = null, saveTimer: ReturnType<typeof setTimeout> | undefined;

  if (!engine.getSnapshot().enabled) { data = syntheticActivities(); months = new Map(); return () => {}; }   // preview/dev: sample data only

  // 1) cache first, so History shows activities offline right at launch
  try {
    const c = JSON.parse(io.load(io.key) ?? 'null') as Cache | null;
    if (c && typeof c.uid === 'string' && c.months && typeof c.months === 'object') {
      const m = new Map<string, GarminActivity[]>();
      for (const [id, list] of Object.entries(c.months)) { const a = cleanActivitiesMonth(id, { activities: list }); if (a) m.set(id, a); }
      months = m; cacheUid = c.uid;   // kept aside: shown only once sign-in confirms it is THIS account
    }
  } catch { /* corrupt cache: ignore */ }

  const persist = () => {
    clearTimeout(saveTimer);
    const uid = curUid;
    if (!uid) return;
    const body = JSON.stringify({ uid, months: Object.fromEntries(months) } satisfies Cache);   // snapshot NOW, for THIS account
    saveTimer = setTimeout(() => { if (curUid === uid) io.save(io.key, body); }, 50);
  };
  const apply = (changes: GarminChange[]) => {
    for (const ch of changes) {
      if (ch.data === undefined) { months.delete(ch.id); continue; }
      const list = cleanActivitiesMonth(ch.id, ch.data);
      if (list) months.set(ch.id, list);
    }
    rebuild({ loaded: true, error: '' });
    persist();
  };
  const fail = (e: unknown) => {
    const code = String((e as { code?: string })?.code ?? '');
    if (code.includes('unavailable') || code.includes('network')) {            // offline: keep showing the cache
      if (!data.loaded) rebuild({ loaded: true });
      return;
    }
    rebuild({ loaded: true, error: code.includes('permission-denied') ? ERR_DENIED : ERR_OTHER });
  };

  const onAuth = () => {
    const s = engine.getSnapshot();
    if (!s.authReady || s.uid === curUid) return;
    unlisten?.(); unlisten = null; curUid = s.uid;
    clearTimeout(saveTimer);                                                    // a pending save belongs to the previous account
    if (!s.uid) {                                                               // signed out: forget the activities on this device
      months = new Map(); io.del(io.key); cacheUid = null; data = { ...EMPTY, loaded: true }; emit(); return;
    }
    if (cacheUid && cacheUid !== s.uid) { months = new Map(); io.del(io.key); data = EMPTY; emit(); }
    else if (cacheUid) rebuild({ loaded: true });                               // same account: show what was saved, right away (works offline)
    cacheUid = s.uid;
    unlisten = engine.listenGarminActivities(apply, fail);
    if (!unlisten) rebuild({ loaded: true });
  };
  const off = engine.subscribe(onAuth);
  onAuth();
  return () => { off(); unlisten?.(); clearTimeout(saveTimer); };
}
