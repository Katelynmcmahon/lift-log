const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, crashed } = require('./helpers');

const base = () => ({
  v: 1,
  exercises: [
    { id: 'e1', name: 'Bench', unit: 'kg', label: '' },
    { id: 'e2', name: 'Row', unit: 'kg', label: '' }
  ],
  workouts: [{ id: 'w1', name: 'Push', items: [{ exId: 'e1', sets: 3, reps: 8 }, { exId: 'e2', sets: 3, reps: 8 }] }],
  sessions: [
    { id: 's1', workoutId: null, name: 'A', date: '2026-11-01', created: 1, entries: [{ exId: 'e1', sets: [{ reps: 8, weight: 60 }] }, { exId: 'e2', sets: [{ reps: 8, weight: 50 }] }] },
    { id: 's2', workoutId: null, name: 'B', date: '2026-11-08', created: 2, entries: [{ exId: 'e1', sets: [{ reps: 8, weight: 62.5 }] }] }
  ]
});
const open = (t, id) => { t.E('tab="exercises"'); t.E(`actions.exview({dataset:{id:"${id}"}})`); };
const click = (t, act) => t.w.document.querySelector(`[data-act=${act}]`).click();

test('archive hides the exercise from the picker and list but keeps its history', () => {
  const t = boot(base());
  open(t, 'e1'); click(t, 'xedit'); click(t, 'xarchive');
  assert.equal(t.E('db').exercises.find(e => e.id === 'e1').archived, true);
  assert.equal(t.E('db').sessions.length, 2);                                        // nothing deleted
  t.E('tab="exercises";view=null;render()');
  assert.ok(!/Bench/.test(t.app().innerHTML.split('Archived')[0]), 'not in main list');
  t.E('actions.quick()');
  assert.ok(!/Bench/.test(t.w.document.querySelector('[data-f=addex]').innerHTML), 'not in picker');
  assert.ok(/Row/.test(t.w.document.querySelector('[data-f=addex]').innerHTML));
  assert.ok(!crashed(t));
});

test('archived section is collapsed by default, expands, and the graph still works', () => {
  const d = base(); d.exercises[0].archived = true;
  const t = boot(d);
  t.E('tab="exercises";render()');
  assert.match(t.app().innerHTML, /Show archived \(1\)/);
  assert.ok(!/Bench/.test(t.app().innerHTML));
  click(t, 'tarch');
  assert.match(t.app().innerHTML, /Hide archived/);
  assert.match(t.app().innerHTML, /Bench/);
  t.w.document.querySelector('[data-act=exview][data-id=e1]').click();
  assert.match(t.app().innerHTML, /Archived – hidden/);
  assert.ok(t.w.document.querySelector('#chartbox svg'), 'graph drawn');
  assert.ok(!crashed(t));
});

test('past workouts still show the archived exercise', () => {
  const d = base(); d.exercises[0].archived = true;
  const t = boot(d);
  t.E('tab="history";render()');
  assert.match(t.app().innerHTML, /Bench: 8 × 60kg/);
});

test('restore brings it back', () => {
  const d = base(); d.exercises[0].archived = true;
  const t = boot(d);
  open(t, 'e1'); click(t, 'xrestore');
  assert.ok(!('archived' in t.E('db').exercises.find(e => e.id === 'e1')));
  t.E('actions.quick()');
  assert.match(t.w.document.querySelector('[data-f=addex]').innerHTML, /Bench/);
});

test('delete is only offered for archived exercises, and refused otherwise', () => {
  const t = boot(base());
  open(t, 'e1'); click(t, 'xedit');
  assert.equal(t.w.document.querySelector('[data-act=xdelete]'), null);
  t.E('actions.xdelete()');                                                          // even called directly
  assert.equal(t.E('db').exercises.length, 2);
  assert.equal(t.confirms.length, 0);
});

test('permanent delete of an archived exercise warns with the workout count, then erases', () => {
  const d = base(); d.exercises[0].archived = true;
  const t = boot(d);
  open(t, 'e1'); click(t, 'xedit'); click(t, 'xdelete');
  assert.ok(t.confirms.some(m => /Bench.*2 workouts.*all your devices/.test(m)), t.confirms.join('|'));
  assert.deepEqual(t.E('db').exercises.map(e => e.id), ['e2']);
  assert.deepEqual(t.E('db').sessions.map(s => s.id), ['s1']);                       // s2 had only Bench
});

test('declining the delete confirm keeps everything', () => {
  const d = base(); d.exercises[0].archived = true;
  const t = boot(d, { confirm: false });
  open(t, 'e1'); click(t, 'xedit'); click(t, 'xdelete');
  assert.equal(t.E('db').exercises.length, 2);
  assert.equal(t.E('db').sessions.length, 2);
});

test('starting a saved routine skips archived exercises', () => {
  const d = base(); d.exercises[0].archived = true;
  const t = boot(d);
  t.E('actions.start({dataset:{id:"w1"}})');
  assert.deepEqual(t.E('sess').entries.map(e => e.exId), ['e2']);
});

test('archived flag survives validation; junk values do not create it', () => {
  const t = boot(null), cr = t.raw('cleanRecord');
  assert.equal(cr('exercises', { id: 'a', name: 'X', unit: 'kg', archived: true }).archived, true);
  for (const junk of [false, 'true', 1, null]) assert.ok(!('archived' in cr('exercises', { id: 'a', name: 'X', unit: 'kg', archived: junk })));
});

test('data from before archiving existed loads unchanged', () => {
  const t = boot(base());
  assert.ok(t.E('db').exercises.every(e => !('archived' in e)));
});
