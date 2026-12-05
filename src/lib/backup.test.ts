import { exportable } from './backup';
import type { Db } from './types';

const db: Db = {
  v: 1, exercises: [{ id: 'e1', name: 'Bench', unit: 'kg', label: '' }], workouts: [],
  sessions: [
    { id: 's1', workoutId: null, name: 'Push', date: '2026-12-01', entries: [{ exId: 'e1', sets: [{ reps: 5, weight: 80 }] }], garminId: '25260971215' },
    { id: 's2', workoutId: null, name: 'Pull', date: '2026-12-02', entries: [] }
  ]
};

describe('exportable (backup file contents)', () => {
  it('leaves garminId out of every session but keeps everything else', () => {
    const out = exportable(db);
    expect(out.sessions.some(s => 'garminId' in s)).toBe(false);
    expect(JSON.stringify(out)).not.toContain('25260971215');
    expect(out.sessions[0]).toEqual({ id: 's1', workoutId: null, name: 'Push', date: '2026-12-01', entries: db.sessions[0].entries });
    expect(out.exercises).toEqual(db.exercises);
  });
  it('does not change the live data', () => {
    exportable(db);
    expect(db.sessions[0].garminId).toBe('25260971215');
  });
});
