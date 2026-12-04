import { renderApp, screen, fireEvent, click, tab, setValue, getDb, DRAFT_KEY } from '../test/helpers';
import { readDraft } from '../lib/storage';
import type { Db } from '../lib/types';

const db = (garminId?: string): Db => ({
  v: 1,
  exercises: [{ id: 'e1', name: 'Bench', unit: 'kg', label: '' }],
  workouts: [],
  sessions: [{
    id: 's1', workoutId: null, name: 'Strength day', date: '2026-12-01', created: 1,
    ...(garminId ? { garminId } : {}),
    entries: [{ exId: 'e1', sets: [{ reps: 5, weight: 60 }] }]
  }]
});
const openAndResave = () => {
  tab('History'); fireEvent.click(screen.getByText('Strength day'));
  setValue(screen.getAllByPlaceholderText('wt')[0], '62.5');          // a real edit
  click('Save changes');
};

describe('the garminId link on a saved workout', () => {
  it('is kept when you edit and re-save a linked workout', () => {
    renderApp(db('25260971215'));
    openAndResave();
    const s = getDb().sessions[0];
    expect(s.garminId).toBe('25260971215');
    expect(s.entries[0].sets[0].weight).toBe(62.5);                    // the edit itself was saved
  });

  it('is not invented for a workout that had none', () => {
    renderApp(db());
    openAndResave();
    expect('garminId' in getDb().sessions[0]).toBe(false);
  });

  it('is kept in the stored copy after the edit (survives a reload)', () => {
    renderApp(db('777'));
    openAndResave();
    expect(JSON.parse(localStorage.getItem('liftlog.v1')!).sessions[0].garminId).toBe('777');
  });
});

describe('the garminId link on an unfinished workout (draft)', () => {
  it('is kept when valid and ignored when not', () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ entries: [], date: '2026-12-01', garminId: '555' }));
    expect(readDraft()!.garminId).toBe('555');
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ entries: [], date: '2026-12-01', garminId: '../etc' }));
    expect('garminId' in readDraft()!).toBe(false);
  });

  it('a linked draft saved as a new workout stores the link', () => {
    renderApp(db());
    localStorage.setItem(DRAFT_KEY, JSON.stringify({
      entries: [{ exId: 'e1', sets: [{ reps: '5', weight: '70', done: true }] }], date: '2026-12-02', name: 'Retro', garminId: '999'
    }));
    tab('History'); tab('Workouts');                                   // redraw so the Resume banner appears
    click('Resume'); click('Finish & save');
    const saved = getDb().sessions.find(s => s.name === 'Retro')!;
    expect(saved.garminId).toBe('999');
    expect(saved.date).toBe('2026-12-02');
  });
});
