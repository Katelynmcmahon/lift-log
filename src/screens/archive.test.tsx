import { renderApp, screen, fireEvent, click, tab, startEmptyWorkout, getDb } from '../test/helpers';
import type { Db } from '../lib/types';

const base = (): Db => ({
  v: 1,
  exercises: [{ id: 'e1', name: 'Bench', unit: 'kg', label: '' }, { id: 'e2', name: 'Row', unit: 'kg', label: '' }],
  workouts: [{ id: 'w1', name: 'Push', items: [{ exId: 'e1', sets: 3, reps: 8 }, { exId: 'e2', sets: 3, reps: 8 }] }],
  sessions: [
    { id: 's1', workoutId: null, name: 'A', date: '2026-11-01', created: 1, entries: [{ exId: 'e1', sets: [{ reps: 8, weight: 60 }] }, { exId: 'e2', sets: [{ reps: 8, weight: 50 }] }] },
    { id: 's2', workoutId: null, name: 'B', date: '2026-11-08', created: 2, entries: [{ exId: 'e1', sets: [{ reps: 8, weight: 62.5 }] }] }
  ]
});
const archivedBase = () => { const d = base(); d.exercises[0] = { ...d.exercises[0], archived: true }; return d; };
const open = (name: string) => { tab('Exercises'); fireEvent.click(screen.getByText(name)); };
const pickerOptions = () => [...screen.getByLabelText('Add exercise').querySelectorAll('option')].map(o => o.textContent);

describe('archiving exercises', () => {
  it('archive hides the exercise from the picker and list but keeps its history', () => {
    renderApp(base());
    open('Bench'); click('Edit'); click('Archive exercise');
    expect(getDb().exercises.find(e => e.id === 'e1')!.archived).toBe(true);
    expect(getDb().sessions).toHaveLength(2);
    expect(screen.queryByText('Bench')).toBeNull();                              // gone from the main list
    tab('Workouts'); startEmptyWorkout();
    expect(pickerOptions().join('|')).not.toMatch(/Bench/);
    expect(pickerOptions().join('|')).toMatch(/Row/);
  });

  it('archived section is collapsed, expands, and the graph still works', () => {
    renderApp(archivedBase());
    tab('Exercises');
    expect(screen.getByText('Show archived (1)')).toBeInTheDocument();
    expect(screen.queryByText('Bench')).toBeNull();
    click('Show archived (1)');
    expect(screen.getByText('Hide archived (1)')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Bench'));
    expect(screen.getByText(/Archived – hidden/)).toBeInTheDocument();
    expect(document.querySelector('#chartbox svg')).not.toBeNull();
  });

  it('past workouts still show the archived exercise', () => {
    renderApp(archivedBase()); tab('History');
    expect(screen.getAllByText(/Bench.*8 × 60kg/).length).toBeGreaterThan(0);
  });

  it('restore brings it back', () => {
    renderApp(archivedBase());
    tab('Exercises'); click('Show archived (1)'); fireEvent.click(screen.getByText('Bench'));
    click('Restore'); click('Back');
    expect('archived' in getDb().exercises.find(e => e.id === 'e1')!).toBe(false);
    tab('Workouts'); startEmptyWorkout();
    expect(pickerOptions().join('|')).toMatch(/Bench/);
  });

  it('delete is only offered for archived exercises, and refused otherwise', () => {
    const t = renderApp(base());
    open('Bench'); click('Edit');
    expect(screen.queryByText(/Delete permanently/)).toBeNull();
    expect(screen.getByText('Archive exercise')).toBeInTheDocument();
    expect(t.confirms).toHaveLength(0);
    expect(getDb().exercises).toHaveLength(2);
  });

  it('permanent delete of an archived exercise warns with the workout count, then erases', () => {
    const t = renderApp(archivedBase());
    tab('Exercises'); click('Show archived (1)'); fireEvent.click(screen.getByText('Bench'));
    click('Edit'); click(/Delete permanently/);
    expect(t.confirms.some(m => /Bench.*2 workouts.*all your devices/.test(m))).toBe(true);
    expect(getDb().exercises.map(e => e.id)).toEqual(['e2']);
    expect(getDb().sessions.map(s => s.id)).toEqual(['s1']);                    // s2 had only Bench
  });

  it('declining the delete confirm keeps everything', () => {
    renderApp(archivedBase(), { confirm: false });
    tab('Exercises'); click('Show archived (1)'); fireEvent.click(screen.getByText('Bench'));
    click('Edit'); click(/Delete permanently/);
    expect(getDb().exercises).toHaveLength(2);
    expect(getDb().sessions).toHaveLength(2);
  });

  it('starting a saved routine skips archived exercises', () => {
    renderApp(archivedBase());
    click('Start workout', 1);                                                  // the routine's button (first one is "Today's workout")
    expect(screen.queryByText('Bench')).toBeNull();
    expect(screen.getByText('Row')).toBeInTheDocument();
  });
});
