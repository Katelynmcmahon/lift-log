import { cleanActivity, cleanActivitiesMonth, MAX_ACTIVITIES_PER_MONTH } from './validate';

const good = (over: Record<string, unknown> = {}) => ({
  id: 'syn-1', type: 'strength_training', date: '2026-12-01', start: '19:35',
  durationSec: 2880, calories: 123, avgHr: 89, maxHr: 137, distanceM: 0, ...over
});

describe('cleanActivity', () => {
  it('keeps a good activity with exactly the nine known fields', () => {
    expect(cleanActivity({ ...good(), name: 'Somewhere', lat: 1 })).toEqual(good());
  });
  it('missing optional fields become null', () => {
    expect(cleanActivity({ id: 'a', date: '2026-12-01' })).toEqual({
      id: 'a', date: '2026-12-01', type: null, start: null, durationSec: null, calories: null, avgHr: null, maxHr: null, distanceM: null });
  });
  it('drops entries without a usable id or a real calendar date', () => {
    for (const bad of [null, 5, 'x', [], {}, good({ id: 'has space' }), good({ id: 'x'.repeat(65) }), good({ id: '' }),
      good({ date: '2026-02-30' }), good({ date: 'nope' }), good({ date: undefined })])
      expect(cleanActivity(bad)).toBeNull();
  });
  it('a safe-integer numeric id becomes a string; floats and unsafe ids are dropped', () => {
    expect(cleanActivity(good({ id: 123 }))!.id).toBe('123');
    expect(cleanActivity(good({ id: 1.5 }))).toBeNull();
    expect(cleanActivity(good({ id: 2 ** 60 }))).toBeNull();
    expect(cleanActivity(good({ id: -1 }))).toBeNull();
  });
  it('start must be strict HH:MM', () => {
    expect(cleanActivity(good({ start: '07:05' }))!.start).toBe('07:05');
    for (const s of ['19:35:10', '24:00', '7:5', '19:60', '', null, 1935]) expect(cleanActivity(good({ start: s }))!.start).toBeNull();
  });
  it('numbers are bounded; out-of-range, NaN and strings become null (never clamped or coerced)', () => {
    const a = cleanActivity(good({ durationSec: -1, calories: 1e9, avgHr: 5, maxHr: 999, distanceM: '5000' }))!;
    expect([a.durationSec, a.calories, a.avgHr, a.maxHr, a.distanceM]).toEqual([null, null, null, null, null]);
    expect(cleanActivity(good({ avgHr: NaN, durationSec: Infinity }))).toMatchObject({ avgHr: null, durationSec: null });
    expect(cleanActivity(good({ distanceM: 0, calories: 0 }))).toMatchObject({ distanceM: 0, calories: 0 });
  });
  it('type is trimmed, lower-cased, capped at 40 and null when empty; markup stays inert text', () => {
    expect(cleanActivity(good({ type: '  Tennis_V2 ' }))!.type).toBe('tennis_v2');
    expect(cleanActivity(good({ type: 'x'.repeat(200) }))!.type).toHaveLength(40);
    expect(cleanActivity(good({ type: '   ' }))!.type).toBeNull();
    expect(cleanActivity(good({ type: 5 }))!.type).toBeNull();
    expect(cleanActivity(good({ type: '<img onerror=x>' }))!.type).toBe('<img onerror=x>');   // kept as text; label.ts reduces it
  });
});

describe('cleanActivitiesMonth', () => {
  it('rejects bad doc ids and shapes', () => {
    for (const [id, d] of [['_status', { activities: [] }], ['2026-12', null], ['2026-12', { activities: 'x' }], ['2026-12', { activities: {} }], ['junk', { activities: [] }]] as const)
      expect(cleanActivitiesMonth(id, d)).toBeNull();
    expect(cleanActivitiesMonth('2026-12', { activities: [] })).toEqual([]);
  });
  it('drops activities from another month, non-objects, and duplicate ids', () => {
    const out = cleanActivitiesMonth('2026-12', { activities: [good(), good({ id: 'syn-2', date: '2026-11-30' }), 'x', null, good({ type: 'running' }), good({ id: 'syn-3' })] })!;
    expect(out.map(a => a.id)).toEqual(['syn-1', 'syn-3']);
    expect(out[0].type).toBe('strength_training');                       // first occurrence wins
  });
  it('ids like __proto__ and constructor are harmless', () => {
    const out = cleanActivitiesMonth('2026-12', { activities: [good({ id: '__proto__' }), good({ id: '__proto__' }), good({ id: 'constructor' })] })!;
    expect(out.map(a => a.id)).toEqual(['__proto__', 'constructor']);
    expect(({} as Record<string, unknown>).id).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'id')).toBe(false);
  });
  it('caps at 500 BEFORE cleaning: entries past the cap are never even read', () => {
    const booby = { get id(): string { throw new Error('read past the cap'); } };
    const many: unknown[] = Array.from({ length: 500 }, (_, i) => good({ id: 'syn-' + i }));
    many.push(booby, booby, booby);
    expect(cleanActivitiesMonth('2026-12', { activities: many })!).toHaveLength(MAX_ACTIVITIES_PER_MONTH);
    expect(cleanActivitiesMonth('2026-12', { activities: Array.from({ length: 100_000 }, () => 'junk') })).toEqual([]);
  });});
