import { useEffect, useState } from 'react';
import type { DraftSet, DraftSession } from '../lib/types';
import { getDb, useDb } from '../lib/store';
import { deleteSession, upsertSession } from '../lib/actions';
import { clearDraft, writeDraft } from '../lib/storage';
import { exById, lastPerf, livePR } from '../lib/prs';
import { fmt, fmtDate, num, setText, uid, unitText, weightHdr } from '../lib/format';
import { contextItems, useGarmin } from '../garmin';
import { toast } from '../lib/toast';
import { ExercisePicker, Header } from '../components/common';
import type { Nav } from '../nav';
import { emptySets, prefill } from './WorkoutsTab';

export function SessionScreen({ init, nav }: { init: DraftSession; nav: Nav }) {
  const db = useDb();
  const [sess, setSess] = useState<DraftSession>(init);
  useEffect(() => { writeDraft(sess); }, [sess]);            // unfinished workouts survive closing the app

  const patchSet = (e: number, s: number, p: Partial<DraftSet>) =>
    setSess(x => ({ ...x, entries: x.entries.map((en, i) => (i !== e ? en : { ...en, sets: en.sets.map((st, j) => (j === s ? { ...st, ...p } : st)) })) }));

  const addEx = (exId: string) => {
    const last = lastPerf(db, exId, sess.id);
    setSess(x => ({ ...x, entries: [...x.entries, { exId, sets: last ? prefill(last.sets) : emptySets() }] }));
  };
  const addSet = (e: number) => setSess(x => ({
    ...x, entries: x.entries.map((en, i) => {
      if (i !== e) return en;
      const l = en.sets[en.sets.length - 1];
      return { ...en, sets: [...en.sets, { reps: l ? l.reps : '', weight: l ? l.weight : '', done: false }] };
    })
  }));

  const save = () => {
    const filled = (x: DraftSet) => x.reps.trim() !== '' || x.weight.trim() !== '';
    let skipped = 0;
    const entries = sess.entries.map(e => ({
      exId: e.exId,
      sets: e.sets.filter(s => { if (!filled(s)) return false; if (s.done) return true; skipped++; return false; })
        .map(s => ({ reps: num(s.reps), weight: num(s.weight) }))
    })).filter(e => e.sets.length);
    if (!entries.length) return toast(skipped ? 'Tick the sets you completed' : 'Enter at least one set');
    if (skipped && !confirm(skipped + (skipped === 1 ? ' set isn’t' : ' sets aren’t') + ' ticked and won’t be saved. Save anyway?')) return;
    if (!sess.date) return toast('Pick a date');
    // The link state is whatever is stored NOW, not what the screen saw when it opened: a link or an unlink written meanwhile (an
    // automatic link here, or an unlink on another device) must not be undone by saving. A new workout keeps its own (Log this workout).
    const stored = sess.id ? getDb().sessions.find(x => x.id === sess.id) : undefined;
    const link = stored ?? sess;
    const rec = {
      id: sess.id || uid(), workoutId: sess.workoutId, name: (sess.name || 'Workout').trim() || 'Workout',
      date: sess.date, created: sess.created || Date.now(), entries,
      ...(link.garminId ? { garminId: link.garminId } : {}),       // editing a linked workout must keep its link
      ...(link.garminSkip?.length ? { garminSkip: link.garminSkip } : {})
    };
    if (upsertSession(rec)) { if (!sess.id) clearDraft(); toast('Workout saved'); nav.finish('history'); }
  };
  const del = () => {
    if (!confirm('Delete this workout log?')) return;
    if (sess.id) deleteSession(sess.id);
    nav.back();
  };

  const ctx = contextItems(useGarmin().days, sess.date);
  return (<>
    <Header title={sess.id ? 'Edit workout log' : (sess.name || 'Today’s workout')} onBack={nav.back} />
    <main>
      <div className="card"><div className="row">
        <div className="grow"><label className="f" style={{ marginTop: 0 }}>Date</label>
          <input type="date" data-f="sdate" value={sess.date} onChange={e => setSess(x => ({ ...x, date: e.target.value }))} /></div>
        <div className="grow"><label className="f" style={{ marginTop: 0 }}>Name (optional)</label>
          <input data-f="sname" value={sess.name} onChange={e => setSess(x => ({ ...x, name: e.target.value }))} placeholder="Workout" /></div>
      </div></div>
      {ctx.length > 0 && <div className="muted" data-f="ctx" role="note" aria-label="How you were doing that day (Garmin)" style={{ margin: '-4px 2px 12px' }}>{ctx.map(c => c.label + ' ' + c.value).join(' · ')}</div>}
      {sess.entries.length ? sess.entries.map((en, i) => {
        const ex = exById(db, en.exId);
        if (!ex) return null;
        const last = lastPerf(db, en.exId, sess.id), pr = livePR(db, en, sess);
        return (
          <div className="card" key={i}>
            <div className="row"><div className="grow"><b>{ex.name}</b><span className="chip">{unitText(ex)}</span>
              <div className="muted">{last ? `Last (${fmtDate(last.date, true)}): ${last.sets.map(s => setText(ex, s)).join(', ')}` : 'No previous record'}</div></div>
              <button className="ghost" aria-label="Remove exercise" onClick={() => setSess(x => ({ ...x, entries: x.entries.filter((_, k) => k !== i) }))}>✕</button></div>
            {en.sets.map((s, j) => (
              <div key={j}>
                <div className={`setrow${s.done ? ' done' : ''}`}>
                  <button className={`tick${s.done ? ' on' : ''}`} data-act="stick" data-e={i} data-s={j} aria-pressed={s.done}
                    aria-label={`Mark set ${j + 1} done`} onClick={() => patchSet(i, j, { done: !s.done })}>{s.done ? '✓' : j + 1}</button>
                  <input inputMode="numeric" data-e={i} data-s={j} data-f="reps" value={s.reps} placeholder="reps" onChange={e => patchSet(i, j, { reps: e.target.value })} />
                  <span className="x">×</span>
                  <input inputMode="decimal" data-e={i} data-s={j} data-f="weight" value={s.weight} placeholder={ex.unit === 'bw' ? '0' : 'wt'} onChange={e => patchSet(i, j, { weight: e.target.value })} />
                  <span className="u">{weightHdr(ex)}</span>
                  <button className="ghost" aria-label="Remove set" onClick={() => setSess(x => ({ ...x, entries: x.entries.map((q, k) => (k !== i ? q : { ...q, sets: q.sets.filter((_, m) => m !== j) })) }))}>✕</button>
                </div>
                {pr && pr.idx === j && (
                  <div className="prnote">🏆 New PR: {fmt(pr.value)}{ex.unit === 'bw' ? ' reps' : ' kg'} <span className="muted">(previous best {fmt(pr.prev)})</span></div>
                )}
              </div>
            ))}
            <button className="btn sm" style={{ marginTop: 10 }} onClick={() => addSet(i)}>＋ Add set</button>
          </div>
        );
      }) : <div className="empty">Pick an exercise below to start logging.</div>}
      <div style={{ marginBottom: 12 }}><ExercisePicker onPick={addEx} /></div>
      <button className="btn primary block" onClick={save}>{sess.id ? 'Save changes' : 'Finish & save'}</button>
      {sess.id && <button className="btn danger block" style={{ marginTop: 10 }} onClick={del}>Delete this log</button>}
    </main>
  </>);
}
