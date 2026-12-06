import { vi } from 'vitest';
import { cleanGarminMonth, cleanGarminStatus } from './validate';
import { summarize, tCrit95 } from './stats';
import { freshness } from './freshness';
import { connectGarmin, getGarmin, setGarminForTest, type GarminChange, type GarminEngine } from './store';
import { METRIC_KEYS } from './types';
import { syntheticData } from './synthetic';

const day = (over: Record<string, unknown> = {}) => ({ ...Object.fromEntries(METRIC_KEYS.map(k => [k, null])), ...over });

describe('validators', () => {
  it('keeps good days, drops malformed ones, and never invents zeros', () => {
    const out = cleanGarminMonth('2026-12', { days: {
      '2026-12-01': day({ steps: 5000, sleep_score: 80 }),
      '2026-12-02': day(),
      '2026-11-30': day({ steps: 1 }),            // wrong month
      'garbage': day({ steps: 2 }),
      '2026-12-03': 'nope',
      '2026-12-04': day({ steps: '9000', resting_hr: NaN, floors: Infinity, bogus: 5 })
    } })!;
    expect(Object.keys(out).sort()).toEqual(['2026-12-01', '2026-12-02', '2026-12-04']);
    expect(out['2026-12-01']).toMatchObject({ steps: 5000, sleep_score: 80, resting_hr: null });
    expect(out['2026-12-02'].steps).toBeNull();
    expect(out['2026-12-04']).toMatchObject({ steps: null, resting_hr: null, floors: null });
    expect(out['2026-12-04']).not.toHaveProperty('bogus');
  });
  it('rejects bad month ids and shapes', () => {
    expect(cleanGarminMonth('_status', { days: {} })).toBeNull();
    expect(cleanGarminMonth('2026-12', null)).toBeNull();
    expect(cleanGarminMonth('2026-12', { days: [] })).toBeNull();
    expect(cleanGarminMonth('2026-12', { days: {} })).toEqual({});
  });
  it('status keeps only valid fields', () => {
    expect(cleanGarminStatus({ lastOk: '2026-12-04T08:00:00+00:00', lastRun: 'x', lastError: 'e'.repeat(500), lastDataDate: '2026-12-02', extra: 1 }))
      .toEqual({ lastOk: '2026-12-04T08:00:00+00:00', lastError: 'e'.repeat(200), lastDataDate: '2026-12-02' });
    expect(cleanGarminStatus('x')).toBeNull();
  });
});

describe('stats (known values)', () => {
  it('mean and 95% likely range match hand calculation', () => {
    // values 2,4,4,4,5,5,7,9: mean 5, sample sd = sqrt(32/7) = 2.138, t(7)=2.365 -> half = 2.365*2.138/sqrt(8) = 1.788
    const s = summarize([2, 4, 4, 4, 5, 5, 7, 9])!;
    expect(s.n).toBe(8); expect(s.mean).toBeCloseTo(5, 6);
    expect(s.low).toBeCloseTo(3.212, 2); expect(s.high).toBeCloseTo(6.788, 2);
  });
  it('ignores nulls (only counts days with data)', () => {
    const s = summarize([null, 10, null, 20, 30, undefined])!;
    expect(s.n).toBe(3); expect(s.mean).toBe(20);
  });
  it('needs 3 days for a range; none for no data', () => {
    expect(summarize([5, 7])).toEqual({ n: 2, mean: 6, low: null, high: null });
    expect(summarize([null, null])).toBeNull();
    expect(summarize([])).toBeNull();
  });
  it('identical values give a zero-width range; more days narrow it', () => {
    const s = summarize([5, 5, 5, 5])!; expect(s.low).toBe(5); expect(s.high).toBe(5);
    const w = (n: number) => { const v = Array.from({ length: n }, (_, i) => (i % 2 ? 70 : 80)); const r = summarize(v)!; return r.high! - r.low!; };
    expect(w(30)).toBeLessThan(w(7));
  });
  it('t table: known values and conservative beyond 30', () => {
    expect(tCrit95(1)).toBe(12.706); expect(tCrit95(6)).toBe(2.447); expect(tCrit95(29)).toBe(2.045);
    expect(tCrit95(35)).toBe(2.042); expect(tCrit95(89)).toBe(2.0); expect(tCrit95(500)).toBe(1.96);
    expect(tCrit95(0)).toBeNaN();
  });
});

