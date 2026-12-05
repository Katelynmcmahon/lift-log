import { renderApp, screen, fireEvent, tab, act, getDb, mkDb, S, kg } from '../test/helpers';
import { setActivitiesForTest } from '../garmin/activities';
import { fixtureActivities, fixtureSessions } from '../garmin/synthetic';
import { computePRs, sessionsAsc } from '../lib/prs';
import type { GarminActivity } from '../garmin/types';

const A = (id: string, date: string, over: Partial<GarminActivity> = {}): GarminActivity =>
  ({ id, type: 'strength_training', date, start: '18:00', durationSec: 2880, calories: 123, avgHr: 89, maxHr: 137, distanceM: 0, ...over });
const open = (db: ReturnType<typeof mkDb> | null, acts: GarminActivity[], extra = {}) => {
  renderApp(db ?? undefined); act(() => setActivitiesForTest({ activities: acts, ...extra })); tab('History');
};
const sessionRows = () => document.querySelectorAll('[data-act="editsess"]');
const garminRows = () => document.querySelectorAll('.hist.garmin');

describe('History with Garmin activities', () => {
  it('empty state only when there are no sessions AND no activities', () => {
    open(null, []);
    expect(screen.getByText('No workouts logged yet.')).toBeTruthy();
    act(() => setActivitiesForTest({ activities: [A('syn-a', '2026-12-01', { type: 'running' })] }));
    expect(screen.queryByText('No workouts logged yet.')).toBeNull();
    expect(garminRows()).toHaveLength(1);
  });

  it('the error note is shown even when there are no workouts and no activities', () => {
    open(null, [], { error: 'Couldn’t load Garmin activities.' });
    expect(screen.getByText('Couldn’t load Garmin activities.')).toBeTruthy();
    expect(screen.getByText('No workouts logged yet.')).toBeTruthy();
  });

  it('a run is its own read-only row: labelled from the type, no button, no tap handler', () => {
    open(mkDb([S('s1', '2026-12-01', 'bench', [kg(80)])]), [A('syn-r', '2026-12-01', { type: 'running', distanceM: 5000 })]);
    expect(screen.getByText('Run')).toBeTruthy();
    expect(screen.getByText(/5\.0 km/)).toBeTruthy();
    const row = garminRows()[0] as HTMLElement;
    expect(row.getAttribute('data-act')).toBeNull(); expect(row.getAttribute('role')).toBeNull();
    expect(row.querySelector('button')).toBeNull(); expect(row.style.cursor).not.toBe('pointer');
    fireEvent.click(row);
    expect(screen.queryByText('Save')).toBeNull();                         // nothing opened
    expect(sessionRows()).toHaveLength(1);
    expect(screen.queryByText(/matched by date/)).toBeNull();               // runs never merge into a session
  });

  it('one logged workout + one strength activity the same day: stats line on the session, stated as a date match', () => {
    open(mkDb([S('s1', '2026-12-01', 'bench', [kg(80)])]), [A('syn-a', '2026-12-01')]);
    expect(garminRows()).toHaveLength(0);                                    // merged: no row of its own
    expect(screen.getByText(/Garmin: 18:00 · 48 min · avg HR 89 · max 137 · 123 kcal/)).toBeTruthy();
    expect(screen.getByText('Garmin strength workout on this date (matched by date only)')).toBeTruthy();
    expect(screen.getByText(/Bench: 5 × 80kg/)).toBeTruthy();               // her own sets are untouched
  });

  it('no logged workout: "Strength workout (Garmin)" with a Log this workout button', () => {
    open(mkDb([]), [A('syn-a', '2026-12-01')]);
    expect(screen.getByText('Strength workout (Garmin)')).toBeTruthy();
    expect(garminRows()[0].querySelectorAll('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Log this workout' })).toBeTruthy();
  });

  it('two logged workouts that day: an ambiguous row with a note; sessions stay plain', () => {
    open(mkDb([S('s1', '2026-12-01', 'bench', [kg(80)]), S('s2', '2026-12-01', 'pull', [kg(0)], 2)]), [A('syn-a', '2026-12-01')]);
    expect(screen.getByText('2 logged workouts that day – can’t tell which')).toBeTruthy();
    expect(screen.queryByText(/matched by date/)).toBeNull();
    expect(sessionRows()).toHaveLength(2);
  });

  it('a linked session whose date differs shows a "dates differ" note', () => {
    const db = mkDb([{ ...S('s1', '2026-12-03', 'bench', [kg(80)]), garminId: 'syn-a' }]);
    open(db, [A('syn-a', '2026-12-01')]);
    expect(screen.getByText(/Garmin activity is dated/)).toBeTruthy();
    expect(screen.queryByText(/matched by date/)).toBeNull();
  });

  it('row order: newest date first, sessions before activities on the same day', () => {
    open(mkDb([S('s1', '2026-12-02', 'bench', [kg(80)])]), [A('syn-r', '2026-12-02', { type: 'running' }), A('syn-n', '2026-12-05', { type: 'running' })]);
    const order = [...document.querySelectorAll('.hist')].map(e => (e as HTMLElement).dataset.act === 'editsess' ? 'session' : 'garmin');
    expect(order).toEqual(['garmin', 'session', 'garmin']);
  });

  it('shows the sample-data banner for synthetic data and the fixed error text for errors, with sessions still listed', () => {
    open(mkDb([S('s1', '2026-12-01', 'bench', [kg(80)])]), [A('syn-a', '2026-12-05', { type: 'running' })], { synthetic: true, error: 'Couldn’t load Garmin activities.' });
    expect(screen.getByText(/Sample data\./)).toBeTruthy();
    expect(screen.getByText('Couldn’t load Garmin activities.')).toBeTruthy();
    expect(sessionRows()).toHaveLength(1);
  });

  it('hostile type text renders inert: no markup, and nothing hostile in any attribute', () => {
    open(mkDb([]), [A('syn-a', '2026-12-01', { type: '<img src=x onerror=alert(1)>' }), A('syn-b', '2026-12-02', { type: '"><script>x</script>' })]);
    const root = document.body;
    expect(root.innerHTML).not.toContain('<img'); expect(root.querySelector('img')).toBeNull(); expect(root.querySelector('script')).toBeNull();
    for (const el of root.querySelectorAll('*')) for (const at of el.getAttributeNames())
      expect(/onerror|<|script|alert/i.test(at + '=' + el.getAttribute(at))).toBe(false);
    expect(screen.getByText('Img Src X Onerror Alert')).toBeTruthy();
  });

  it('with the full sample fixtures every row renders without crashing and the row count adds up', () => {
    const sessions = fixtureSessions(), acts = fixtureActivities();
    open(mkDb(sessions.map(s => ({ ...s, entries: [{ exId: 'bench', sets: [kg(60)] }] }))), acts);
    expect(sessionRows()).toHaveLength(sessions.length);
    expect(screen.queryByText('Something went wrong')).toBeNull();
    // merged activities: syn-e3 (single), syn-e7 (single, by date), syn-e8 (linked) have no row of their own
    expect(garminRows()).toHaveLength(acts.length - 3);
  });

  it('REGRESSION: Garmin rows never change PRs, graph data, counts or stored sessions', () => {
    const db = mkDb([S('s1', '2026-11-01', 'bench', [kg(80)]), S('s2', '2026-12-01', 'bench', [kg(90)])]);
    renderApp(db); tab('History');
    const before = { prs: [...computePRs(getDb()).entries()].map(([k, v]) => [k, [...v]]), asc: sessionsAsc(getDb()), sessions: structuredClone(getDb().sessions), n: sessionRows().length };
    act(() => setActivitiesForTest({ activities: fixtureActivities() }));
    const after = { prs: [...computePRs(getDb()).entries()].map(([k, v]) => [k, [...v]]), asc: sessionsAsc(getDb()), sessions: getDb().sessions, n: sessionRows().length };
    expect(after).toEqual(before);
    expect(localStorage.getItem('liftlog.v1')).not.toContain('garmin');
    expect(screen.getByText(/🏆/)).toBeTruthy();                              // her PR trophy still shows
  });
});
