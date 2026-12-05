/* Links Garmin strength workouts to the workouts you logged, by itself, but only in the unambiguous case (see planAutoLinks).
   It runs wherever the app is open, only once this device has pulled your workouts from the cloud (so it can't act on stale
   data), and every write is the same on every device, so two devices never disagree. */
import { useEffect } from 'react';
import { useDb } from '../lib/store';
import { useSync } from '../sync';
import { applyAutoLinks } from '../lib/actions';
import { useGarminActivities } from './activities';
import { planAutoLinks, type MatchSession } from './match';
import type { Session } from '../lib/types';

export const toMatchSession = (s: Session): MatchSession =>
  ({ id: s.id, date: s.date, created: s.created, garminId: s.garminId, garminSkip: s.garminSkip, hasSets: s.entries.some(e => e.sets.length > 0) });

/** May the app write links right now?  Live (cloud sync on): only when signed in, this device has pulled your workouts and the
 *  activities are real. Preview/dev (no cloud, own storage): only with the built-in sample activities, so it can be tried. */
export function canAutoLink(sy: { enabled: boolean; signedIn: boolean; ready: boolean }, ga: { loaded: boolean; error: string; synthetic: boolean }): boolean {
  if (!ga.loaded || ga.error) return false;
  return sy.enabled ? sy.signedIn && sy.ready && !ga.synthetic : ga.synthetic;
}

export function useAutoLink() {
  const db = useDb(), ga = useGarminActivities(), sy = useSync();
  const ok = canAutoLink(sy, ga);
  useEffect(() => {
    if (!ok) return;
    const plan = planAutoLinks(db.sessions.map(toMatchSession), ga.activities);
    if (plan.link.length || plan.drop.length) applyAutoLinks(plan);
  }, [ok, db.sessions, ga.activities]);
}
