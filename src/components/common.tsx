import { useState, type ReactNode } from 'react';
import type { Unit } from '../lib/types';
import { useDb } from '../lib/store';
import { addExercise } from '../lib/actions';
import { unitText } from '../lib/format';
import { toast, useToast } from '../lib/toast';
import { useBusy } from '../lib/idle';

export function Header({ title, onBack, right }: { title: string; onBack?: () => void; right?: ReactNode }) {
  return (
    <header>
      {onBack && <button className="back" onClick={onBack} aria-label="Back">‹</button>}
      <h1>{title}</h1>{right}
    </header>
  );
}

export function ToastHost() {
  const t = useToast();
  return t ? <div className="toast" role="status">{t.msg}</div> : null;
}

export function Empty({ children }: { children: ReactNode }) { return <div className="empty">{children}</div>; }

/** Inline "new exercise" form. Calls onDone(newId) after adding, or onDone(null) on cancel. */
export function NewExerciseForm({ onDone }: { onDone: (id: string | null) => void }) {
  const [name, setName] = useState(''), [unit, setUnit] = useState<Unit>('kg'), [label, setLabel] = useState('');
  useBusy(true);
  const save = () => {
    if (!name.trim()) return toast('Enter an exercise name');
    if (unit === 'other' && !label.trim()) return toast('Enter a unit name');
    onDone(addExercise(name.trim(), unit, label.trim()).id);
  };
  return (
    <div className="card" style={{ background: 'var(--input)' }}>
      <b>New exercise</b>
      <label className="f">Name</label>
      <input data-f="nxname" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Bench press" autoCapitalize="sentences" />
      <label className="f">Measured in</label>
      <select data-f="nxunit" value={unit} onChange={e => setUnit(e.target.value as Unit)}>
        <option value="kg">Weight (kg)</option>
        <option value="bw">Bodyweight</option>
        <option value="other">Other unit…</option>
      </select>
      {unit === 'other' && (<>
        <label className="f">Unit name (e.g. lb, plates, band level, sec)</label>
        <input data-f="nxlabel" value={label} onChange={e => setLabel(e.target.value)} placeholder="unit" />
      </>)}
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn primary grow" onClick={save}>Add exercise</button>
        <button className="btn" onClick={() => onDone(null)}>Cancel</button>
      </div>
    </div>
  );
}

/** Dropdown to add an existing (non-archived) exercise, or create a new one. */
export function ExercisePicker({ onPick }: { onPick: (exId: string) => void }) {
  const db = useDb();
  const [creating, setCreating] = useState(false);
  if (creating) return <NewExerciseForm onDone={id => { setCreating(false); if (id) onPick(id); }} />;
  const list = db.exercises.filter(e => !e.archived).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <select data-f="addex" aria-label="Add exercise" value=""
      onChange={e => { const v = e.target.value; if (v === '__new') setCreating(true); else if (v) onPick(v); }}>
      <option value="">＋ Add exercise…</option>
      {list.map(e => <option key={e.id} value={e.id}>{e.name} ({unitText(e)})</option>)}
      <option value="__new">＋ Create new exercise…</option>
    </select>
  );
}
