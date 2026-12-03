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
