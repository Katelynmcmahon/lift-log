/* The single in-memory copy of the data. React reads it with useDb(); sync.ts reads/writes it too. */
import { useSyncExternalStore } from 'react';
import type { Db } from './types';
import { loadDb, persistDb } from './storage';

let db: Db = loadDb();
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());
export const syncHooks = { changed: () => {} };    // sync.ts replaces this

export const getDb = () => db;
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useDb = () => useSyncExternalStore(subscribe, getDb);

/** A user change: store it, save locally, tell sync. Returns false if saving failed. */
export function commit(next: Db): boolean {
  db = next;
  const ok = persistDb(db);
  emit();
  if (ok) syncHooks.changed();
  return ok;
}
/** A change that came from the cloud: store + save locally, don't echo it back to sync. */
export function applyRemote(next: Db) { db = next; persistDb(db); emit(); }
/** Save without changing anything (e.g. after sync stamps updatedAt on records). */
export const persistNow = () => { persistDb(db); };
/** Re-read everything from localStorage (used by tests and after recovery). */
export function reloadFromStorage() { db = loadDb(); emit(); }
