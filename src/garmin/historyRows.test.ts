import { buildHistoryRows } from './historyRows';
import type { GarminActivity } from './types';
import type { MatchSession } from './match';

const A = (id: string, date: string, over: Partial<GarminActivity> = {}): GarminActivity =>
  ({ id, type: 'strength_training', date, start: '10:00', durationSec: 1, calories: null, avgHr: null, maxHr: null, distanceM: null, ...over });
const S = (id: string, date: string, over: Partial<MatchSession> = {}): MatchSession => ({ id, date, created: 1, ...over });
const keys = (rows: { key: string }[]) => rows.map(r => r.key);

describe('buildHistoryRows', () => {
  it('newest date first; on one day sessions first, then activities by start descending, no start last', () => {
    const rows = buildHistoryRows([S('s1', '2026-12-02'), S('s0', '2026-12-01', { created: 9 })], [
      A('r1', '2026-12-02', { type: 'running', start: '07:00' }), A('r2', '2026-12-02', { type: 'running', start: '18:30' }),
      A('r3', '2026-12-02', { type: 'running', start: null }), A('r4', '2026-12-03', { type: 'running' })]);
    expect(keys(rows)).toEqual(['a:r4', 's:s1', 'a:r2', 'a:r1', 'a:r3', 's:s0']);
  });
  it('equal start times fall back to id order', () => {
    expect(keys(buildHistoryRows([], [A('b', '2026-12-02', { type: 'running' }), A('a', '2026-12-02', { type: 'running' })]))).toEqual(['a:a', 'a:b']);
  });
  it('sessions keep the order given for a day', () => {
    expect(keys(buildHistoryRows([S('late', '2026-12-02', { created: 9 }), S('early', '2026-12-02', { created: 1 })], []))).toEqual(['s:late', 's:early']);
  });
  it('a single match merges into its session: no row of its own, flagged "by date"', () => {
    const rows = buildHistoryRows([S('s1', '2026-12-01')], [A('a1', '2026-12-01')]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'session', garmin: { id: 'a1' }, byDate: true });
  });
  it('a linked activity merges too (not by date)', () => {
    const rows = buildHistoryRows([S('s1', '2026-12-03', { garminId: 'a1' })], [A('a1', '2026-12-01')]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'session', garmin: { id: 'a1' }, byDate: false, dateMismatch: true });
  });
  it('no logged workout: a strength row without a note', () => {
    expect(buildHistoryRows([], [A('a1', '2026-12-01')])[0]).toEqual({ kind: 'strength', key: 'a:a1', activity: A('a1', '2026-12-01'), choices: [] });
  });
  it('ambiguous: a strength row with a note, sessions stay plain', () => {
    const rows = buildHistoryRows([S('s1', '2026-12-01'), S('s2', '2026-12-01')], [A('a1', '2026-12-01')]);
    expect(keys(rows)).toEqual(['s:s1', 's:s2', 'a:a1']);
    expect(rows[2]).toMatchObject({ kind: 'strength', note: '2 logged workouts that day – can’t tell which' });
    expect(rows[0]).not.toHaveProperty('garmin');
  });
  it('ambiguous because of several Garmin strength workouts and one logged workout: the note says so', () => {
    const rows = buildHistoryRows([S('s1', '2026-12-01')], [A('a1', '2026-12-01'), A('a2', '2026-12-01', { start: '18:00' })]);
    const notes = rows.flatMap(r => (r.kind === 'strength' && r.note ? [r.note] : []));
    expect(notes).toEqual(Array(2).fill('Several Garmin strength workouts that day – can’t tell which one is your logged workout'));
  });
  it('a run on a day with a logged workout stays its own read-only row and never merges', () => {
    const rows = buildHistoryRows([S('s1', '2026-12-01')], [A('r1', '2026-12-01', { type: 'running' })]);
    expect(rows.map(r => r.kind)).toEqual(['session', 'other']);
    expect(rows[0]).not.toHaveProperty('garmin');
  });
  it('row count = sessions + activities not merged; keys are unique and namespaced even when ids collide', () => {
    const sessions = [S('x', '2026-12-01'), S('s2', '2026-12-05'), S('s3', '2026-12-05', { created: 2 })];
    const acts = [A('x', '2026-12-01'), A('a2', '2026-12-05'), A('r', '2026-12-05', { type: 'running' }), A('p', '2026-12-09')];
    const rows = buildHistoryRows(sessions, acts);
    const merged = 1;                                                  // x/x merges by date
    expect(rows).toHaveLength(sessions.length + acts.length - merged);
    expect(new Set(keys(rows)).size).toBe(rows.length);
  });
  it('empty in, empty out', () => { expect(buildHistoryRows([], [])).toEqual([]); });
});
