import { renderApp, screen, fireEvent, tab, act } from '../test/helpers';
import { setGarminForTest } from '../garmin/store';
import { METRIC_KEYS, type DayValues } from '../garmin/types';
import { lastDays } from './HealthTab';

const day = (over: Partial<DayValues>): DayValues => ({ ...(Object.fromEntries(METRIC_KEYS.map(k => [k, null])) as unknown as DayValues), ...over });
const open = () => { renderApp(); tab('Health'); };

describe('Health tab', () => {
  afterEach(() => act(() => setGarminForTest(null)));

  it('is the fourth of five tabs', () => {
    renderApp();
    expect(screen.getAllByRole('button').filter(b => b.closest('nav.tabbar')).map(b => b.textContent))
      .toEqual(['Workouts', 'History', 'Exercises', 'Health', 'Sync']);
  });

  it('shows a loading / empty message before there is data', () => {
    act(() => setGarminForTest({ loaded: false })); open();
    expect(screen.getByText('Loading…')).toBeTruthy();
    act(() => setGarminForTest({ loaded: true }));
    expect(screen.getByText(/No Garmin data yet/)).toBeTruthy();
  });

  it('shows the error when the cloud is unreadable', () => {
    act(() => setGarminForTest({ error: 'Garmin data can’t be read yet' })); open();
    expect(screen.getByText(/can’t be read yet/)).toBeTruthy();
  });

  it('shows average, likely range and the number of days, with gaps counted honestly', () => {
    const d = lastDays(7), days: Record<string, DayValues> = {};
    [70, 80, 90].forEach((v, i) => { days[d[i + 2]] = day({ sleep_score: v, steps: 1000 }); });   // 3 of the last 7 days
    act(() => setGarminForTest({ days, status: null, synthetic: false })); open();
    fireEvent.click(screen.getByRole('button', { name: '7 days' }));
    expect(screen.getByText(/Average 80/)).toBeTruthy();
    expect(screen.getByText(/likely 5\d(\.\d)?–10\d(\.\d)?/)).toBeTruthy();   // 80 ± t(2)=4.303 × 10/√3 ≈ 55.2–104.8
    expect(screen.getByText('3 of 6 days have data (today not counted)')).toBeTruthy();
  });

  it('today (a partial day) is charted but not averaged', () => {
    const d = lastDays(7), days: Record<string, DayValues> = {};
    [70, 80, 90].forEach((v, i) => { days[d[i + 2]] = day({ sleep_score: v }); });
    days[d[6]] = day({ sleep_score: 10 });                          // today, nowhere near the others
    act(() => setGarminForTest({ days, synthetic: false })); open();
    fireEvent.click(screen.getByRole('button', { name: '7 days' }));
    expect(screen.getByText(/Average 80/)).toBeTruthy();
    expect(screen.getByText('3 of 6 days have data (today not counted)')).toBeTruthy();
  });

  it('says "too few days" with fewer than 3 days and "no data" for an empty metric', () => {
    const d = lastDays(7), days = { [d[4]]: day({ sleep_score: 70 }), [d[5]]: day({ sleep_score: 80 }) };
    act(() => setGarminForTest({ days, synthetic: false })); open();
    expect(screen.getByText(/too few days for a likely range/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Metric'), { target: { value: 'floors' } });
    expect(screen.getByText(/No data for floors climbed/)).toBeTruthy();
    expect(screen.getByText('No data in this period.')).toBeTruthy();
  });

  it('tapping a day reads out its value, or "no data" for a gap', () => {
    const d = lastDays(7), days = { [d[6]]: day({ sleep_score: 77 }), [d[4]]: day({ sleep_score: 60 }) };
    act(() => setGarminForTest({ days, synthetic: false })); open();
    fireEvent.click(screen.getByRole('button', { name: '7 days' }));
    const cols = document.querySelectorAll('rect[data-act="day"]');
    const readout = () => document.querySelector('.health-readout b')?.textContent;
    fireEvent.click(cols[6]); expect(readout()).toBe('77');
    fireEvent.click(cols[5]); expect(readout()).toBe('no data');
  });

  it('latest card uses the newest day with data and warns when today is missing', () => {
    const d = lastDays(3), days = { [d[1]]: day({ sleep_score: 82, resting_hr: 52, steps: 9000 }), [d[2]]: day({ activity_count: 0 }) };
    act(() => setGarminForTest({ days, synthetic: false })); open();
    expect(screen.getByText(/Today’s data hasn’t come through/)).toBeTruthy();
    expect(screen.getByText('82')).toBeTruthy(); expect(screen.getByText('9000')).toBeTruthy();
  });

  it('a tile with no value yet today falls back to the newest value this week, labelled with its date', () => {
    const d = lastDays(3), days = { [d[1]]: day({ sleep_score: 82 }), [d[2]]: day({ steps: 4000 }) };
    act(() => setGarminForTest({ days, synthetic: false })); open();
    expect(screen.getByText('82')).toBeTruthy();
    expect(screen.getAllByText(/^from /).length).toBeGreaterThan(0);
    expect(screen.getByText('4000')).toBeTruthy();
  });

  it('freshness line: fresh, stale and failed', () => {
    const d = lastDays(2), days = { [d[1]]: day({ steps: 1 }) }, now = Date.now();
    const iso = (ms: number) => new Date(now - ms).toISOString();
    act(() => setGarminForTest({ days, synthetic: false, status: { lastOk: iso(2 * 3600e3), lastRun: iso(2 * 3600e3) } })); open();
    expect(screen.getByText(/Garmin data updated 2 h ago/)).toBeTruthy();
    act(() => setGarminForTest({ days, synthetic: false, status: { lastOk: iso(60 * 3600e3), lastRun: iso(60 * 3600e3) } }));
    expect(screen.getByText(/out of date/)).toBeTruthy();
    act(() => setGarminForTest({ days, synthetic: false, status: { lastOk: iso(5 * 3600e3), lastRun: iso(3600e3), lastError: 'x' } }));
    expect(screen.getByText(/last Garmin sync failed/)).toBeTruthy();
  });

  it('sample data is labelled, and the tab never writes anything to the lift log data', () => {
    renderApp({ v: 1, exercises: [], workouts: [], sessions: [] });
    const before = localStorage.getItem('liftlog.v1');
    act(() => setGarminForTest({ days: { [lastDays(1)[0]]: day({ steps: 5 }) }, synthetic: true }));
    tab('Health');
    expect(screen.getByText(/Sample data\./)).toBeTruthy();
    expect(localStorage.getItem('liftlog.v1')).toBe(before);
  });
});
