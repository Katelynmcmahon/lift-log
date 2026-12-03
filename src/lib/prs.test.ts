import type { Db, DraftSession, Session, SetRec } from './types';
import { computePRs, livePR } from './prs';

const kg = (w: number): SetRec => ({ reps: 5, weight: w });
const S = (id: string, date: string, exId: string, sets: SetRec[], created?: number): Session =>
  ({ id, workoutId: null, name: id, date, created: created ?? Date.parse(date), entries: [{ exId, sets }] });
const mk = (sessions: Session[]): Db => ({
  v: 1, workouts: [], sessions,
  exercises: [
    { id: 'bench', name: 'Bench', unit: 'kg', label: '' },
    { id: 'pull', name: 'Pullup', unit: 'bw', label: '' },
    { id: 'plate', name: 'Plates', unit: 'other', label: 'plates' }
  ]
});
const prs = (db: Db) => Object.fromEntries([...computePRs(db)].map(([k, v]) => [k, [...v]]));

describe('computePRs', () => {
  it('first-ever log is not a PR; strictly heavier is; tie and lighter are not', () => {
    expect(prs(mk([S('a', '2026-11-01', 'bench', [kg(60)]), S('b', '2026-11-08', 'bench', [kg(62.5)]), S('c', '2026-11-15', 'bench', [kg(62.5)]), S('d', '2026-11-22', 'bench', [kg(50)])])))
      .toEqual({ b: ['bench'] });
  });
  it('a session with several sets is one PR, judged on its best set', () => {
    expect(prs(mk([S('a', '2026-11-01', 'bench', [kg(60)]), S('b', '2026-11-08', 'bench', [kg(40), kg(65), kg(70), kg(55)])]))).toEqual({ b: ['bench'] });
  });
  it('bodyweight uses most reps in a set (added weight ignored)', () => {
    expect(prs(mk([S('a', '2026-11-01', 'pull', [{ reps: 8, weight: null }]), S('b', '2026-11-08', 'pull', [{ reps: 9, weight: null }]), S('c', '2026-11-15', 'pull', [{ reps: 8, weight: 10 }])])))
      .toEqual({ b: ['pull'] });
  });
  it('custom-unit exercises never get PRs', () => {
    expect(prs(mk([S('a', '2026-11-01', 'plate', [kg(1)]), S('b', '2026-11-08', 'plate', [kg(9)])]))).toEqual({});
  });
  it('a back-dated log is judged by its date and can take PR status from a later log', () => {
    const base = [S('a', '2026-11-01', 'bench', [kg(60)]), S('c', '2026-11-15', 'bench', [kg(70)])];
    expect(prs(mk(base))).toEqual({ c: ['bench'] });
    expect(prs(mk([...base, S('b', '2026-11-08', 'bench', [kg(75)])]))).toEqual({ b: ['bench'] });
  });
  it('deleting the log that set a PR hands it to the next one', () => {
    const all = [S('a', '2026-11-01', 'bench', [kg(60)]), S('b', '2026-11-08', 'bench', [kg(70)]), S('c', '2026-11-15', 'bench', [kg(72.5)])];
    expect(prs(mk(all))).toEqual({ b: ['bench'], c: ['bench'] });
    expect(prs(mk(all.filter(s => s.id !== 'b')))).toEqual({ c: ['bench'] });
  });
  it('two workouts on the same day: the later one is compared to the earlier', () => {
    expect(prs(mk([S('a', '2026-11-01', 'bench', [kg(60)], 1), S('b', '2026-11-08', 'bench', [kg(70)], 1), S('c', '2026-11-08', 'bench', [kg(72.5)], 2)])))
      .toEqual({ b: ['bench'], c: ['bench'] });
  });
});

describe('livePR', () => {
  const sess = (date = '2026-12-02', id: string | null = null, created?: number): DraftSession => ({ id, workoutId: null, name: '', date, created, entries: [] });
  const entry = (...sets: [string, boolean][]) => ({ exId: 'bench', sets: sets.map(([w, done]) => ({ reps: '5', weight: w, done })) });
  const db = mk([S('a', '2026-11-01', 'bench', [kg(60)])]);

  it('a ticked set that beats the best is a PR, with the previous best', () => {
    expect(livePR(db, entry(['62.5', true]), sess())).toEqual({ idx: 0, value: 62.5, prev: 60 });
  });
  it('unticked, equal or lighter sets are not', () => {
    expect(livePR(db, entry(['80', false]), sess())).toBeNull();
    expect(livePR(db, entry(['60', true]), sess())).toBeNull();
    expect(livePR(db, entry(['50', true]), sess())).toBeNull();
  });
  it('first-ever log of an exercise is not a PR', () => {
    expect(livePR(mk([]), entry(['100', true]), sess())).toBeNull();
  });
  it('one result per exercise, on the heaviest ticked set', () => {
    expect(livePR(db, entry(['65', true], ['70', true], ['68', true]), sess())).toMatchObject({ idx: 1, value: 70 });
  });
  it('back-dating compares only against earlier dates', () => {
    const d = mk([S('a', '2026-11-01', 'bench', [kg(60)]), S('z', '2026-12-01', 'bench', [kg(100)])]);
    expect(livePR(d, entry(['65', true]), sess('2026-12-02'))).toBeNull();
    expect(livePR(d, entry(['65', true]), sess('2026-11-15'))).not.toBeNull();
  });
  it('editing a saved log does not compare it with itself', () => {
    const d = mk([S('a', '2026-11-01', 'bench', [kg(60)]), S('b', '2026-11-08', 'bench', [kg(70)])]);
    expect(livePR(d, entry(['70', true]), sess('2026-11-08', 'b', Date.parse('2026-11-08')))).not.toBeNull();
    expect(livePR(d, entry(['60', true]), sess('2026-11-01', 'a', Date.parse('2026-11-01')))).toBeNull();
  });
});
