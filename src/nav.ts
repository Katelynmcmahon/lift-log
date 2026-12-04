import type { DraftSession } from './lib/types';

export type Tab = 'workouts' | 'history' | 'exercises' | 'health' | 'backup';
export type View =
  | null
  | { name: 'wedit'; id: string | null }
  | { name: 'session'; init: DraftSession }
  | { name: 'exercise'; id: string };
export interface Nav {
  tab: Tab; view: View;
  setTab(t: Tab): void;          // switch tab (closes any open screen)
  go(v: Exclude<View, null>): void;
  back(): void;
  finish(t: Tab): void;          // back to the list on a given tab
}
