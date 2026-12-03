const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, crashed } = require('./helpers');

const S = (id, date, exId, sets, created) => ({ id, workoutId: null, name: id, date, created: created ?? Date.parse(date), entries: [{ exId, sets }] });
const kg = w => ({ reps: 5, weight: w });
const mk = sessions => ({
  v: 1,
  exercises: [
    { id: 'bench', name: 'Bench', unit: 'kg', label: '' },
    { id: 'pull', name: 'Pullup', unit: 'bw', label: '' },
    { id: 'plate', name: 'Plates', unit: 'other', label: 'plates' }
  ],
  workouts: [], sessions
});
// computePRs() -> {sessionId: [exId,...]}
const prs = t => { const m = t.raw('computePRs()'); const o = {}; for (const [k, v] of m) o[k] = [...v]; return o; };

test('first-ever log is not a PR; strictly heavier is; tie and lighter are not', () => {
  const t = boot(mk([S('a', '2026-11-01', 'bench', [kg(60)]), S('b', '2026-11-08', 'bench', [kg(62.5)]), S('c', '2026-11-15', 'bench', [kg(62.5)]), S('d', '2026-11-22', 'bench', [kg(50)])]));
  assert.deepEqual(prs(t), { b: ['bench'] });
});

test('a session with several sets is one PR, judged on its best set', () => {
  const t = boot(mk([S('a', '2026-11-01', 'bench', [kg(60)]), S('b', '2026-11-08', 'bench', [kg(40), kg(65), kg(70), kg(55)])]));
  assert.deepEqual(prs(t), { b: ['bench'] });
});

test('bodyweight uses most reps in a set (added weight ignored)', () => {
  const t = boot(mk([S('a', '2026-11-01', 'pull', [{ reps: 8, weight: null }]), S('b', '2026-11-08', 'pull', [{ reps: 9, weight: null }]), S('c', '2026-11-15', 'pull', [{ reps: 8, weight: 10 }])]));
  assert.deepEqual(prs(t), { b: ['pull'] });
});

test('custom-unit exercises never get PRs', () => {
  const t = boot(mk([S('a', '2026-11-01', 'plate', [kg(1)]), S('b', '2026-11-08', 'plate', [kg(9)])]));
  assert.deepEqual(prs(t), {});
});

test('back-dated log is judged by its date and can take PR status from a later log', () => {
  const base = [S('a', '2026-11-01', 'bench', [kg(60)]), S('c', '2026-11-15', 'bench', [kg(70)])];
  const t = boot(mk(base));
  assert.deepEqual(prs(t), { c: ['bench'] });
  t.E(`db.sessions.push(${JSON.stringify(S('b', '2026-11-08', 'bench', [kg(75)]))})`);   // logged late, dated in between
  assert.deepEqual(prs(t), { b: ['bench'] });                                               // c (70) no longer beats 75
});

test('deleting the log that set a PR hands it to the next one', () => {
  const t = boot(mk([S('a', '2026-11-01', 'bench', [kg(60)]), S('b', '2026-11-08', 'bench', [kg(70)]), S('c', '2026-11-15', 'bench', [kg(72.5)])]));
  assert.deepEqual(prs(t), { b: ['bench'], c: ['bench'] });
  t.E('db.sessions=db.sessions.filter(s=>s.id!=="b")');
  assert.deepEqual(prs(t), { c: ['bench'] });
});

test('two workouts on the same day: the later one is compared to the earlier', () => {
  const t = boot(mk([S('a', '2026-11-01', 'bench', [kg(60)], 1), S('b', '2026-11-08', 'bench', [kg(70)], 1), S('c', '2026-11-08', 'bench', [kg(72.5)], 2)]));
  assert.deepEqual(prs(t), { b: ['bench'], c: ['bench'] });
});

test('History marks PR exercises with a trophy, only where a PR happened', () => {
  const t = boot(mk([S('a', '2026-11-01', 'bench', [kg(60)]), S('b', '2026-11-08', 'bench', [kg(70)])]));
  t.E('tab="history";render()');
  const rows = [...t.w.document.querySelectorAll('.hist')].map(r => r.textContent);
  assert.equal(rows.filter(r => r.includes('🏆')).length, 1);
  assert.ok(rows.find(r => r.includes('🏆')).includes('70'));
});

