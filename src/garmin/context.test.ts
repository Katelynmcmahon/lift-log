import { contextItems } from './context';
import { METRIC_KEYS, type DayValues, type GarminDays } from './types';

const day = (over: Partial<DayValues>): DayValues => ({ ...(Object.fromEntries(METRIC_KEYS.map(k => [k, null])) as unknown as DayValues), ...over });
const text = (d: GarminDays, date: string) => contextItems(d, date).map(i => i.label + ' ' + i.value).join(' · ');

describe('contextItems', () => {
  it('lists sleep, body battery, resting HR and stress in a fixed order, rounded', () => {
    const d = { '2026-12-01': day({ sleep_score: 81.6, bb_highest: 74, resting_hr: 52.2, stress_avg: 31 }) };
    expect(text(d, '2026-12-01')).toBe('Sleep 82 · Body battery 74 · Resting HR 52 bpm · Stress 31');
  });
  it('leaves out missing values and shows a real zero', () => {
    expect(text({ a: day({ sleep_score: null, stress_avg: 0 }) }, 'a')).toBe('Stress 0');
  });
  it('is empty for a day with no data', () => {
    expect(contextItems({}, '2026-12-01')).toEqual([]);
    expect(contextItems({ x: day({}) }, 'x')).toEqual([]);
  });
});
