import { vi } from 'vitest';
import { connectActivities, getActivities, setActivitiesForTest, ERR_DENIED, ERR_OTHER, type ActivitiesEngine } from './activities';
import type { GarminChange } from './store';
import { hostileActivityDocs } from './synthetic';

const act = (id: string, date: string, over: Record<string, unknown> = {}) =>
  ({ id, type: 'running', date, start: '08:00', durationSec: 60, calories: 1, avgHr: 100, maxHr: 120, distanceM: 10, ...over });
const month = (...a: ReturnType<typeof act>[]) => ({ activities: a });

function fakeEngine(uid: string | null, enabled = true, authReady = true) {
  const subs = new Set<() => void>(); let snap = { enabled, authReady, uid };
  let onChanges: (c: GarminChange[]) => void = () => {}, onError: (e: unknown) => void = () => {};
  const unlisten = vi.fn(), listen = vi.fn();
  const engine: ActivitiesEngine = {
    subscribe: f => { subs.add(f); return () => { subs.delete(f); }; },
    getSnapshot: () => snap,
    listenGarminActivities: (c, e) => { listen(); onChanges = c; onError = e; return unlisten; }
  };
  return { engine, unlisten, listen, push: (c: GarminChange[]) => onChanges(c), err: (e: unknown) => onError(e),
    ready: () => { snap = { ...snap, authReady: true }; subs.forEach(f => f()); },
    setUid: (u: string | null) => { snap = { ...snap, uid: u }; subs.forEach(f => f()); } };
}
const memIO = (init: Record<string, string> = {}) => {
  const m = { ...init };
  return { m, io: { load: (k: string) => m[k] ?? null, save: (k: string, v: string) => { m[k] = v; }, del: (k: string) => { delete m[k]; }, key: 'k' } };
};

