import { renderApp, screen, fireEvent, click, tab, pick, startEmptyWorkout, ticks, tickedCount, getDb, DRAFT_KEY } from '../test/helpers';
import type { Db } from '../lib/types';

const base = (): Db => ({
  v: 1,
  exercises: [{ id: 'e1', name: 'Bench', unit: 'kg', label: '' }],
  workouts: [],
  sessions: [{ id: 's0', workoutId: null, name: 'Old', date: '2026-11-01', created: 1, entries: [{ exId: 'e1', sets: [{ reps: 8, weight: 60 }, { reps: 8, weight: 60 }] }] }]
});
const startBench = () => { startEmptyWorkout(); pick('e1'); };
const newSession = () => getDb().sessions.find(s => s.id !== 's0')!;

describe('set ticks', () => {
  it('sets prefilled from last time start unticked', () => {
    renderApp(base()); startBench();
    expect(ticks()).toHaveLength(2);
    expect(tickedCount()).toBe(0);
    expect(screen.getAllByPlaceholderText('reps').map(i => (i as HTMLInputElement).value)).toEqual(['8', '8']);
  });

  it('only ticked sets are saved, you are warned about the rest, and the saved shape has no tick field', () => {
    const t = renderApp(base()); startBench();
    click('Mark set 1 done');
    expect(tickedCount()).toBe(1);
    click('Finish & save');
    expect(t.confirms.some(m => /1 set isn’t ticked/.test(m))).toBe(true);
    expect(newSession().entries[0].sets).toEqual([{ reps: 8, weight: 60 }]);
  });

  it('declining the confirm keeps you on the workout and saves nothing', () => {
    renderApp(base(), { confirm: false }); startBench();
    click('Mark set 1 done'); click('Finish & save');
    expect(getDb().sessions).toHaveLength(1);
    expect(screen.getByText('Finish & save')).toBeInTheDocument();
  });

  it('nothing ticked: nothing saved, and you are told why', () => {
    renderApp(base()); startBench(); click('Finish & save');
    expect(getDb().sessions).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('Tick the sets you completed');
  });

  it('all ticked saves everything with no prompt', () => {
    const t = renderApp(base()); startBench();
    click('Mark set 1 done'); click('Mark set 2 done'); click('Finish & save');
    expect(t.confirms).toHaveLength(0);
    expect(newSession().entries[0].sets).toHaveLength(2);
  });

  it('editing an existing log shows its sets already ticked and saves unchanged', () => {
    const t = renderApp(base());
    tab('History'); fireEvent.click(screen.getByText('Old'));
    expect(tickedCount()).toBe(2);
    click('Save changes');
    expect(getDb().sessions[0].entries[0].sets).toHaveLength(2);
    expect(t.confirms).toHaveLength(0);
  });

  it('an added set starts unticked and the tick state survives in the draft', () => {
    renderApp(base()); startBench();
    click('Mark set 1 done'); click('＋ Add set');
    expect(ticks()).toHaveLength(3);
    expect(tickedCount()).toBe(1);
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY)!);
    expect(draft.entries[0].sets.map((s: { done: boolean }) => s.done)).toEqual([true, false, false]);
  });
});
