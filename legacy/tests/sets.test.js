const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, crashed } = require('./helpers');

const base = () => ({
  v: 1,
  exercises: [{ id: 'e1', name: 'Bench', unit: 'kg', label: '' }],
  workouts: [],
  sessions: [{ id: 's0', workoutId: null, name: 'Old', date: '2026-11-01', created: 1, entries: [{ exId: 'e1', sets: [{ reps: 8, weight: 60 }, { reps: 8, weight: 60 }] }] }]
});
const startSession = t => { t.E('actions.quick()'); t.E('actions.addex=0'); t.E('addExerciseToContext("e1");render()'); };
const tick = (t, e, s) => t.w.document.querySelector(`[data-act=stick][data-e="${e}"][data-s="${s}"]`).click();

test('sets prefilled from last time start unticked', () => {
  const t = boot(base()); startSession(t);
  const sets = t.E('sess').entries[0].sets;
  assert.equal(sets.length, 2);
  assert.ok(sets.every(s => s.done === false && s.reps === 8));
  assert.equal(t.w.document.querySelectorAll('.tick.on').length, 0);
});

test('tick toggles and only ticked sets are saved', () => {
  const t = boot(base()); startSession(t);
  tick(t, 0, 0);
  assert.equal(t.w.document.querySelectorAll('.tick.on').length, 1);
  t.w.document.querySelector('[data-act=ssave]').click();
  const saved = t.E('db').sessions.find(s => s.id !== 's0');
  assert.deepEqual(saved.entries[0].sets, [{ reps: 8, weight: 60 }]);
  assert.ok(t.confirms.some(m => /1 set isn’t ticked/.test(m)));        // warned about the untouched one
  assert.ok(!('done' in saved.entries[0].sets[0]));                      // saved data shape unchanged
});

test('declining the confirm keeps you on the workout', () => {
  const t = boot(base(), { confirm: false }); startSession(t);
  tick(t, 0, 0);
  t.w.document.querySelector('[data-act=ssave]').click();
  assert.equal(t.E('db').sessions.length, 1);
  assert.equal(t.E('view').name, 'session');
});

test('nothing ticked: nothing saved, and you are told why', () => {
  const t = boot(base()); startSession(t);
  t.w.document.querySelector('[data-act=ssave]').click();
  assert.equal(t.E('db').sessions.length, 1);
  assert.match(t.w.document.querySelector('.toast').textContent, /Tick the sets/);
});

test('all ticked saves everything with no prompt', () => {
  const t = boot(base()); startSession(t);
  tick(t, 0, 0); tick(t, 0, 1);
  t.w.document.querySelector('[data-act=ssave]').click();
  assert.equal(t.confirms.length, 0);
  assert.equal(t.E('db').sessions.find(s => s.id !== 's0').entries[0].sets.length, 2);
});

test('editing an existing log shows its sets already ticked', () => {
  const t = boot(base());
  t.E('actions.editsess({dataset:{id:"s0"}})');
  assert.equal(t.w.document.querySelectorAll('.tick.on').length, 2);
  t.w.document.querySelector('[data-act=ssave]').click();               // saving unchanged keeps both sets
  assert.equal(t.E('db').sessions[0].entries[0].sets.length, 2);
  assert.equal(t.confirms.length, 0);
});

test('added set starts unticked; done state survives a draft resume', () => {
  const t = boot(base()); startSession(t);
  tick(t, 0, 0);
  t.E('actions.saddset({dataset:{e:"0"}})');
  assert.equal(t.E('sess').entries[0].sets[2].done, false);
  const d = t.E('readDraft()');
  assert.deepEqual(d.entries[0].sets.map(s => s.done), [true, false, false]);
  assert.ok(!crashed(t));
});
