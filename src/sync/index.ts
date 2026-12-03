import { useSyncExternalStore } from 'react';
import { createSync, type SyncEngine, type SyncSnapshot } from './sync';
import { getDb, applyRemote, persistNow, syncHooks } from '../lib/store';
import { lsGet, lsSet, PUSHED_KEY } from '../lib/storage';
import { SYNC_ENABLED } from '../lib/version';
import { createFirebaseBackend } from './firebaseBackend';

/** The app-wide sync engine. In a preview build (VITE_SYNC=off) there is no backend, so nothing is ever sent. */
export const sync: SyncEngine = createSync(SYNC_ENABLED ? createFirebaseBackend() : null, {
  getDb, applyRemote, persist: persistNow, load: lsGet, save: lsSet, pushedKey: PUSHED_KEY
});
syncHooks.changed = sync.changed;

export const useSync = (): SyncSnapshot => useSyncExternalStore(sync.subscribe, sync.getSnapshot);
