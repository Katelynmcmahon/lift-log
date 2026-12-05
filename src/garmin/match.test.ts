import { matchActivities, isStrength, type MatchSession } from './match';
import type { GarminActivity } from './types';

const A = (id: string, date: string, over: Partial<GarminActivity> = {}): GarminActivity =>
  ({ id, type: 'strength_training', date, start: '10:00', durationSec: 1, calories: null, avgHr: null, maxHr: null, distanceM: null, ...over });
const S = (id: string, date: string, over: Partial<MatchSession> = {}): MatchSession => ({ id, date, created: Number(date.replace(/-/g, '')), ...over });
const st = (r: ReturnType<typeof matchActivities>, id: string) => r.activities.get(id);

describe('matchActivities (decision table)', () => {
  it('1 explicit link: the session shows the activity; the activity has no row of its own', () => {
    const r = matchActivities([S('s1', '2026-12-01', { garminId: 'a1' })], [A('a1', '2026-12-01')]);
    expect(st(r, 'a1')).toEqual({ kind: 'linked', sessionId: 's1', dateMismatch: false });
    expect(r.sessions.get('s1')).toEqual({ activityId: 'a1', dateMismatch: false, byDate: false });
  });
  it('2 two sessions claim one activity: earliest created wins, the other stays plain', () => {
    const r = matchActivities([S('b', '2026-12-01', { garminId: 'a1', created: 5 }), S('a', '2026-12-01', { garminId: 'a1', created: 9 })], [A('a1', '2026-12-01')]);
    expect(st(r, 'a1')).toMatchObject({ kind: 'linked', sessionId: 'b' });
    expect(r.sessions.has('a')).toBe(false);
  });
  it('2b equal created: lower id wins (deterministic)', () => {
    const r = matchActivities([S('z', '2026-12-01', { garminId: 'a1', created: 1 }), S('m', '2026-12-01', { garminId: 'a1', created: 1 })], [A('a1', '2026-12-01')]);
    expect(st(r, 'a1')).toMatchObject({ sessionId: 'm' });
  });
  it('3 dangling garminId: plain session, no error, and NOT a candidate for another activity that day', () => {
    const r = matchActivities([S('s1', '2026-12-01', { garminId: 'gone' })], [A('a2', '2026-12-01')]);
    expect(r.sessions.size).toBe(0);
    expect(st(r, 'a2')).toEqual({ kind: 'placeholder' });
  });
  it('4 linked but dates differ: link honoured, flagged', () => {
    const r = matchActivities([S('s1', '2026-12-03', { garminId: 'a1' })], [A('a1', '2026-12-01')]);
    expect(st(r, 'a1')).toMatchObject({ kind: 'linked', dateMismatch: true });
    expect(r.sessions.get('s1')!.dateMismatch).toBe(true);
  });
  it('5 one candidate and one strength activity: display-only single match, by date', () => {
    const r = matchActivities([S('s1', '2026-12-01')], [A('a1', '2026-12-01')]);
    expect(st(r, 'a1')).toEqual({ kind: 'single', sessionId: 's1' });
    expect(r.sessions.get('s1')).toEqual({ activityId: 'a1', dateMismatch: false, byDate: true });
  });
  it('6 no candidate: placeholder', () => {
    expect(st(matchActivities([], [A('a1', '2026-12-01')]), 'a1')).toEqual({ kind: 'placeholder' });
  });
  it('7 two candidates: ambiguous, sessions stay plain', () => {
    const r = matchActivities([S('s1', '2026-12-01'), S('s2', '2026-12-01', { created: 99 })], [A('a1', '2026-12-01')]);
    expect(st(r, 'a1')).toEqual({ kind: 'ambiguous', candidates: 2 });
    expect(r.sessions.size).toBe(0);
  });
  it('8 two strength activities and a candidate: both ambiguous', () => {
    const r = matchActivities([S('s1', '2026-12-01')], [A('a1', '2026-12-01'), A('a2', '2026-12-01', { start: '18:00' })]);
    expect([st(r, 'a1'), st(r, 'a2')]).toEqual([{ kind: 'ambiguous', candidates: 1 }, { kind: 'ambiguous', candidates: 1 }]);
    expect(r.sessions.size).toBe(0);
  });
  it('9 two strength activities and no candidate: two placeholders', () => {
    const r = matchActivities([], [A('a1', '2026-12-01'), A('a2', '2026-12-01')]);
    expect([st(r, 'a1')!.kind, st(r, 'a2')!.kind]).toEqual(['placeholder', 'placeholder']);
  });
  it('10 date equality is exact: the day before or after never matches', () => {
    for (const d of ['2026-11-30', '2026-12-02']) expect(st(matchActivities([S('s1', d)], [A('a1', '2026-12-01')]), 'a1')).toEqual({ kind: 'placeholder' });
  });
  it('11 non-strength, null and unknown types are "other" and never match, even with a session that day', () => {
    const acts = [A('r', '2026-12-01', { type: 'running' }), A('n', '2026-12-01', { type: null }), A('u', '2026-12-01', { type: 'weird_v9' })];
    const r = matchActivities([S('s1', '2026-12-01')], acts);
    for (const id of ['r', 'n', 'u']) expect(st(r, id)).toEqual({ kind: 'other' });
    expect(r.sessions.size).toBe(0);
  });
  it('11b a garminId that points at a non-strength activity does not link it', () => {
    const r = matchActivities([S('s1', '2026-12-01', { garminId: 'r' })], [A('r', '2026-12-01', { type: 'running' })]);
    expect(st(r, 'r')).toEqual({ kind: 'other' }); expect(r.sessions.size).toBe(0);
  });
  it('12 a linked activity does not count among the unlinked ones that day', () => {
    const r = matchActivities([S('s1', '2026-12-01', { garminId: 'a1' }), S('s2', '2026-12-01', { created: 99 })], [A('a1', '2026-12-01'), A('a2', '2026-12-01', { start: '18:00' })]);
    expect(st(r, 'a1')).toMatchObject({ kind: 'linked' });
    expect(st(r, 'a2')).toEqual({ kind: 'single', sessionId: 's2' });
  });
  it('is deterministic: shuffled input gives the same result', () => {
    const ss = [S('s1', '2026-12-01'), S('s2', '2026-12-02'), S('s3', '2026-12-02', { created: 1 })];
    const aa = [A('a1', '2026-12-01'), A('a2', '2026-12-02'), A('a3', '2026-12-05'), A('a4', '2026-12-05', { type: 'running' })];
    const a = matchActivities(ss, aa), b = matchActivities([...ss].reverse(), [...aa].reverse());
    expect([...a.activities]).toEqual([...b.activities].sort((x, y) => [...a.activities.keys()].indexOf(x[0]) - [...a.activities.keys()].indexOf(y[0])));
    expect(Object.fromEntries(a.sessions)).toEqual(Object.fromEntries(b.sessions));
  });
  it('isStrength only accepts the strength type', () => {
    expect(isStrength(A('a', '2026-12-01'))).toBe(true);
    expect(isStrength(A('a', '2026-12-01', { type: 'running' }))).toBe(false);
    expect(isStrength(A('a', '2026-12-01', { type: null }))).toBe(false);
  });
});

