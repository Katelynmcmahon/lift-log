import { cleanDb, cleanRecord } from './sanitize';

const bad = {
  v: 1,
  exercises: [
    { id: 'e1', name: 'Bench', unit: 'kg' },
    { id: '"><img src=x onerror=alert(1)>', name: 'evil', unit: 'kg' },
    null,
    { id: 'e2', name: 5, unit: 'zzz' }
  ],
  workouts: [{ id: 'w1', name: 'Push', items: [{ exId: 'e1', sets: '3', reps: 'x' }, null] }, { id: 'w2' }],
  sessions: [
    { id: 's1', name: 'ok', date: '2026-12-01', entries: [{ exId: 'e1', sets: [{ reps: 5, weight: '80' }] }] },
    { id: 's2', name: 'noentries', date: '2026-12-02' },
    { id: 's3', name: 'badsets', date: '2026-12-03', entries: [{ exId: 'e1' }, { exId: 'e1', sets: 'x' }, { exId: 'e1', sets: [null, { reps: 'a', weight: {} }] }] },
    { id: 's4', date: 'garbage', entries: [] },
    { id: 's5', date: '2026-02-31', created: 1764000000000, entries: [] },
    { id: 's1', date: '2026-12-04', entries: [] }
  ]
};

describe('cleanDb', () => {
  it('drops or repairs bad records', () => {
    const { db, dropped } = cleanDb(bad)!;
    expect(db.exercises.map(e => e.id)).toEqual(['e1', 'e2']);
    expect(db.exercises.find(e => e.id === 'e2')!.unit).toBe('kg');
    expect(db.sessions.every(s => Array.isArray(s.entries))).toBe(true);
    expect(db.sessions.map(s => s.id)).toEqual(['s1', 's2', 's3', 's5']);            // s4 (no usable date) and duplicate s1 gone
    expect(db.sessions.find(s => s.id === 's5')!.date).toBe('2025-11-24');            // impossible date repaired from `created`
    expect(dropped).toBeGreaterThan(0);
  });
  it('rejects things that are not a Lift Log export', () => {
    expect(cleanDb(null)).toBeNull();
    expect(cleanDb({ exercises: [] })).toBeNull();
    expect(cleanDb('x')).toBeNull();
  });
  it('passes valid data through unchanged', () => {
    const rec = { id: 'q', workoutId: null, name: 'W', date: '2026-12-01', created: 5, entries: [{ exId: 'a', sets: [{ reps: 5, weight: null }] }] };
    const input = { v: 1, exercises: [{ id: 'a', name: 'Squat', unit: 'bw', label: '' }], workouts: [], sessions: [rec] };
    const { db, dropped } = cleanDb(input)!;
    expect(db).toEqual(input);
    expect(dropped).toBe(0);
  });
});

describe('cleanRecord', () => {
  it('rejects slash ids (they would break a Firestore path) and unknown collections', () => {
    expect(cleanRecord('sessions', { date: '2026-01-01' }, 'a/b')).toBeNull();
    expect(cleanRecord('nope' as never, { id: 'x' })).toBeNull();
  });
  it('repairs a remote session with no entries array', () => {
    expect(cleanRecord('sessions', { date: '2026-01-01', entries: 5 }, 'ok1')!.entries).toEqual([]);
  });
  it('keeps archived only when it is exactly true', () => {
    expect(cleanRecord('exercises', { id: 'a', name: 'X', unit: 'kg', archived: true })!.archived).toBe(true);
    for (const junk of [false, 'true', 1, null]) expect('archived' in cleanRecord('exercises', { id: 'a', name: 'X', unit: 'kg', archived: junk })!).toBe(false);
  });
  it('clamps routine sets and reps and drops items without a valid exercise id', () => {
    const r = cleanRecord('workouts', { id: 'w', name: 'P', items: [{ exId: 'e', sets: '500', reps: '0' }, { exId: 'bad id' }] })!;
    expect(r.items).toEqual([{ exId: 'e', sets: 99, reps: 10 }]);
  });
});

