import { useState } from 'react';
import type { DraftSession, DraftSet, Routine } from '../lib/types';
import { useDb } from '../lib/store';
import { clearDraft, readDraft, writeDraft, lsGet, EXPORTED_KEY } from '../lib/storage';
import { exById, lastPerf } from '../lib/prs';
import { fmtDate, today } from '../lib/format';
import { useSync } from '../sync';
import type { Nav } from '../nav';

export const emptySets = (): DraftSet[] => [0, 1, 2].map(() => ({ reps: '', weight: '', done: false }));
export const prefill = (sets: { reps: number | null; weight: number | null }[]): DraftSet[] =>
  sets.map(s => ({ reps: String(s.reps ?? ''), weight: String(s.weight ?? ''), done: false }));

function BackupBanner({ nav }: { nav: Nav }) {
  const db = useDb(), sync = useSync();
  if (!db.sessions.length) return null;
  if (sync.signedIn) return null;                       // cloud sync is the backup when signed in
  const t = Number(lsGet(EXPORTED_KEY)) || 0, days = (Date.now() - t) / 864e5;
  if (t && days < 14) return null;
  return (
    <div className="banner">{t ? `Last backup was ${Math.floor(days)} days ago.` : 'You haven’t backed up your data yet.'}
      <div className="row"><button className="btn sm" onClick={() => nav.setTab('backup')}>Go to Backup</button></div>
    </div>
  );
}

export function WorkoutsTab({ nav }: { nav: Nav }) {
  const db = useDb(), sync = useSync();
  const [, force] = useState(0);
  const draft = readDraft();

  const begin = (s: DraftSession) => {
    if (readDraft() && !confirm('You have an unfinished workout. Replace it with a new one?')) return;
    writeDraft(s); nav.go({ name: 'session', init: s });
  };
  const quick = () => begin({ id: null, workoutId: null, name: '', date: today(), entries: [] });
  const start = (w: Routine) => {
    const entries = w.items.filter(i => { const x = exById(db, i.exId); return x && !x.archived; }).map(it => {
      const last = lastPerf(db, it.exId);
      const sets = last ? prefill(last.sets)
        : Array.from({ length: it.sets }, () => ({ reps: String(it.reps), weight: '', done: false }));
      return { exId: it.exId, sets };
    });
    begin({ id: null, workoutId: w.id, name: w.name, date: today(), entries });
  };

  return (<>
    {draft && (
      <div className="banner"><b>Unfinished workout:</b> {draft.name} ({fmtDate(draft.date)})
        <div className="row">
          <button className="btn primary sm" onClick={() => nav.go({ name: 'session', init: draft })}>Resume</button>
          <button className="btn sm" onClick={() => { if (confirm('Discard the unfinished workout?')) { clearDraft(); force(n => n + 1); } }}>Discard</button>
        </div>
      </div>
    )}
    {sync.enabled && sync.authReady && !sync.signedIn && (
      <div className="banner">Not syncing yet – your data is only on this device.
        <div className="row"><button className="btn sm" onClick={() => nav.setTab('backup')}>Set up sync</button></div>
      </div>
    )}
    <BackupBanner nav={nav} />
    <div className="card"><h2>Today’s workout</h2>
      <div className="muted">Start empty and pick whichever exercises you do, as you go.</div>
      <button className="btn primary block" style={{ marginTop: 12 }} onClick={quick}>Start workout</button>
    </div>
    {db.workouts.length > 0 && <div className="muted" style={{ margin: '16px 2px 8px' }}>Saved routines (optional)</div>}
    {db.workouts.map(w => {
      const names = w.items.map(i => exById(db, i.exId)).filter(Boolean).map(e => e!.name).join(', ');
      return (
        <div className="card" key={w.id}><h2>{w.name}</h2><div className="muted">{names || 'No exercises'}</div>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn primary grow" onClick={() => start(w)}>Start workout</button>
            <button className="btn" onClick={() => nav.go({ name: 'wedit', id: w.id })}>Edit</button>
          </div>
        </div>
      );
    })}
    <button className="btn block" onClick={() => nav.go({ name: 'wedit', id: null })}>＋ New saved routine</button>
  </>);
}
