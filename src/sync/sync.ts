/* Cloud sync engine. Local-first: the in-memory/localStorage copy is what the app uses; this mirrors it to
   users/{uid}/{exercises|workouts|sessions}/{id} when signed in and pulls changes from other devices.
   The backend (Firebase, or a fake in tests) is injected. */
import type { AnyRecord, Coll, Db } from '../lib/types';
import { cleanRecord } from '../lib/sanitize';

export const COLLS: Coll[] = ['exercises', 'workouts', 'sessions'];

export interface SyncUser { uid: string; email: string | null }
export interface RemoteChange { type: 'added' | 'modified' | 'removed'; id: string; data?: unknown; pendingWrites: boolean }
export interface Backend {
  onAuth(cb: (u: SyncUser | null) => void): void;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  resetPassword(email: string): Promise<void>;
  listen(uid: string, coll: Coll, onChanges: (c: RemoteChange[]) => void, onError: (e: unknown) => void): () => void;
  write(uid: string, coll: Coll, id: string, data: object): Promise<void>;
  remove(uid: string, coll: Coll, id: string): Promise<void>;
  /** Read-only listener on users/{uid}/garmin (written only by the exporter). Called once per snapshot, even when empty. */
  listenGarmin?(uid: string, onChanges: (c: Array<{ id: string; data?: unknown }>) => void, onError: (e: unknown) => void): () => void;
  /** Read-only listener on users/{uid}/garmin_activities (written only by the exporter). */
  listenGarminActivities?(uid: string, onChanges: (c: Array<{ id: string; data?: unknown }>) => void, onError: (e: unknown) => void): () => void;
}
export interface SyncIO {
  getDb(): Db;
  applyRemote(db: Db): void;          // store + persist a cloud-originated change
  persist(): void;                    // persist after stamping updatedAt in place
  load(key: string): string | null;
  save(key: string, value: string): void;
  pushedKey: string;
}
export interface SyncSnapshot { enabled: boolean; authReady: boolean; email: string | null; uid: string | null; signedIn: boolean; status: string;
  /** true once the first pull of every collection has arrived (so local data is no older than the cloud's) */
  ready: boolean }

type Pushed = { uid: string | null; m: Record<Coll, Record<string, string>> };
const emptyMaps = () => ({ exercises: {}, workouts: {}, sessions: {} }) as Pushed['m'];

const ERR: Record<string, string> = {
  'auth/invalid-credential': 'Wrong email or password.', 'auth/wrong-password': 'Wrong email or password.',
  'auth/user-not-found': 'Wrong email or password.', 'auth/invalid-email': 'That email address doesn’t look right.',
  'auth/email-already-in-use': 'An account with that email already exists – use Sign in.',
  'auth/weak-password': 'Password must be at least 6 characters.',
  'auth/network-request-failed': 'No connection – try again when you’re online.',
  'auth/too-many-requests': 'Too many attempts – wait a bit and try again.',
  'auth/operation-not-allowed': 'Email/password sign-in isn’t enabled in Firebase.',
  'auth/unauthorized-domain': 'This site isn’t in Firebase’s authorized domains.'
};