describe('activities store', () => {
  beforeEach(() => { vi.useFakeTimers(); setActivitiesForTest(null); });
  afterEach(() => vi.useRealTimers());

  it('builds the list from month docs, ignores malformed docs, sorts and de-duplicates across months', () => {
    const f = fakeEngine('u1'); connectActivities(f.engine, memIO().io);
    f.push([{ id: '2026-12', data: month(act('syn-b', '2026-12-02'), act('syn-a', '2026-12-01')) },
      { id: '2026-11', data: month(act('syn-c', '2026-11-30'), act('syn-a', '2026-11-29')) },   // syn-a again: the later month wins
      { id: 'junk', data: month(act('syn-x', '2026-12-01')) }, { id: '2026-10', data: 5 }]);
    expect(getActivities().activities.map(a => a.id)).toEqual(['syn-c', 'syn-a', 'syn-b']);
    expect(getActivities().activities.find(a => a.id === 'syn-a')!.date).toBe('2026-12-01');
    expect(getActivities()).toMatchObject({ loaded: true, synthetic: false, error: '' });
  });

  it('an empty first snapshot still counts as loaded', () => {
    const f = fakeEngine('u1'); connectActivities(f.engine, memIO().io);
    expect(getActivities().loaded).toBe(false);
    f.push([]);
    expect(getActivities()).toMatchObject({ loaded: true, activities: [] });
  });

  it('persists a debounced cache and shows it immediately next launch (offline), re-validated', () => {
    const f = fakeEngine('u1'), { m, io } = memIO(); connectActivities(f.engine, io);
    f.push([{ id: '2026-12', data: month(act('syn-a', '2026-12-01')) }]); vi.advanceTimersByTime(100);
    expect(JSON.parse(m.k)).toMatchObject({ uid: 'u1', months: { '2026-12': [{ id: 'syn-a' }] } });
    setActivitiesForTest(null);
    connectActivities(fakeEngine('u1').engine, memIO({ k: m.k }).io);      // next launch: same account, no network answer yet
    expect(getActivities().activities.map(a => a.id)).toEqual(['syn-a']); expect(getActivities().loaded).toBe(true);
  });

  it('corrupt, foreign or hostile caches are ignored or cleaned', () => {
    for (const bad of ['{not json', '"x"', JSON.stringify({ uid: 5 }), JSON.stringify({ uid: 'u', months: { '2026-12': 'nope', junk: [], '__proto__': [] } })]) {
      setActivitiesForTest(null);
      connectActivities(fakeEngine('u').engine, memIO({ k: bad }).io);
      expect(getActivities().activities).toEqual([]);
    }
  });

  it('the saved cache stays hidden until sign-in confirms it is this account', () => {
    const cache = { uid: 'u1', months: { '2026-12': [act('syn-a', '2026-12-01')] } };
    const f = fakeEngine('u1', true, false); connectActivities(f.engine, memIO({ k: JSON.stringify(cache) }).io);
    expect(getActivities().activities).toEqual([]); expect(getActivities().loaded).toBe(false);
    f.ready();
    expect(getActivities().activities).toHaveLength(1); expect(getActivities().loaded).toBe(true);
  });

  it('a different account never sees the previous account’s cache', () => {
    const cache = { uid: 'old', months: { '2026-12': [act('syn-a', '2026-12-01')] } };
    const { m, io } = memIO({ k: JSON.stringify(cache) });
    connectActivities(fakeEngine('new').engine, io);
    expect(getActivities().activities).toEqual([]); expect(m.k).toBeUndefined();
  });

  it('TIMER: a pending save for account A can never write A’s data under account B', () => {
    const f = fakeEngine('A'), { m, io } = memIO(); connectActivities(f.engine, io);
    f.push([{ id: '2026-12', data: month(act('syn-a', '2026-12-01')) }]);       // schedules a 50 ms save for A
    f.setUid('B');                                                              // direct switch before the timer fires
    vi.advanceTimersByTime(500);
    expect(m.k).toBeUndefined();                                                // nothing from A was written
    expect(getActivities().activities).toEqual([]);
    f.push([{ id: '2026-12', data: month(act('syn-b', '2026-12-02')) }]); vi.advanceTimersByTime(100);
    expect(JSON.parse(m.k)).toMatchObject({ uid: 'B', months: { '2026-12': [{ id: 'syn-b' }] } });
    expect(m.k).not.toContain('syn-a');
  });

  it('signing out forgets activities and the cache; a removed month disappears; the listener is released', () => {
    const f = fakeEngine('u1'), { m, io } = memIO(); connectActivities(f.engine, io);
    f.push([{ id: '2026-12', data: month(act('syn-a', '2026-12-01')) }]); vi.advanceTimersByTime(100);
    expect(m.k).toBeDefined();
    f.push([{ id: '2026-12' }]); expect(getActivities().activities).toEqual([]);
    f.push([{ id: '2026-12', data: month(act('syn-a', '2026-12-01')) }]);
    f.setUid(null);
    expect(f.unlisten).toHaveBeenCalled(); expect(getActivities().activities).toEqual([]); expect(m.k).toBeUndefined();
    vi.advanceTimersByTime(500); expect(m.k).toBeUndefined();                   // the old pending save does not resurrect it
  });

  it('the same id in two months: the later month wins whatever order the months arrive in', () => {
    for (const order of [['2026-01', '2026-02'], ['2026-02', '2026-01']]) {
      setActivitiesForTest(null);
      const f = fakeEngine('u1'); connectActivities(f.engine, memIO().io);
      f.push(order.map(id => ({ id, data: month(act('syn-same', id + '-05', { calories: id === '2026-02' ? 222 : 111 })) })));
      expect(getActivities().activities.filter(a => a.id === 'syn-same').map(a => a.calories)).toEqual([222]);
    }
  });

  it('signing out ALONE deletes the cache, and a relaunch then shows nothing', () => {
    const f = fakeEngine('u1'), { m, io } = memIO(); connectActivities(f.engine, io);
    f.push([{ id: '2026-12', data: month(act('syn-a', '2026-12-01')) }]); vi.advanceTimersByTime(100);
    expect(m.k).toBeDefined();
    f.setUid(null);
    expect(m.k).toBeUndefined();
    setActivitiesForTest(null);
    connectActivities(fakeEngine('u1').engine, memIO({ ...m }).io);
    expect(getActivities().activities).toEqual([]);
  });

  it('a cache holding a "__proto__" month is ignored without side effects', () => {
    const raw = '{"uid":"u1","months":{"__proto__":[{"id":"syn-x","date":"2026-12-01"}],"2026-12":[{"id":"syn-ok","date":"2026-12-01"}]}}';
    connectActivities(fakeEngine('u1').engine, memIO({ k: raw }).io);
    expect(getActivities().activities.map(a => a.id)).toEqual(['syn-ok']);
    expect(({} as Record<string, unknown>).id).toBeUndefined();
  });

  it('error handling by situation: offline with no cache is "loaded" and silent; a later permission error keeps the data', () => {
    const f = fakeEngine('u1'); connectActivities(f.engine, memIO().io);
    f.err({ code: 'network-request-failed' });
    expect(getActivities()).toMatchObject({ loaded: true, error: '', activities: [] });
    f.push([{ id: '2026-12', data: month(act('syn-a', '2026-12-01')) }]);
    f.err({ code: 'permission-denied' });
    expect(getActivities().error).toBe(ERR_DENIED);
    expect(getActivities().activities.map(a => a.id)).toEqual(['syn-a']);
  });

  it('errors: offline is silent and keeps the cache; permission-denied and others use fixed sentences', () => {
    const f = fakeEngine('u1'); connectActivities(f.engine, memIO().io);
    f.err({ code: 'unavailable' });
    expect(getActivities()).toMatchObject({ loaded: true, error: '' });
    f.err({ code: 'permission-denied', message: 'secret details 12345' });
    expect(getActivities().error).toBe(ERR_DENIED);
    f.err({ code: 'weird', message: 'secret details 12345' });
    expect(getActivities().error).toBe(ERR_OTHER);
    expect(ERR_DENIED + ERR_OTHER).not.toContain('12345');
    f.push([]); expect(getActivities().error).toBe('');
  });

  it('with sync off (preview/dev) it uses flagged sample data and never listens', () => {
    const f = fakeEngine(null, false); connectActivities(f.engine, memIO().io);
    expect(getActivities()).toMatchObject({ synthetic: true, loaded: true }); expect(getActivities().activities).toHaveLength(95);
    expect(f.listen).not.toHaveBeenCalled();
  });

  it('hostile documents never reach console output', () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(k => vi.spyOn(console, k).mockImplementation(() => {}));
    const f = fakeEngine('u1'); connectActivities(f.engine, memIO().io);
    f.push(Object.entries(hostileActivityDocs()).map(([id, data]) => ({ id, data })));
    f.err({ code: 'permission-denied', message: '<img src=x onerror=alert(1)>' });
    vi.advanceTimersByTime(100);
    expect(spies.every(s => s.mock.calls.length === 0)).toBe(true);
  });
});
