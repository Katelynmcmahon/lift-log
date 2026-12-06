import { renderApp, screen, act, startEmptyWorkout, setValue, mkDb, S, kg, fireEvent } from '../test/helpers';
import { setGarminForTest } from '../garmin/store';
import { METRIC_KEYS, type DayValues } from '../garmin/types';
import { today } from '../lib/format';

const day = (over: Partial<DayValues>): DayValues => ({ ...(Object.fromEntries(METRIC_KEYS.map(k => [k, null])) as unknown as DayValues), ...over });
const strip = () => document.querySelector('[data-f="ctx"]');

describe('Garmin context strip on the workout screen', () => {
  afterEach(() => act(() => setGarminForTest(null)));

  it('shows that day’s numbers and follows the date field', () => {
    renderApp(); act(() => setGarminForTest({ synthetic: false, days: { [today()]: day({ sleep_score: 82, bb_highest: 74 }), '2026-11-01': day({ sleep_score: 60 }) } }));
    startEmptyWorkout();
    expect(strip()!.textContent).toBe('Sleep 82 · Body battery 74');
    setValue(document.querySelector('[data-f="sdate"]') as HTMLElement, '2026-11-01');
    expect(strip()!.textContent).toBe('Sleep 60');
    setValue(document.querySelector('[data-f="sdate"]') as HTMLElement, '2026-10-01');
    expect(strip()).toBeNull();
  });

  it('is absent when there is no Garmin data, and also shows when editing an old workout', () => {
    renderApp(mkDb([S('s1', '2026-12-01', 'bench', [kg(80)])]));
    act(() => setGarminForTest({ synthetic: false, days: { '2026-12-01': day({ resting_hr: 52 }) } }));
    fireEvent.click(screen.getByText('History'));
    fireEvent.click(screen.getByText('s1'));
    expect(strip()!.textContent).toBe('Resting HR 52 bpm');
  });
});
