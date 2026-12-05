import { getDb, commit, reloadFromStorage } from './store';
import { linkSession, unlinkSession, applyAutoLinks } from './actions';
import { cleanRecord } from './sanitize';
import { exportable } from './backup';
import type { Db } from './types';

const base = (): Db => ({
  v: 1, exercises: [{ id: 'e1', name: 'Bench', unit: 'kg', label: '' }], workouts: [],
  sessions: [
    { id: 's1', workoutId: null, name: 'Push', date: '2026-12-01', created: 1, entries: [{ exId: 'e1', sets: [{ reps: 5, weight: 80 }] }] },
    { id: 's2', workoutId: null, name: 'Pull', date: '2026-12-02', created: 2, entries: [{ exId: 'e1', sets: [{ reps: 8, weight: 20 }] }] }
  ]
});
beforeEach(() => { localStorage.clear(); reloadFromStorage(); commit(base()); });
const s = (id: string) => getDb().sessions.find(x => x.id === id)!;

describe('link / unlink actions', () => {
  it('link sets garminId and never touches the exercises or sets', () => {
    const before = JSON.stringify(s('s1').entries);
    linkSession('s1', '111');
    expect(s('s1').garminId).toBe('111');
    expect(JSON.stringify(s('s1').entries)).toBe(before);
    expect(s('s2').garminId).toBeUndefined();
  });
  it('unlink removes the link and remembers the activity so it is not linked again', () => {
    linkSession('s1', '111');
    unlinkSession('s1');
    expect('garminId' in s('s1')).toBe(false);
    expect(s('s1').garminSkip).toEqual(['111']);
  });
  it('linking by hand clears the "unlinked" note for that activity', () => {
    linkSession('s1', '111'); unlinkSession('s1'); linkSession('s1', '111');
    expect(s('s1').garminId).toBe('111');
    expect('garminSkip' in s('s1')).toBe(false);
  });
  it('the unlinked list keeps the newest 20 and has no duplicates', () => {
    for (let i = 0; i < 25; i++) { linkSession('s1', 'a' + i); unlinkSession('s1'); }
    expect(s('s1').garminSkip).toHaveLength(20);
    expect(s('s1').garminSkip![19]).toBe('a24');
    linkSession('s1', 'a24'); unlinkSession('s1');
    expect(new Set(s('s1').garminSkip).size).toBe(20);
  });
  it('unlink does nothing on an unlinked workout; link does nothing for an unknown workout', () => {
    const snap = JSON.stringify(getDb());
    unlinkSession('s1'); linkSession('nope', '1');
    expect(JSON.stringify(getDb())).toBe(snap);
  });
  it('applyAutoLinks applies a whole plan in one commit, and skips anything already linked or changed', () => {
    linkSession('s2', 'other');
    applyAutoLinks({ link: [{ sessionId: 's1', activityId: '111' }, { sessionId: 's2', activityId: '222' }], drop: [] });
    expect(s('s1').garminId).toBe('111');
    expect(s('s2').garminId).toBe('other');                           // already linked: untouched
    applyAutoLinks({ link: [], drop: ['s1'] });
    expect('garminId' in s('s1')).toBe(false);
    expect('garminSkip' in s('s1')).toBe(false);                      // a drop is not an "unlink by the user"
  });
});

describe('garminSkip is cleaned and not exported', () => {
  const rec = (x: object) => cleanRecord('sessions', { id: 's', name: 'x', date: '2026-12-01', entries: [], ...x })! as unknown as Record<string, unknown>;
  it('keeps valid ids only, no duplicates, newest 20', () => {
    expect(rec({ garminSkip: ['1', '1', '../x', 5, '2'] }).garminSkip).toEqual(['1', '2']);
    expect('garminSkip' in rec({ garminSkip: [] })).toBe(false);
    expect('garminSkip' in rec({ garminSkip: 'nope' })).toBe(false);
    expect((rec({ garminSkip: Array.from({ length: 30 }, (_, i) => 'a' + i) }).garminSkip as string[])).toHaveLength(20);
  });
  it('backup files carry neither garminId nor garminSkip', () => {
    linkSession('s1', '111'); unlinkSession('s1'); linkSession('s2', '222');
    const json = JSON.stringify(exportable(getDb()));
    expect(json).not.toContain('garmin'); expect(json).not.toContain('222');
  });
});