describe('garminId (optional link to a watch activity)', () => {
  const session = (extra: object) => ({ id: 's1', name: 'x', date: '2026-12-01', entries: [], ...extra });
  const clean = (extra: object) => cleanRecord('sessions', session(extra))!;

  it('is kept when it is a valid id string', () => {
    expect(clean({ garminId: '25260971215' }).garminId).toBe('25260971215');
    expect(clean({ garminId: 'abc_DEF-123' }).garminId).toBe('abc_DEF-123');
  });
  it('is dropped (never crashes) when it is not a valid id string', () => {
    for (const bad of [25260971215, null, true, {}, [], '', 'a/b', '<img src=x>', 'has space', 'x'.repeat(65)])
      expect('garminId' in clean({ garminId: bad })).toBe(false);
  });
  it('is absent on sessions that have no link, so existing data is unchanged', () => {
    expect('garminId' in clean({})).toBe(false);
  });
  it('survives a whole-database clean (import / load)', () => {
    const { db } = cleanDb({ exercises: [], workouts: [], sessions: [session({ garminId: '123' }), session({ id: 's2' })] })!;
    expect(db.sessions.map(s => s.garminId)).toEqual(['123', undefined]);
  });
  it('on other collections it is only an unknown field', () => {
    // garminId is a session field: on other collections it is just an unknown field (kept verbatim, never interpreted)
    expect(cleanRecord('exercises', { id: 'e', name: 'X', unit: 'kg', garminId: '1' })).toMatchObject({ garminId: '1' });
  });
});

describe('unknown fields are preserved (an older app must not erase what a newer app wrote)', () => {
  const base = { id: 's1', name: 'Push', date: '2026-12-01', entries: [] };
  const clean = (extra: object) => cleanRecord('sessions', { ...base, ...extra })! as unknown as Record<string, unknown>;
  it('keeps small JSON-safe unknown fields on every collection', () => {
    expect(clean({ futureNote: 'hi', futureN: 3, futureB: false, futureNull: null, futureObj: { a: [1, 2] } }))
      .toMatchObject({ futureNote: 'hi', futureN: 3, futureB: false, futureNull: null, futureObj: { a: [1, 2] } });
    expect(cleanRecord('exercises', { id: 'e', name: 'X', unit: 'kg', rpe: 8 })).toMatchObject({ rpe: 8 });
    expect(cleanRecord('workouts', { id: 'w', name: 'X', items: [], tag: 'a' })).toMatchObject({ tag: 'a' });
  });
  it('known fields always win and are still validated', () => {
    const r = clean({ name: 5, entries: 'x', created: 'nope' });
    expect(r.name).toBe('Workout');
    expect(r.entries).toEqual([]);
    expect(cleanRecord('sessions', { ...base, date: 'garbage' })).toBeNull();   // still dropped, extras never rescue a bad record
  });
  it('drops dangerous, huge, odd-named or non-JSON values', () => {
    const polluted = JSON.parse('{"id":"s1","name":"x","date":"2026-12-01","entries":[],"__proto__":{"evil":1},"constructor":{"a":1},"ok":1}');
    const r = cleanRecord('sessions', polluted)! as unknown as Record<string, unknown>;
    expect(({} as Record<string, unknown>).evil).toBeUndefined();
    expect(Object.keys(r)).not.toContain('constructor');
    expect(Object.getPrototypeOf(r)).toBe(Object.prototype);
    expect(r.ok).toBe(1);
    const nestedBanned = JSON.parse('{"nested":{"__proto__":{"x":1}}}');
    const r2 = clean({ big: 'x'.repeat(3000), 'bad key': 1, '1abc': 1, fn: () => 1, deep: { a: { b: { c: { d: { e: 1 } } } } }, inf: Infinity, ...nestedBanned });
    for (const k of ['big', 'bad key', '1abc', 'fn', 'deep', 'inf']) expect(k in r2).toBe(false);
  });
  it('caps the number of unknown fields', () => {
    const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => ['f' + String(i).padStart(2, '0'), i]));
    expect(Object.keys(clean(many)).filter(k => k.startsWith('f')).length).toBe(20);
  });
  it('is stable: cleaning twice gives the same record', () => {
    const once = clean({ futureNote: 'hi', garminId: '123' });
    expect(cleanRecord('sessions', once)).toEqual(once);
  });
  it('survives cleanDb (import) too', () => {
    const { db } = cleanDb({ exercises: [], workouts: [], sessions: [{ ...base, future: 'keep' }] })!;
    expect((db.sessions[0] as unknown as Record<string, unknown>).future).toBe('keep');
  });
});

describe('unknown fields: only values Firestore accepts', () => {
  const clean = (extra: object) => cleanRecord('sessions', { id: 's1', name: 'x', date: '2026-12-01', entries: [], ...extra })! as unknown as Record<string, unknown>;
  it('drops arrays directly inside arrays', () => { expect('a' in clean({ a: [[1]] })).toBe(false); expect(clean({ a: [{ b: [1] }] }).a).toEqual([{ b: [1] }]); });
  it('drops nested keys Firestore rejects (empty, __x__) or that are not tame', () => {
    for (const key of ['', '__x__', 'bad key', '1a']) expect('o' in clean({ o: { [key]: 1 } })).toBe(false);
    expect(clean({ o: { fine_1: 1 } }).o).toEqual({ fine_1: 1 });
  });
});
