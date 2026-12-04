import { useMemo } from 'react';
import { useDb } from '../lib/store';
import { computePRs, exById, sessionsAsc } from '../lib/prs';
import { fmtDate, setText } from '../lib/format';
import { Empty } from '../components/common';
import type { Nav } from '../nav';
import type { DraftSession, Session } from '../lib/types';
import { prefill } from './WorkoutsTab';

export const sessionToDraft = (s: Session): DraftSession => ({
  id: s.id, workoutId: s.workoutId, name: s.name, date: s.date, created: s.created,
  ...(s.garminId ? { garminId: s.garminId } : {}),
  entries: s.entries.map(e => ({ exId: e.exId, sets: prefill(e.sets).map(x => ({ ...x, done: true })) }))
});

export function HistoryTab({ nav }: { nav: Nav }) {
  const db = useDb();
  const prs = useMemo(() => computePRs(db), [db]);
  const list = useMemo(() => sessionsAsc(db).reverse(), [db]);
  if (!list.length) return <Empty>No workouts logged yet.</Empty>;
  return (
    <div className="card">
      {list.map(s => {
        const lines = s.entries.map(e => {
          const ex = exById(db, e.exId);
          if (!ex) return null;
          const pr = prs.get(s.id)?.has(e.exId);
          return `${ex.name}${pr ? ' 🏆' : ''}: ${e.sets.map(x => setText(ex, x)).join(', ')}`;
        }).filter((x): x is string => !!x);
        return (
          <div className="hist" key={s.id} data-act="editsess" style={{ cursor: 'pointer' }}
            onClick={() => nav.go({ name: 'session', init: sessionToDraft(s) })}>
            <div className="row"><b className="grow">{s.name}</b><span className="muted">{fmtDate(s.date)}</span></div>
            <div className="muted">{lines.map((l, i) => <span key={i}>{i > 0 && <br />}{l}</span>)}</div>
          </div>
        );
      })}
    </div>
  );
}
