import { useState } from 'react';
import { useDb } from '../lib/store';
import { deleteRoutine, upsertRoutine } from '../lib/actions';
import { exById } from '../lib/prs';
import { uid, unitText } from '../lib/format';
import { toast } from '../lib/toast';
import { ExercisePicker, Header } from '../components/common';
import type { Nav } from '../nav';

interface Item { exId: string; sets: string; reps: string }

export function WorkoutEditor({ id, nav }: { id: string | null; nav: Nav }) {
  const db = useDb();
  const existing = id ? db.workouts.find(w => w.id === id) : undefined;
  const [name, setName] = useState(existing?.name ?? '');
  const [items, setItems] = useState<Item[]>(existing?.items.map(i => ({ exId: i.exId, sets: String(i.sets), reps: String(i.reps) })) ?? []);
  const patch = (i: number, p: Partial<Item>) => setItems(l => l.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const move = (i: number, d: number) => setItems(l => { const n = [...l];[n[i], n[i + d]] = [n[i + d], n[i]]; return n; });

  const save = () => {
    const nm = name.trim();
    if (!nm) return toast('Give the workout a name');
    if (!items.length) return toast('Add at least one exercise');
    const clean = items.map(i => ({ exId: i.exId, sets: Math.max(1, parseInt(i.sets) || 3), reps: Math.max(1, parseInt(i.reps) || 10) }));
    if (upsertRoutine({ id: existing?.id ?? uid(), name: nm, items: clean })) { toast('Workout saved'); nav.back(); }
  };
  const del = () => {
    if (!confirm('Delete this workout? Your logged history is kept.')) return;
    if (existing) deleteRoutine(existing.id);
    nav.back();
  };

  return (<>
    <Header title={existing ? 'Edit workout' : 'New workout'} onBack={nav.back} />
    <main>
      <div className="card"><label className="f" style={{ marginTop: 0 }}>Workout name</label>
        <input data-f="wname" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Push day" autoCapitalize="sentences" /></div>
      {items.map((it, i) => {
        const ex = exById(db, it.exId);
        if (!ex) return null;
        return (
          <div className="card" key={i}>
            <div className="row"><b className="grow">{ex.name}<span className="chip">{unitText(ex)}</span></b>
              <button className="ghost" onClick={() => move(i, -1)} disabled={i === 0}>↑</button>
              <button className="ghost" onClick={() => move(i, 1)} disabled={i === items.length - 1}>↓</button>
              <button className="ghost" onClick={() => setItems(l => l.filter((_, k) => k !== i))}>✕</button></div>
            <div className="row" style={{ marginTop: 8 }}>
              <div className="grow"><label className="f" style={{ marginTop: 0 }}>Sets</label>
                <input inputMode="numeric" data-f="isets" value={it.sets} onChange={e => patch(i, { sets: e.target.value })} /></div>
              <div className="grow"><label className="f" style={{ marginTop: 0 }}>Reps</label>
                <input inputMode="numeric" data-f="ireps" value={it.reps} onChange={e => patch(i, { reps: e.target.value })} /></div>
            </div>
          </div>
        );
      })}
      <div style={{ marginBottom: 12 }}><ExercisePicker onPick={exId => setItems(l => [...l, { exId, sets: '3', reps: '10' }])} /></div>
      <button className="btn primary block" onClick={save}>Save workout</button>
      {existing && <button className="btn danger block" style={{ marginTop: 10 }} onClick={del}>Delete workout</button>}
    </main>
  </>);
}
