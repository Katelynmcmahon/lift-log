import { renderApp, screen, fireEvent, click, tab, pick, startEmptyWorkout, setValue, S, kg, mkDb } from '../test/helpers';

const twoLogs = () => mkDb([S('a', '2026-11-01', 'bench', [kg(60)]), S('b', '2026-11-08', 'bench', [kg(70)]), S('c', '2026-11-15', 'bench', [kg(65)])]);
const notes = () => [...document.querySelectorAll('.prnote')].map(n => n.textContent ?? '');
/** Start a workout, add Bench (prefilled from the last log), set the weight of set 1, optionally tick it. */
function liveBench(data: unknown, weight: string, done: boolean) {
  renderApp(data); startEmptyWorkout(); pick('bench');
  const w = screen.getAllByPlaceholderText('wt')[0];
  setValue(w, weight);
  if (done) click('Mark set 1 done');
}

describe('PR highlighting in the UI', () => {
  it('History marks only the exercises that set a PR', () => {
    renderApp(mkDb([S('a', '2026-11-01', 'bench', [kg(60)]), S('b', '2026-11-08', 'bench', [kg(70)])]));
    tab('History');
    const marked = screen.getAllByText(/🏆/);
    expect(marked).toHaveLength(1);
    expect(marked[0].textContent).toMatch(/70/);
  });

  it('graph: PR points are gold in Top set mode and tapping one says PR; none in Volume mode', () => {
    renderApp(twoLogs());
    tab('Exercises'); fireEvent.click(screen.getByText('Bench'));
    expect(document.querySelectorAll('circle.pt.pr')).toHaveLength(1);           // only 70 beat the earlier best (65 did not)
    expect(screen.getByText('Gold dots = personal bests')).toBeInTheDocument();
    fireEvent.click(document.querySelector('[data-act=pt][data-i="1"]')!);
    expect(document.getElementById('chartbox')).toHaveTextContent('🏆 PR');
    click('Volume');
    expect(document.querySelectorAll('circle.pt.pr')).toHaveLength(0);
    expect(screen.queryByText('Gold dots = personal bests')).toBeNull();
  });

  it('live: a ticked set that beats the best shows a PR note with the previous best', () => {
    liveBench(mkDb([S('a', '2026-11-01', 'bench', [kg(60)])]), '62.5', true);
    expect(notes()).toHaveLength(1);
    expect(notes()[0]).toMatch(/New PR: 62\.5 kg.*previous best 60/);
  });

  it('live: unticked, equal or lighter sets show nothing', () => {
    const data = mkDb([S('a', '2026-11-01', 'bench', [kg(60)])]);
    liveBench(data, '80', false); expect(notes()).toHaveLength(0);
  });
  it('live: equal weight shows nothing', () => { liveBench(mkDb([S('a', '2026-11-01', 'bench', [kg(60)])]), '60', true); expect(notes()).toHaveLength(0); });
  it('live: lighter weight shows nothing', () => { liveBench(mkDb([S('a', '2026-11-01', 'bench', [kg(60)])]), '50', true); expect(notes()).toHaveLength(0); });

  it('live: the first-ever log of an exercise shows nothing', () => {
    renderApp(mkDb([])); startEmptyWorkout(); pick('bench');
    setValue(screen.getAllByPlaceholderText('wt')[0], '100'); setValue(screen.getAllByPlaceholderText('reps')[0], '5');
    click('Mark set 1 done');
    expect(notes()).toHaveLength(0);
  });

  it('live: editing the first saved log does not compare it with itself', () => {
    renderApp(mkDb([S('a', '2026-11-01', 'bench', [kg(60)]), S('b', '2026-11-08', 'bench', [kg(70)])]));
    tab('History');
    fireEvent.click(screen.getAllByText('a')[0]);
    expect(notes()).toHaveLength(0);
  });
  it('live: editing a later log still sees the earlier best', () => {
    renderApp(mkDb([S('a', '2026-11-01', 'bench', [kg(60)]), S('b', '2026-11-08', 'bench', [kg(70)])]));
    tab('History');
    fireEvent.click(screen.getAllByText('b')[0]);
    expect(notes()).toHaveLength(1);
  });

  it('PRs are never stored in the data', () => {
    renderApp(twoLogs());
    expect(JSON.stringify(JSON.parse(localStorage.getItem('liftlog.v1')!))).not.toMatch(/"pr"/i);
  });
});
