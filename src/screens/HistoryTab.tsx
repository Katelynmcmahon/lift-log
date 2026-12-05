import { useMemo } from 'react';
import { useDb } from '../lib/store';
import { computePRs, exById, sessionsAsc } from '../lib/prs';
import { fmtDate, setText } from '../lib/format';
import { Empty } from '../components/common';
import type { Nav } from '../nav';
import type { DraftSession, Session } from '../lib/types';
import { prefill } from './WorkoutsTab';
import { useGarminActivities } from '../garmin';
import { buildHistoryRows } from '../garmin/historyRows';
import { activityLabel, activityLine } from '../garmin/label';

export const sessionToDraft = (s: Session): DraftSession => ({
  id: s.id, workoutId: s.workoutId, name: s.name, date: s.date, created: s.created,
  ...(s.garminId ? { garminId: s.garminId } : {}),
  entries: s.entries.map(e => ({ exId: e.exId, sets: prefill(e.sets).map(x => ({ ...x, done: true })) }))
});

export function HistoryTab({ nav }: { nav: Nav }) {
  const db = useDb();
  const ga = useGarminActivities();
  const prs = useMemo(() => computePRs(db), [db]);
  const list = useMemo(() => sessionsAsc(db).reverse(), [db]);
  const rows = useMemo(() => buildHistoryRows(list, ga.activities), [list, ga.activities]);
  if (!rows.length) return <>{ga.error && <div className="muted" style={{ margin: '0 2px 10px' }}>{ga.error}</div>}<Empty>No workouts logged yet.</Empty></>;
  return (<>
    {ga.synthetic && <div className="card" style={{ borderColor: '#d97706' }}><b>Sample data.</b> <span className="muted">The Garmin rows below are made up so you can try the screen. Your real activities appear in the live app.</span></div>}
    {ga.error && <div className="muted" style={{ margin: '0 2px 10px' }}>{ga.error}</div>}
    <div className="card">
      {rows.map(r => {
        if (r.kind === 'other' || r.kind === 'strength') {
          const a = r.activity;
          return (
            <div className="hist garmin" key={r.key}>
              <div className="row"><b className="grow">{r.kind === 'strength' ? 'Strength workout (Garmin)' : activityLabel(a.type)}</b><span className="muted">{fmtDate(a.date)}</span></div>
              <div className="muted">{activityLine(a)}</div>
              {r.kind === 'strength' && r.note && <div className="muted">{r.note}</div>}
            </div>
          );
        }
        const s = r.session;
        const lines = s.entries.map(e => {
          const ex = exById(db, e.exId);
          if (!ex) return null;
          const pr = prs.get(s.id)?.has(e.exId);
          return `${ex.name}${pr ? ' 🏆' : ''}: ${e.sets.map(x => setText(ex, x)).join(', ')}`;
        }).filter((x): x is string => !!x);
        return (
          <div className="hist" key={r.key} data-act="editsess" style={{ cursor: 'pointer' }}
            onClick={() => nav.go({ name: 'session', init: sessionToDraft(s) })}>
            <div className="row"><b className="grow">{s.name}</b><span className="muted">{fmtDate(s.date)}</span></div>
            <div className="muted">{lines.map((l, i) => <span key={i}>{i > 0 && <br />}{l}</span>)}</div>
            {r.garmin && (
              <div className="muted garmin-line">
                Garmin: {activityLine(r.garmin)}
                {r.byDate && <div>Garmin strength workout on this date (matched by date only)</div>}
                {r.dateMismatch && <div>Garmin activity is dated {fmtDate(r.garmin.date)}</div>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  </>);
}
