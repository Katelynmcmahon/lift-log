const test = require('node:test');
const assert = require('node:assert/strict');
const { boot, crashed } = require('./helpers');

const bad = {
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
    { id: 's4', date: 'garbage', entries: [] },
    { id: 's5', date: '2026-02-31', created: 1764000000000, entries: [] },
    { id: 's1', date: '2026-12-04', entries: [] }
  ]
};

test('bad records are dropped or repaired on load', () => {
  const t = boot(bad), d = t.E('db');
  assert.deepEqual(d.exercises.map(e => e.id), ['e1', 'e2']);
  assert.equal(d.exercises.find(e => e.id === 'e2').unit, 'kg');
  assert.ok(d.sessions.every(s => Array.isArray(s.entries)));
  assert.deepEqual(d.sessions.map(s => s.id), ['s1', 's2', 's3', 's5']);       // s4 (no usable date) and duplicate s1 gone
  assert.equal(d.sessions.find(s => s.id === 's5').date, '2025-11-24');        // impossible date repaired from `created`
});

test('every tab and the exercise view still render with bad data', () => {
  const t = boot(bad);
  for (const tab of ['history', 'exercises', 'workouts', 'backup']) {
    t.E(`tab="${tab}"`); t.E('render()');
    assert.ok(!crashed(t), 'tab ' + tab);
  }
  t.E('actions.exview({dataset:{id:"e1"}})');
  assert.ok(!crashed(t));
});

test('crafted id cannot inject an attribute', () => {
  const t = boot(bad);
  t.E('tab="exercises"'); t.E('render()');
  assert.equal(t.w.document.querySelector('img'), null);
});

test('recovery screen appears on a runtime error and Repair fixes it', () => {
  const t = boot(bad);
  t.E('tab="history";view=null;db.sessions.push({id:"zz",date:5,entries:null});render()');
  assert.ok(crashed(t));
  t.w.document.querySelector('[data-act=recover_repair]').click();
  assert.ok(!crashed(t));
  assert.ok(!t.E('db').sessions.some(s => s.id === 'zz'));
});

test('cleanRecord rejects bad remote docs and repairs missing arrays', () => {
  const t = boot(null), cr = t.raw('cleanRecord');
  assert.equal(cr('sessions', { date: '2026-01-01' }, 'a/b'), null);           // slash id would break a Firestore path
  assert.equal(cr('sessions', { date: '2026-01-01', entries: 5 }, 'ok1').entries.length, 0);
  assert.equal(cr('nope', { id: 'x' }), null);
});

test('import skips unreadable records and keeps good ones', () => {
  const t = boot(null);
  const file = JSON.stringify({ exercises: [{ id: 'a', name: 'Squat', unit: 'kg' }, { id: 'bad id!' }], workouts: [], sessions: [] });
  const input = t.w.document.createElement('input');
  Object.defineProperty(input, 'files', { value: [new t.w.File([file], 'x.json')] });
  input.id = 'importfile'; t.w.document.body.appendChild(input);
  input.dispatchEvent(new t.w.Event('change', { bubbles: true }));
  return new Promise(r => setTimeout(r, 100)).then(() => {
    assert.ok(t.confirms.some(m => /1 unreadable record/.test(m)));
    assert.deepEqual(t.E('db').exercises.map(e => e.id), ['a']);
  });
});

test('a corrupt draft is repaired instead of crashing', () => {
  const t = boot(null);
  t.w.localStorage.setItem('liftlog.draft.v1', JSON.stringify({ entries: [{ exId: 'e1', sets: 'x' }, 5], date: 7 }));
  assert.equal(t.E('readDraft()').entries.length, 1);
});

test('valid data passes through unchanged', () => {
  const rec = { id: 'q', workoutId: null, name: 'W', date: '2026-12-01', created: 5, entries: [{ exId: 'a', sets: [{ reps: 5, weight: null }] }] };
  const t = boot({ v: 1, exercises: [{ id: 'a', name: 'Squat', unit: 'bw', label: '' }], workouts: [], sessions: [rec] });
  assert.deepEqual(t.E('db').sessions[0], rec);
});
