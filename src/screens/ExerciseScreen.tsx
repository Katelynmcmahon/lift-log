import { useMemo, useState } from 'react';
import type { Unit } from '../lib/types';
import { useDb } from '../lib/store';
import { deleteExercisePermanently, setArchived, updateExercise } from '../lib/actions';
import { computePRs, exById, sessionsAsc, topValue } from '../lib/prs';
import { fmt, fmtDate, setText } from '../lib/format';
import { toast } from '../lib/toast';
import { useBusy } from '../lib/idle';
import { Header } from '../components/common';
import { Chart, type Pt } from '../components/Chart';
import type { Nav } from '../nav';

type Metric = 'top' | 'vol';
const yLabel = (ex: { unit: Unit; label: string }, m: Metric) =>
  m === 'top' ? (ex.unit === 'bw' ? 'Best set (reps)' : ex.unit === 'kg' ? 'Top weight (kg)' : 'Top ' + (ex.label || 'value'))
    : ex.unit === 'bw' ? 'Total reps' : 'Volume (reps × ' + (ex.unit === 'kg' ? 'kg' : ex.label || 'unit') + ')';

export function ExerciseScreen({ id, nav }: { id: string; nav: Nav }) {
  const db = useDb();
  const ex = exById(db, id);
  const [metric, setMetric] = useState<Metric>('top');
  const [selRaw, setSel] = useState<number | null>(null);
  const [form, setForm] = useState<{ name: string; unit: Unit; label: string } | null>(null);
  useBusy(!!form);
  const prs = useMemo(() => computePRs(db), [db]);

  const pts: Pt[] = useMemo(() => {
    if (!ex) return [];
    const out: Pt[] = [];
    for (const s of sessionsAsc(db)) {
      const sets = s.entries.filter(e => e.exId === ex.id).flatMap(e => e.sets);
      if (!sets.length) continue;
      const v = metric === 'top' ? topValue(ex, sets)
        : ex.unit === 'bw' ? sets.reduce((a, x) => a + (x.reps || 0), 0) : sets.reduce((a, x) => a + (x.reps || 0) * (x.weight || 0), 0);
      if (v == null || !isFinite(v)) continue;
      out.push({ date: s.date, v, sets, pr: metric === 'top' && !!prs.get(s.id)?.has(ex.id) });
    }
    return out;
  }, [db, ex, metric, prs]);

  if (!ex) return <><Header title="Exercise" onBack={nav.back} /><div className="empty">Exercise not found.</div></>;
  const hist = sessionsAsc(db).reverse().filter(s => s.entries.some(e => e.exId === ex.id));
  const sel = pts.length ? (selRaw == null || selRaw >= pts.length ? pts.length - 1 : selRaw) : 0;
  const p = pts[sel];

  const saveForm = () => {
    if (!form) return;
    const name = form.name.trim();
    if (!name) return toast('Enter a name');
    if (form.unit === 'other' && !form.label.trim()) return toast('Enter a unit name');
    updateExercise(ex.id, { name, unit: form.unit, label: form.label.trim() });
    setForm(null);
  };
  const del = () => {
    if (!ex.archived) return toast('Archive it first – deleting is only available for archived exercises');
    const n = db.sessions.filter(s => s.entries.some(e => e.exId === ex.id)).length;
    if (!confirm(`Permanently delete "${ex.name}" and all its logged sets (in ${n} workout${n === 1 ? '' : 's'})? This erases it on all your devices and cannot be undone.`)) return;
    deleteExercisePermanently(ex.id);
    nav.back();
  };

  return (<>
    <Header title={ex.name} onBack={nav.back} right={<button className="btn sm" onClick={() => setForm({ name: ex.name, unit: ex.unit, label: ex.label || '' })}>Edit</button>} />
    <main>
      {ex.archived && (
        <div className="banner">Archived – hidden from the exercise picker. Your history is kept.
          <div className="row"><button className="btn sm" onClick={() => { setArchived(ex.id, false); setForm(null); toast('Restored'); }}>Restore</button></div></div>
      )}
      {form && (
        <div className="card"><b>Edit exercise</b>
          <label className="f">Name</label><input data-f="xname" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
          <label className="f">Measured in</label>
          <select data-f="xunit" value={form.unit} onChange={e => setForm({ ...form, unit: e.target.value as Unit })}>
            <option value="kg">Weight (kg)</option><option value="bw">Bodyweight</option><option value="other">Other unit…</option></select>
          {form.unit === 'other' && (<><label className="f">Unit name</label><input data-f="xlabel" value={form.label} onChange={e => setForm({ ...form, label: e.target.value })} /></>)}
          <p className="muted">Changing the unit doesn’t convert past numbers — it only changes how they’re labelled.</p>
          <div className="row"><button className="btn primary grow" onClick={saveForm}>Save</button><button className="btn" onClick={() => setForm(null)}>Cancel</button></div>
          {ex.archived ? (<>
            <button className="btn block" style={{ marginTop: 10 }} onClick={() => { setArchived(ex.id, false); setForm(null); toast('Restored'); }}>Restore exercise</button>
            <button className="btn danger block" style={{ marginTop: 10 }} onClick={del}>Delete permanently (erases its history)</button>
          </>) : (<>
            <button className="btn block" style={{ marginTop: 10 }} onClick={() => { setArchived(ex.id, true); setForm(null); toast('Archived – history kept'); nav.back(); }}>Archive exercise</button>
            <p className="muted">Archiving hides it from your lists but keeps all its history. You can restore it any time.</p>
          </>)}
        </div>
      )}
      <div className="card">
        <div className="seg">
          <button className={metric === 'top' ? 'on' : ''} onClick={() => { setMetric('top'); setSel(null); }}>{ex.unit === 'bw' ? 'Best set' : 'Top set'}</button>
          <button className={metric === 'vol' ? 'on' : ''} onClick={() => { setMetric('vol'); setSel(null); }}>Volume</button>
        </div>
        <div id="chartbox">
          {!pts.length ? <div className="empty">No data yet.<br />Log this exercise in a workout to see its graph.</div> : (<>
            <Chart pts={pts} sel={sel} onSel={setSel} />
            <div className="readout"><b>{fmt(p.v)}</b> <span className="muted">{yLabel(ex, metric)} · {fmtDate(p.date)}</span>
              {p.pr && <> <b style={{ color: 'var(--pr)' }}>🏆 PR</b></>}
              <div className="muted">{p.sets.map(s => setText(ex, s)).join(', ')}</div></div>
            {pts.some(q => q.pr) && <div className="muted" style={{ marginTop: 6 }}>Gold dots = personal bests</div>}
          </>)}
        </div>
      </div>
      <div className="card"><h2>History</h2>
        {hist.length ? hist.map(s => (
          <div className="hist" key={s.id}>
            <div className="row"><b className="grow">{fmtDate(s.date)}</b><span className="muted">{s.name}</span></div>
            <div className="muted">{s.entries.find(e => e.exId === ex.id)!.sets.map(x => setText(ex, x)).join(', ')}</div>
          </div>
        )) : <div className="muted">Nothing logged yet.</div>}
      </div>
    </main>
  </>);
}