/** Key-order independent signature; ignores top-level updatedAt. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return '{' + Object.keys(o).filter(k => k !== 'updatedAt' && o[k] !== undefined).sort()
      .map(k => JSON.stringify(k) + ':' + stable(o[k])).join(',') + '}';
  }
  return JSON.stringify(v === undefined ? null : v);
}

export function createSync(backend: Backend | null, io: SyncIO) {
  const subs = new Set<() => void>();
  let user: SyncUser | null = null, authReady = false, unsubs: Array<() => void> = [], ready: Partial<Record<Coll, boolean>> = {};
  let lastError = '', pushTimer: ReturnType<typeof setTimeout> | undefined;
  const inflight: Record<string, string | number> = {};
  let pushed = loadPushed();
  let snapshot: SyncSnapshot = { enabled: !!backend, authReady: false, email: null, uid: null, signedIn: false, status: '', ready: false };

  function loadPushed(): Pushed {
    try { const p = JSON.parse(io.load(io.pushedKey) ?? 'null'); if (p && p.m) return p as Pushed; } catch { /* ignore */ }
    return { uid: null, m: emptyMaps() };
  }
  const savePushed = () => io.save(io.pushedKey, JSON.stringify(pushed));

  function diff() {
    const db = io.getDb(), up: Array<[Coll, AnyRecord]> = [], del: Array<[Coll, string]> = [];
    for (const c of COLLS) {
      const list = db[c] as AnyRecord[], ids = new Set(list.map(r => r.id));
      for (const r of list) if (pushed.m[c][r.id] !== stable(r)) up.push([c, r]);
      for (const id in pushed.m[c]) if (!ids.has(id)) del.push([c, id]);
    }
    return { up, del };
  }
  const pending = () => { const d = diff(); return d.up.length + d.del.length; };

  function statusText(): string {
    if (!user) return '';
    if (lastError) return lastError;
    if (typeof navigator !== 'undefined' && navigator.onLine === false)
      return pending() ? 'Offline – ' + pending() + ' change(s) will sync when you’re back online' : 'Offline';
    if (!COLLS.every(x => ready[x])) return 'Connecting…';
    const n = pending();
    return n ? 'Syncing ' + n + ' change(s)…' : '✓ All changes synced';
  }
  function notify() {
    const next: SyncSnapshot = { enabled: !!backend, authReady, email: user?.email ?? null, uid: user?.uid ?? null, signedIn: !!user, status: statusText(), ready: !!user && COLLS.every(x => ready[x]) };
    if (stable(next) !== stable(snapshot)) { snapshot = next; subs.forEach(f => f()); }
  }
  function fail(e: unknown) {
    const code = String((e as { code?: string })?.code ?? '');
    lastError = code.includes('permission-denied') ? 'Cloud access denied – the Firestore security rules haven’t been set up yet.'
      : code.includes('unavailable') || code.includes('network') ? '' : 'Sync problem: ' + ((e as { message?: string })?.message || code);
    notify();
  }

  /* push local changes up */
  function changed() { clearTimeout(pushTimer); pushTimer = setTimeout(push, 300); notify(); }
  function push() {
    if (!user || !backend) return;
    const uid = user.uid, { up, del } = diff();
    for (const [c, r] of up) {
      const sig = stable(r), k = c + '/' + r.id;
      if (inflight[k] === sig) continue;
      inflight[k] = sig;
      r.updatedAt = Date.now();
      io.persist();
      backend.write(uid, c, r.id, JSON.parse(JSON.stringify(r)))
        .then(() => { pushed.m[c][r.id] = sig; delete inflight[k]; lastError = ''; savePushed(); notify(); })
        .catch(e => { delete inflight[k]; fail(e); });
    }
    for (const [c, id] of del) {
      const k = 'del:' + c + '/' + id;
      if (inflight[k]) continue;
      inflight[k] = 1;
      backend.remove(uid, c, id)
        .then(() => { delete pushed.m[c][id]; delete inflight[k]; lastError = ''; savePushed(); notify(); })
        .catch(e => { delete inflight[k]; fail(e); });
    }
    notify();
  }

  /* pull remote changes down */
  function applySnap(c: Coll, changes: RemoteChange[]) {
    let touched = false;
    const db = io.getDb();
    const arr = [...(db[c] as AnyRecord[])];
    for (const ch of changes) {
      if (ch.pendingWrites) continue;                           // echo of our own local write
      const id = ch.id, i = arr.findIndex(r => r.id === id);
      if (ch.type === 'removed') {
        if (i >= 0) { arr.splice(i, 1); touched = true; }
        delete pushed.m[c][id]; continue;
      }
      const remote = cleanRecord(c, ch.data, id) as AnyRecord | null;   // malformed remote docs are ignored
      if (!remote) continue;
      if (i >= 0) {
        const local = arr[i], dirty = pushed.m[c][id] !== stable(local);
        if (dirty && (local.updatedAt == null || local.updatedAt >= (remote.updatedAt || 0))) continue;   // local edit is newer
        arr[i] = remote;
      } else {
        if (pushed.m[c][id] !== undefined) continue;            // deleted here, delete not yet confirmed
        arr.push(remote);
      }
      pushed.m[c][id] = stable(remote); touched = true;
    }
    ready[c] = true;
    if (touched) io.applyRemote({ ...db, [c]: arr } as Db);
    savePushed(); notify();
    if (COLLS.every(x => ready[x])) push();                     // upload anything local-only after the first pull
  }

  function start() {
    stop();
    if (!user || !backend) return;
    if (pushed.uid !== user.uid) { pushed = { uid: user.uid, m: emptyMaps() }; savePushed(); }
    ready = {};
    for (const c of COLLS) unsubs.push(backend.listen(user.uid, c, ch => applySnap(c, ch), fail));
  }
  function stop() { unsubs.forEach(u => u()); unsubs = []; ready = {}; }

  const run = async (fn: () => Promise<void>): Promise<string | null> => {
    try { await fn(); return null; }
    catch (e) { const x = e as { code?: string; message?: string }; return (x.code && ERR[x.code]) || ('Error: ' + (x.message || x.code)); }
  };

  if (backend) {
    backend.onAuth(u => { user = u; authReady = true; lastError = ''; if (u) start(); else stop(); notify(); });
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => { if (user) { notify(); push(); } });
      window.addEventListener('offline', notify);
    }
  }

  return {
    changed,
    subscribe: (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; },
    getSnapshot: () => snapshot,
    signIn: (e: string, p: string) => run(() => backend!.signIn(e.trim(), p)),
    signUp: (e: string, p: string) => run(() => backend!.signUp(e.trim(), p)),
    reset: (e: string) => run(() => backend!.resetPassword(e.trim())),
    signOut: async () => { stop(); await backend!.signOut(); },
    /** Read-only Garmin listener for the signed-in user (null when signed out or unsupported). */
    listenGarmin: (onChanges: (c: Array<{ id: string; data?: unknown }>) => void, onError: (e: unknown) => void): (() => void) | null =>
      user && backend?.listenGarmin ? backend.listenGarmin(user.uid, onChanges, onError) : null,
    /** Read-only activities listener for the signed-in user (null when signed out or unsupported). */
    listenGarminActivities: (onChanges: (c: Array<{ id: string; data?: unknown }>) => void, onError: (e: unknown) => void): (() => void) | null =>
      user && backend?.listenGarminActivities ? backend.listenGarminActivities(user.uid, onChanges, onError) : null,
    syncNow: () => { lastError = ''; start(); notify(); },
    /** test hook: flush the debounce */
    flush: () => { clearTimeout(pushTimer); push(); }
  };
}
export type SyncEngine = ReturnType<typeof createSync>;