describe('freshness', () => {
  const now = Date.parse('2026-12-05T12:00:00Z');
  it('none / fresh / stale / failed', () => {
    expect(freshness(null, now).kind).toBe('none');
    expect(freshness({}, now).kind).toBe('none');
    expect(freshness({ lastOk: '2026-12-05T10:00:00Z', lastRun: '2026-12-05T10:00:00Z' }, now)).toEqual({ kind: 'fresh', text: 'Garmin data updated 2 h ago' });
    expect(freshness({ lastOk: '2026-12-03T10:00:00Z' }, now).kind).toBe('stale');
    expect(freshness({ lastOk: '2026-12-05T10:00:00Z', lastRun: '2026-12-05T11:00:00Z', lastError: 'x' }, now).kind).toBe('failed');
    expect(freshness({ lastError: 'x' }, now).kind).toBe('failed');
  });
  it('an old error does not hide a later success', () => {
    expect(freshness({ lastOk: '2026-12-05T11:00:00Z', lastRun: '2026-12-05T11:00:00Z', lastError: 'old' }, now).kind).toBe('fresh');
  });
});

/* ── store with a fake engine ── */
function fakeEngine(uid: string | null, enabled = true, authReady = true) {
  const subs = new Set<() => void>(); let snap = { enabled, authReady, uid };
  let onChanges: (c: GarminChange[]) => void = () => {}, onError: (e: unknown) => void = () => {};
  const unlisten = vi.fn();
  const engine: GarminEngine = {
    subscribe: f => { subs.add(f); return () => { subs.delete(f); }; },
    getSnapshot: () => snap,
    listenGarmin: (c, e) => { onChanges = c; onError = e; return unlisten; }
  };
  return { engine, unlisten, push: (c: GarminChange[]) => onChanges(c), err: (e: unknown) => onError(e),
    ready: () => { snap = { ...snap, authReady: true }; subs.forEach(f => f()); },
    setUid: (u: string | null) => { snap = { ...snap, uid: u }; subs.forEach(f => f()); } };
}
const memIO = (init: Record<string, string> = {}) => {
  const m = { ...init };
  return { m, io: { load: (k: string) => m[k] ?? null, save: (k: string, v: string) => { m[k] = v; }, del: (k: string) => { delete m[k]; }, key: 'k' } };
};

