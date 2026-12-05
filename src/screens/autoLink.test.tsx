import { renderApp, screen, fireEvent, click, tab, act, getDb, mkDb, S, kg, pick, setValue, ticks, startEmptyWorkout, commit } from '../test/helpers';
import { cleanup } from '@testing-library/react';
import { setActivitiesForTest } from '../garmin/activities';
import type { GarminActivity } from '../garmin/types';

const A = (id: string, date: string, over: Partial<GarminActivity> = {}): GarminActivity =>
  ({ id, type: 'strength_training', date, start: '18:00', durationSec: 2880, calories: 123, avgHr: 89, maxHr: 137, distanceM: 0, ...over });
// synthetic: true is how the preview/dev app runs (no cloud): auto-linking is allowed there, and only there, besides a synced live app
const arrive = (acts: GarminActivity[]) => act(() => setActivitiesForTest({ activities: acts, synthetic: true }));
const open = (db: ReturnType<typeof mkDb>, acts: GarminActivity[]) => { renderApp(db); arrive(acts); tab('History'); };
const sess = (id: string) => getDb().sessions.find(s => s.id === id)!;
const oneDay = () => mkDb([S('s1', '2026-12-01', 'bench', [kg(80)])]);

describe('Garmin workouts link by themselves (unambiguous case only)', () => {
  it('when the activity arrives, the one logged workout that day is linked and shown as one entry', () => {
    open(oneDay(), [A('g1', '2026-12-01')]);
    expect(sess('s1').garminId).toBe('g1');
    expect(screen.queryByText('Strength workout (Garmin)')).toBeNull();           // merged, not a second row
    expect(screen.getByText(/Garmin: 18:00/)).toBeTruthy();
    expect(screen.queryByText(/matched by date only/)).toBeNull();
    expect(sess('s1').entries[0].sets).toEqual([kg(80)]);                         // her sets are untouched
  });

  it('a workout logged AFTER the activity (retrospectively) links on save', () => {
    renderApp(mkDb([])); arrive([A('g1', '2026-12-01')]);
    startEmptyWorkout();
    setValue(document.querySelector('[data-f="sdate"]') as HTMLElement, '2026-12-01');
    pick('bench');
    setValue(screen.getAllByPlaceholderText('reps')[0], '5'); setValue(screen.getAllByPlaceholderText('wt')[0], '70');
    fireEvent.click(ticks()[0]);
    click('Finish & save');
    expect(getDb().sessions).toHaveLength(1);
    expect(getDb().sessions[0].garminId).toBe('g1');
  });

  it('does nothing for other days, other activity types, or a workout with no logged sets', () => {
    open(oneDay(), [A('g2', '2026-12-02'), A('r1', '2026-12-01', { type: 'running' })]);
    expect('garminId' in sess('s1')).toBe(false);
    cleanup();
    const empty = mkDb([{ ...S('s1', '2026-12-01', 'bench', []), entries: [] }]);
    open(empty, [A('g1', '2026-12-01')]);
    expect('garminId' in sess('s1')).toBe(false);
  });

  it('never guesses: two logged workouts that day get a chooser instead, and choosing links it', () => {
    open(mkDb([S('s1', '2026-12-01', 'bench', [kg(80)], 1), S('s2', '2026-12-01', 'pull', [kg(0)], 2)]), [A('g1', '2026-12-01')]);
    expect('garminId' in sess('s1')).toBe(false); expect('garminId' in sess('s2')).toBe(false);
    const chooser = screen.getByLabelText('Link to a logged workout') as HTMLSelectElement;
    expect([...chooser.options].map(o => o.text.replace(/ \(.*/, '')).sort()).toEqual(['Link to…', 's1', 's2']);
    fireEvent.change(chooser, { target: { value: 's2' } });
    expect(sess('s2').garminId).toBe('g1');
    expect('garminId' in sess('s1')).toBe(false);
  });

  it('Unlink asks first, removes the link, and the pair is NOT linked again by itself', () => {
    open(oneDay(), [A('g1', '2026-12-01')]);
    fireEvent.click(screen.getByRole('button', { name: 'Unlink' }));              // renderApp's confirm() answers yes
    expect('garminId' in sess('s1')).toBe(false);
    expect(sess('s1').garminSkip).toEqual(['g1']);
    arrive([A('g1', '2026-12-01')]);                                              // the same data arrives again (next sync)
    expect('garminId' in sess('s1')).toBe(false);
    expect(screen.getByText('Strength workout (Garmin)')).toBeTruthy();           // shown on its own, with the choices
    expect(screen.getByRole('button', { name: 'Log this workout' })).toBeTruthy();
    arrive([A('g1', '2026-12-01'), A('g3', '2026-12-01', { start: '07:00' })]);   // a different activity: two activities = ambiguous, still no guess
    expect('garminId' in sess('s1')).toBe(false);
  });

  it('declining the Unlink confirmation changes nothing', () => {
    open(oneDay(), [A('g1', '2026-12-01')]);
    (window.confirm as unknown as { mockImplementation: (f: () => boolean) => void }).mockImplementation(() => false);
    fireEvent.click(screen.getByRole('button', { name: 'Unlink' }));
    expect(sess('s1').garminId).toBe('g1');
  });

  it('changing a linked workout’s date drops the link (and it does not jump to another activity)', () => {
    open(oneDay(), [A('g1', '2026-12-01')]);
    fireEvent.click(screen.getByText('s1'));                                       // open it
    setValue(document.querySelector('[data-f="sdate"]') as HTMLElement, '2026-12-05');
    click('Save changes');
    expect('garminId' in sess('s1')).toBe(false);
    expect(sess('s1').date).toBe('2026-12-05');
    expect('garminSkip' in sess('s1')).toBe(false);                                // a date change is not an "unlink"
    tab('History');
    expect(screen.getByText('Strength workout (Garmin)')).toBeTruthy();
  });

  it('editing a linked workout without changing the date keeps the link', () => {
    open(oneDay(), [A('g1', '2026-12-01')]);
    fireEvent.click(screen.getByText('s1'));
    setValue(screen.getAllByPlaceholderText('wt')[0], '82.5');
    click('Save changes');
    expect(sess('s1').garminId).toBe('g1');
    expect(sess('s1').entries[0].sets[0].weight).toBe(82.5);
  });
});

describe('Log this workout', () => {
  it('opens a new workout on the activity’s date and, once it has a set, saves it linked', () => {
    renderApp(mkDb([])); arrive([A('g1', '2026-12-01')]); tab('History');
    click('Log this workout');
    expect((document.querySelector('[data-f="sdate"]') as HTMLInputElement).value).toBe('2026-12-01');
    expect((document.querySelector('[data-f="sname"]') as HTMLInputElement).value).toBe('Strength');
    click('Finish & save');                                                        // no set yet
    expect(getDb().sessions).toHaveLength(0);
    pick('bench');
    setValue(screen.getAllByPlaceholderText('reps')[0], '5'); setValue(screen.getAllByPlaceholderText('wt')[0], '60');
    fireEvent.click(ticks()[0]);
    click('Finish & save');
    expect(getDb().sessions).toHaveLength(1);
    expect(getDb().sessions[0]).toMatchObject({ date: '2026-12-01', name: 'Strength', garminId: 'g1' });
    tab('History');
    expect(screen.queryByText('Strength workout (Garmin)')).toBeNull();            // now one linked entry
  });

  it('asks before replacing an unfinished workout, and keeps it if you say no', () => {
    renderApp(mkDb([]), { confirm: false }); arrive([A('g1', '2026-12-01')]);
    localStorage.setItem('liftlog.draft.v1', JSON.stringify({ entries: [], date: '2026-11-30', name: 'Mine' }));
    tab('History'); click('Log this workout');
    expect(JSON.parse(localStorage.getItem('liftlog.draft.v1')!).name).toBe('Mine');
    expect(screen.queryByText('Finish & save')).toBeNull();                         // did not open
  });
});

describe('saving an open edit screen never undoes a link written meanwhile', () => {
  it('a link written while the screen is open is kept on save', () => {
    renderApp(oneDay());                                   // no activities yet: not linked
    tab('History'); fireEvent.click(screen.getByText('s1'));
    arrive([A('g1', '2026-12-01')]);                       // the activity arrives while the edit screen is open: auto-linked
    expect(sess('s1').garminId).toBe('g1');
    setValue(screen.getAllByPlaceholderText('wt')[0], '82.5');
    click('Save changes');
    expect(sess('s1').garminId).toBe('g1');
    expect(sess('s1').entries[0].sets[0].weight).toBe(82.5);
  });
  it('an unlink made meanwhile (e.g. on another device) is kept on save', () => {
    open(oneDay(), [A('g1', '2026-12-01')]);
    fireEvent.click(screen.getByText('s1'));               // screen opened while linked
    act(() => { commit({ ...getDb(), sessions: [{ ...sess('s1'), garminId: undefined, garminSkip: ['g1'] }] }); });
    setValue(screen.getAllByPlaceholderText('wt')[0], '82.5');
    click('Save changes');
    expect(sess('s1').garminId).toBeUndefined();
    expect(sess('s1').garminSkip).toEqual(['g1']);
  });
});
