import { renderApp, screen, fireEvent, click, tab, act, commit, getDb, quietConsole, S, kg, mkDb } from '../test/helpers';
import { waitFor } from '@testing-library/react';
import { readDraft } from '../lib/storage';
import { DRAFT_KEY } from '../test/helpers';

const bad = () => ({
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
    { id: 's4', date: 'garbage', entries: [] }
  ]
});
const crashed = () => !!screen.queryByText('Something went wrong');

describe('bad data never breaks the app', () => {
  it('every tab and the exercise screen render with corrupt stored data', () => {
    renderApp(bad());
    for (const name of ['History', 'Exercises', 'Workouts', 'Sync'] as const) { tab(name); expect(crashed()).toBe(false); }
    tab('Exercises'); fireEvent.click(screen.getByText('Bench'));
    expect(crashed()).toBe(false);
  });

  it('a crafted id cannot inject markup', () => {
    renderApp(bad());
    tab('Exercises');
    expect(document.querySelector('img')).toBeNull();
  });

  it('a runtime error shows the recovery screen, and Repair removes the bad record', () => {
    quietConsole();
    renderApp(mkDb([S('a', '2026-11-01', 'bench', [kg(60)])]));
    tab('History');
    act(() => { commit({ ...getDb(), sessions: [...getDb().sessions, { id: 'zz', date: 5, entries: null } as never] }); });
    expect(crashed()).toBe(true);
    click('Repair data (drops unreadable records)');
    expect(crashed()).toBe(false);
    expect(getDb().sessions.some(s => s.id === 'zz')).toBe(false);
    expect(getDb().sessions).toHaveLength(1);
  });

  it('"Back to home" leaves the recovery screen', () => {
    quietConsole();
    renderApp(mkDb([S('a', '2026-11-01', 'bench', [kg(60)])]));
    tab('History');
    act(() => { commit({ ...getDb(), sessions: [...getDb().sessions, { id: 'zz', date: 5, entries: null } as never] }); });
    expect(crashed()).toBe(true);
    act(() => { commit({ ...getDb(), sessions: getDb().sessions.filter(s => s.id !== 'zz') }); });
    click('Back to home');
    expect(crashed()).toBe(false);
    expect(screen.getByText('Today’s workout')).toBeInTheDocument();
  });

  it('import skips unreadable records and keeps good ones', async () => {
    const t = renderApp(mkDb([]));
    tab('Sync');
    const file = new File([JSON.stringify({ exercises: [{ id: 'a', name: 'Squat', unit: 'kg' }, { id: 'bad id!' }], workouts: [], sessions: [] })], 'x.json');
    fireEvent.change(document.getElementById('importfile')!, { target: { files: [file] } });
    await waitFor(() => expect(t.confirms.some(m => /1 unreadable record/.test(m))).toBe(true));
    expect(getDb().exercises.map(e => e.id)).toEqual(['a']);
  });

  it('a file that is not a Lift Log export is rejected without changing anything', async () => {
    const alertSpy = renderApp(mkDb([S('a', '2026-11-01', 'bench', [kg(60)])]));
    void alertSpy;
    tab('Sync');
    const file = new File(['{"hello":1}'], 'x.json');
    fireEvent.change(document.getElementById('importfile')!, { target: { files: [file] } });
    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    expect(getDb().sessions).toHaveLength(1);
  });
});

describe('unfinished-workout draft', () => {
  it('a corrupt draft is repaired instead of crashing', () => {
    renderApp(mkDb([]));
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ entries: [{ exId: 'e1', sets: 'x' }, 5], date: 7 }));
    expect(readDraft()!.entries).toHaveLength(1);
    expect(readDraft()!.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('garbage is ignored', () => {
    localStorage.setItem(DRAFT_KEY, '{not json');
    expect(readDraft()).toBeNull();
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ nope: 1 }));
    expect(readDraft()).toBeNull();
  });
});