test('graph: PR points are gold in Top set mode, not in Volume mode', () => {
  const t = boot(mk([S('a', '2026-11-01', 'bench', [kg(60)]), S('b', '2026-11-08', 'bench', [kg(70)]), S('c', '2026-11-15', 'bench', [kg(65)])]));
  t.E('tab="exercises";actions.exview({dataset:{id:"bench"}})');
  assert.equal(t.w.document.querySelectorAll('circle.pt.pr').length, 1);
  assert.match(t.app().innerHTML, /Gold dots = personal bests/);
  t.w.document.querySelector('[data-act=pt][data-i="1"]').dispatchEvent(new t.w.MouseEvent('click', { bubbles: true }));
  assert.match(t.w.document.getElementById('chartbox').innerHTML, /🏆 PR/);
  t.w.document.querySelector('[data-act=metric][data-m=vol]').click();
  assert.equal(t.w.document.querySelectorAll('circle.pt.pr').length, 0);
  assert.ok(!crashed(t));
});

// ---- live badge while logging ----
const live = (data, sets, opts = {}) => {
  const t = boot(data);
  t.E('actions.quick()'); t.E('addExerciseToContext("bench");render()');
  if (opts.date) t.E(`sess.date="${opts.date}";render()`);
  t.E(`sess.entries[0].sets=${JSON.stringify(sets)};render()`);
  return t;
};
const notes = t => [...t.w.document.querySelectorAll('.prnote')].map(n => n.textContent);

test('live: a ticked set that beats the best shows a PR note', () => {
  const t = live(mk([S('a', '2026-11-01', 'bench', [kg(60)])]), [{ reps: 5, weight: '62.5', done: true }]);
  assert.equal(notes(t).length, 1);
  assert.match(notes(t)[0], /New PR: 62\.5 kg.*previous best 60/);
});

test('live: unticked, equal, or lighter sets show nothing', () => {
  const data = mk([S('a', '2026-11-01', 'bench', [kg(60)])]);
  assert.equal(notes(live(data, [{ reps: 5, weight: '80', done: false }])).length, 0);
  assert.equal(notes(live(data, [{ reps: 5, weight: '60', done: true }])).length, 0);
  assert.equal(notes(live(data, [{ reps: 5, weight: '50', done: true }])).length, 0);
});

test('live: first-ever log of an exercise shows nothing', () => {
  assert.equal(notes(live(mk([]), [{ reps: 5, weight: '100', done: true }])).length, 0);
});

test('live: only one note per exercise, on the heaviest ticked set', () => {
  const t = live(mk([S('a', '2026-11-01', 'bench', [kg(60)])]),
    [{ reps: 5, weight: '65', done: true }, { reps: 5, weight: '70', done: true }, { reps: 5, weight: '68', done: true }]);
  assert.equal(notes(t).length, 1);
  assert.match(notes(t)[0], /70/);
});

test('live: back-dating the log compares only against earlier dates', () => {
  const data = mk([S('a', '2026-11-01', 'bench', [kg(60)]), S('z', '2026-12-01', 'bench', [kg(100)])]);
  const sets = [{ reps: 5, weight: '65', done: true }];
  assert.equal(notes(live(data, sets, { date: '2026-12-02' })).length, 0);                   // 100kg already happened before
  assert.equal(notes(live(data, sets, { date: '2026-11-15' })).length, 1);                   // before the 100kg log
});

test('live: editing a saved log does not compare it with itself', () => {
  const t = boot(mk([S('a', '2026-11-01', 'bench', [kg(60)]), S('b', '2026-11-08', 'bench', [kg(70)])]));
  t.E('actions.editsess({dataset:{id:"b"}})');
  assert.equal(notes(t).length, 1);                                                          // 70 still beats 60
  t.E('actions.editsess({dataset:{id:"a"}})');
  assert.equal(notes(t).length, 0);                                                          // first log: nothing to beat
});

test('PRs are never stored in the data (no sync impact)', () => {
  const t = boot(mk([S('a', '2026-11-01', 'bench', [kg(60)]), S('b', '2026-11-08', 'bench', [kg(70)])]));
  assert.ok(!/pr/i.test(JSON.stringify(t.E('db'))));
});