import { planAutoLinks } from './match';

describe('planAutoLinks (what is written automatically)', () => {
  const plan = (ss: MatchSession[], aa: GarminActivity[]) => planAutoLinks(ss, aa);
  it('one workout + one strength activity that day: link them', () => {
    expect(plan([S('s1', '2026-12-01')], [A('a1', '2026-12-01')])).toEqual({ link: [{ sessionId: 's1', activityId: 'a1' }], drop: [] });
  });
  it('a workout with no logged set is never linked', () => {
    expect(plan([S('s1', '2026-12-01', { hasSets: false })], [A('a1', '2026-12-01')]).link).toEqual([]);
  });
  it('nothing logged that day: nothing to link', () => {
    expect(plan([S('s1', '2026-12-02')], [A('a1', '2026-12-01')])).toEqual({ link: [], drop: [] });
  });
  it('never guesses: 2 workouts, or 2 strength activities, that day', () => {
    expect(plan([S('s1', '2026-12-01'), S('s2', '2026-12-01')], [A('a1', '2026-12-01')]).link).toEqual([]);
    expect(plan([S('s1', '2026-12-01')], [A('a1', '2026-12-01'), A('a2', '2026-12-01')]).link).toEqual([]);
  });
  it('runs and other activities are never linked', () => {
    expect(plan([S('s1', '2026-12-01')], [A('r1', '2026-12-01', { type: 'running' })]).link).toEqual([]);
  });
  it('a pair the user unlinked is not linked again; a different activity still is', () => {
    expect(plan([S('s1', '2026-12-01', { garminSkip: ['a1'] })], [A('a1', '2026-12-01')]).link).toEqual([]);
    expect(plan([S('s1', '2026-12-01', { garminSkip: ['a1'] })], [A('a2', '2026-12-01')]).link).toEqual([{ sessionId: 's1', activityId: 'a2' }]);
  });
  it('an already linked workout stays as it is; its activity is not offered to another workout', () => {
    expect(plan([S('s1', '2026-12-01', { garminId: 'a1' })], [A('a1', '2026-12-01')])).toEqual({ link: [], drop: [] });
    expect(plan([S('s1', '2026-12-01', { garminId: 'a1' }), S('s2', '2026-12-01', { created: 99 })], [A('a1', '2026-12-01')]).link).toEqual([]);
  });
  it('a dangling link (activity unknown) is left alone, and does not make the workout a candidate', () => {
    expect(plan([S('s1', '2026-12-01', { garminId: 'gone' })], [A('a1', '2026-12-01')])).toEqual({ link: [], drop: [] });
  });
  it('a link whose date no longer matches is dropped (so it can re-match properly)', () => {
    expect(plan([S('s1', '2026-12-05', { garminId: 'a1' })], [A('a1', '2026-12-01')])).toEqual({ link: [], drop: ['s1'] });
  });
  it('is idempotent and deterministic: planning twice, in any order, gives the same plan', () => {
    const ss = [S('s2', '2026-12-02'), S('s1', '2026-12-01')], aa = [A('a2', '2026-12-02'), A('a1', '2026-12-01')];
    expect(plan(ss, aa)).toEqual(plan([...ss].reverse(), [...aa].reverse()));
    expect(plan(ss, aa).link).toHaveLength(2);
  });
});
