import { activityLabel, activityLine } from './label';
import type { GarminActivity } from './types';

const act = (over: Partial<GarminActivity> = {}): GarminActivity => ({
  id: 'syn-1', type: 'running', date: '2026-12-01', start: '19:35', durationSec: 2880, calories: 123, avgHr: 89, maxHr: 137, distanceM: 0, ...over });

describe('activityLabel', () => {
  it('known types', () => {
    expect([activityLabel('running'), activityLabel('strength_training'), activityLabel('tennis_v2'), activityLabel('breathwork')])
      .toEqual(['Run', 'Strength', 'Tennis', 'Breathwork']);
  });
  it('humanises unknown keys', () => {
    expect(activityLabel('trail_running')).toBe('Trail Running');
    expect(activityLabel('hiit_v2')).toBe('Hiit');
    expect(activityLabel('Some_Thing')).toBe('Some Thing');
  });
  it('markup becomes plain words; long text is capped; empty is "Activity"', () => {
    expect(activityLabel('<img onerror=x>')).toBe('Img Onerror X');
    expect(activityLabel('a'.repeat(200))).toHaveLength(24);
    for (const t of [null, undefined, '', '___', '<>']) expect(activityLabel(t)).toBe('Activity');
  });
  it('prototype property names are not treated as known labels', () => {
    for (const t of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) expect(typeof activityLabel(t)).toBe('string');
    expect(activityLabel('constructor')).toBe('Constructor');
  });
});

describe('activityLine', () => {
  it('formats the pieces and joins them', () => {
    expect(activityLine(act())).toBe('19:35 · 48 min · avg HR 89 · max 137 · 123 kcal');
  });
  it('hides zero and missing values (no "0 km" for lifting)', () => {
    expect(activityLine(act({ distanceM: 0, calories: 0 }))).not.toMatch(/\bkm\b|\b0 kcal|\d m\b/);
    expect(activityLine(act({ start: null, avgHr: null, maxHr: null, calories: null, distanceM: null }))).toBe('48 min');
  });
  it('distance: metres under 1 km, km with one decimal', () => {
    expect(activityLine(act({ distanceM: 800 }))).toContain('800 m');
    expect(activityLine(act({ distanceM: 5000 }))).toContain('5.0 km');
  });
  it('duration: minutes then hours', () => {
    expect(activityLine(act({ durationSec: 3900 }))).toContain('1 h 05 min');
    expect(activityLine(act({ durationSec: 3600 }))).toContain('1 h 00 min');
    expect(activityLine(act({ durationSec: 20 }))).toContain('1 min');
  });
  it('a zero duration or zero calories is never shown (the watch reports 0 for "unknown")', () => {
    const none = { start: null, durationSec: 0, calories: 0, avgHr: null, maxHr: null, distanceM: null };
    expect(activityLine(act(none))).toBe('No details');
    expect(activityLine(act({ ...none, calories: 300 }))).toBe('300 kcal');
    expect(activityLine(act({ ...none, durationSec: 600 }))).toBe('10 min');
  });
  it('nothing to show', () => {
    expect(activityLine(act({ start: null, durationSec: null, calories: null, avgHr: null, maxHr: null, distanceM: null }))).toBe('No details');
  });
});