describe('garmin store', () => {
  beforeEach(() => { vi.useFakeTimers(); setGarminForTest(null); });
  afterEach(() => vi.useRealTimers());

  it('builds days from month docs + status, caches them, and ignores malformed docs', () => {
    const f = fakeEngine('u1'), { m, io } = memIO();
    const off = connectGarmin(f.engine, io);
    f.push([{ id: '2026-11', data: { days: { '2026-11-30': day({ steps: 1 }) } } },
      { id: '2026-12', data: { days: { '2026-12-01': day({ steps: 2 }) } } },
      { id: 'junk', data: { days: {} } }, { id: '2026-10', data: 5 },
      { id: '_status', data: { lastOk: '2026-12-05T08:00:00Z' } }]);
    const g = getGarmin();
    expect(Object.keys(g.days)).toEqual(['2026-11-30', '2026-12-01']);
    expect(g.status?.lastOk).toBe('2026-12-05T08:00:00Z'); expect(g.loaded).toBe(true); expect(g.synthetic).toBe(false);
    vi.advanceTimersByTime(100);
    expect(JSON.parse(m.k).uid).toBe('u1');
    off();
  });

  it('an empty first snapshot still counts as loaded (no data yet)', () => {
    const f = fakeEngine('u1'); connectGarmin(f.engine, memIO().io);
    expect(getGarmin().loaded).toBe(false);
    f.push([]);
    expect(getGarmin()).toMatchObject({ loaded: true, days: {} });
  });

  it('shows the cache immediately on launch (offline), then cloud updates replace it', () => {
    const cache = { uid: 'u1', months: { '2026-12': { '2026-12-01': day({ steps: 7 }) } }, status: null };
    const f = fakeEngine('u1'); connectGarmin(f.engine, memIO({ k: JSON.stringify(cache) }).io);
    expect(getGarmin().days['2026-12-01'].steps).toBe(7); expect(getGarmin().loaded).toBe(true);
    f.push([{ id: '2026-12', data: { days: { '2026-12-01': day({ steps: 9 }) } } }]);
    expect(getGarmin().days['2026-12-01'].steps).toBe(9);
  });

  it('the saved cache stays hidden until sign-in confirms it is this account', () => {
    const cache = { uid: 'u1', months: { '2026-12': { '2026-12-01': day({ steps: 7 }) } }, status: null };
    const f = fakeEngine('u1', true, false); connectGarmin(f.engine, memIO({ k: JSON.stringify(cache) }).io);
    expect(getGarmin().days).toEqual({}); expect(getGarmin().loaded).toBe(false);
    f.ready();
    expect(getGarmin().days['2026-12-01'].steps).toBe(7); expect(getGarmin().loaded).toBe(true);
  });

  it('a save waiting when the account changes is never written under the new account', () => {
    const f = fakeEngine('u1'); const { m, io } = memIO(); connectGarmin(f.engine, io);
    f.push([{ id: '2026-12', data: { days: { '2026-12-01': day({ steps: 7 }) } } }]);
    f.setUid('u2'); vi.advanceTimersByTime(100);
    expect(m.k === undefined || JSON.parse(m.k).uid === 'u1').toBe(true);
    expect(m.k === undefined || JSON.parse(m.k).uid !== 'u2').toBe(true);
  });

  it('a different account never sees the previous account’s cache', () => {
    const cache = { uid: 'old', months: { '2026-12': { '2026-12-01': day({ steps: 7 }) } }, status: null };
    const { m, io } = memIO({ k: JSON.stringify(cache) });
    connectGarmin(fakeEngine('new').engine, io);
    expect(getGarmin().days).toEqual({}); expect(m.k).toBeUndefined();
  });

  it('signing out forgets Garmin data and the cache; a removed doc disappears', () => {
    const f = fakeEngine('u1'), { m, io } = memIO(); connectGarmin(f.engine, io);
    f.push([{ id: '2026-12', data: { days: { '2026-12-01': day({ steps: 2 }) } } }]); vi.advanceTimersByTime(100);
    expect(m.k).toBeDefined();
    f.push([{ id: '2026-12' }]);
    expect(getGarmin().days).toEqual({});
    f.push([{ id: '2026-12', data: { days: { '2026-12-01': day({ steps: 2 }) } } }]);
    f.setUid(null);
    expect(f.unlisten).toHaveBeenCalled(); expect(getGarmin().days).toEqual({}); expect(m.k).toBeUndefined();
  });

  it('offline with no cache stops "Loading" and says so; data arriving later clears the message', () => {
    const f = fakeEngine('u1'); connectGarmin(f.engine, memIO().io);
    f.err({ code: 'unavailable' });
    expect(getGarmin()).toMatchObject({ loaded: true }); expect(getGarmin().error).toMatch(/offline/);
    f.push([{ id: '2026-12', data: { days: { '2026-12-01': day({ steps: 2 }) } } }]);
    expect(getGarmin().error).toBe('');
  });

  it('permission-denied gives a clear message; offline errors are silent', () => {
    const f = fakeEngine('u1'); connectGarmin(f.engine, memIO().io);
    f.push([{ id: '2026-12', data: { days: { '2026-12-01': day({ steps: 2 }) } } }]);
    f.err({ code: 'unavailable' }); expect(getGarmin().error).toBe('');
    f.err({ code: 'permission-denied' }); expect(getGarmin().error).toMatch(/rules/);
  });

  it('with sync off (preview/dev) it uses clearly-flagged sample data and never listens', () => {
    const f = fakeEngine(null, false); const spy = vi.spyOn(f.engine, 'listenGarmin');
    connectGarmin(f.engine, memIO().io);
    expect(getGarmin().synthetic).toBe(true); expect(Object.keys(getGarmin().days).length).toBeGreaterThan(30); expect(spy).not.toHaveBeenCalled();
  });

  it('sample data has gaps and null (not zero) for missing values', () => {
    const s = syntheticData(new Date(2026, 11, 5));
    expect(s.days['2026-12-04']).toBeUndefined();                  // i === 1 gap
    expect(s.days['2026-12-05'].sleep_score).toBeNull();
  });
});
