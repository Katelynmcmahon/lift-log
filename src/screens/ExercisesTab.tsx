import { useState } from 'react';
import type { Exercise } from '../lib/types';
import { useDb } from '../lib/store';
import { lastPerf, topValue } from '../lib/prs';
import { fmt, suffixFor, unitText } from '../lib/format';
import { Empty, NewExerciseForm } from '../components/common';
import type { Nav } from '../nav';

function ExRow({ ex, nav }: { ex: Exercise; nav: Nav }) {
  const db = useDb();
  const last = lastPerf(db, ex.id);
  const n = db.sessions.filter(s => s.entries.some(e => e.exId === ex.id)).length;
  const lv = last ? topValue(ex, last.sets) : null;
  return (
    <div className="hist row" data-act="exview" data-id={ex.id} style={{ cursor: 'pointer' }} onClick={() => nav.go({ name: 'exercise', id: ex.id })}>
      <div className="grow"><b>{ex.name}</b><span className="chip">{unitText(ex)}</span>
        <div className="muted">{n} session{n === 1 ? '' : 's'}{lv != null ? ' · last top: ' + fmt(lv) + suffixFor(ex) : ''}</div></div>
      <span className="muted">›</span>
    </div>
  );
}

export function ExercisesTab({ nav }: { nav: Nav }) {
  const db = useDb();
  const [adding, setAdding] = useState(false), [showArch, setShowArch] = useState(false);
  const byName = (a: Exercise, b: Exercise) => a.name.localeCompare(b.name);
  const act = db.exercises.filter(e => !e.archived).sort(byName), arch = db.exercises.filter(e => e.archived).sort(byName);
  const add = adding
    ? <NewExerciseForm onDone={() => setAdding(false)} />
    : <button className="btn block" style={{ marginBottom: 12 }} onClick={() => setAdding(true)}>＋ New exercise</button>;
  if (!db.exercises.length)
    return <>{add}<Empty>Add the exercises you can do at your gym.<br />Tap one later to see its progress graph.</Empty></>;
  return (<>
    {add}
    {act.length ? <div className="card">{act.map(ex => <ExRow key={ex.id} ex={ex} nav={nav} />)}</div> : <Empty>All your exercises are archived.</Empty>}
    {arch.length > 0 && (<>
      <button className="btn block" onClick={() => setShowArch(v => !v)}>{showArch ? 'Hide' : 'Show'} archived ({arch.length})</button>
      {showArch && <div className="card" style={{ marginTop: 12 }}>{arch.map(ex => <ExRow key={ex.id} ex={ex} nav={nav} />)}</div>}
    </>)}
  </>);
}
