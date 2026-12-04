import { useMemo, useState } from 'react';
import { useGarmin } from '../garmin';
import { useSync } from '../sync';
import { METRICS, METRIC_KEYS, type MetricKey } from '../garmin/types';
import { summarize } from '../garmin/stats';
import { freshness } from '../garmin/freshness';
import { TrendChart } from '../components/TrendChart';
import { Empty } from '../components/common';
import { dateObj, fmtDate, pad, today } from '../lib/format';

const RANGES = [7, 30, 90] as const;
const TILES: MetricKey[] = ['sleep_score', 'resting_hr', 'bb_highest', 'steps', 'stress_avg', 'spo2_avg'];
const label = (k: MetricKey) => METRICS.find(m => m.key === k)!;

export const fmtVal = (v: number | null) => (v == null ? '–' : Math.abs(v) >= 100 ? String(Math.round(v)) : String(+v.toFixed(1)));
const iso = (d: Date) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export function lastDays(n: number, end = today()): string[] {
  const e = dateObj(end);
  return Array.from({ length: n }, (_, i) => iso(new Date(e.getFullYear(), e.getMonth(), e.getDate() - (n - 1 - i))));
}

export function HealthTab() {
  const g = useGarmin(), sync = useSync();
  const [range, setRange] = useState<(typeof RANGES)[number]>(30), [metric, setMetric] = useState<MetricKey>('sleep_score'), [selDate, setSelDate] = useState<string | null>(null);
  const hasDays = Object.keys(g.days).length > 0;
  const todayStr = today();                                   // keyed below so the windows roll over at midnight
  const dates = useMemo(() => lastDays(range, todayStr), [range, todayStr]);
  const values = dates.map(d => g.days[d]?.[metric] ?? null);
  // today is usually a partial day (watch hasn't synced, day not over), so it is shown on the chart but not averaged
  const complete = dates.map((d, i) => (d === todayStr ? null : values[i]));
  const sum = summarize(complete), completeDays = dates.length - (dates.includes(todayStr) ? 1 : 0);
  const m = label(metric), unit = m.unit ? ' ' + m.unit : '';
  const fresh = freshness(g.status);

  if (!hasDays) {
    if (sync.enabled && sync.authReady && !sync.signedIn) return <Empty>Sign in on the Sync tab to see your Garmin data here.</Empty>;
    if (g.error) return <Empty>{g.error}</Empty>;
    if (!g.loaded) return <Empty>Loading…</Empty>;
    return <Empty>No Garmin data yet. It shows up here after the exporter on your computer has run.</Empty>;
  }

  const latestDate = Object.keys(g.days).filter(d => d <= today() && METRIC_KEYS.some(k => k !== 'activity_count' && g.days[d][k] != null)).sort().pop();
  const latest = latestDate ? g.days[latestDate] : null;
  const sel = selDate && dates.includes(selDate) ? dates.indexOf(selDate) : -1;

  return (<>
    {g.synthetic && <div className="card" style={{ borderColor: '#d97706' }}><b>Sample data.</b> <span className="muted">Preview builds show made-up numbers so you can try the screen. Your real Garmin data appears in the live app.</span></div>}
    {g.error && <div className="card muted">{g.error}</div>}
    <div className={`muted health-fresh ${fresh.kind}`} role="status">{fresh.text}</div>

    {latest && latestDate && (
      <div className="card">
        <h2>Latest</h2>
        <div className="muted">{fmtDate(latestDate)}{latestDate < today() ? '' : ' (today)'}</div>
        {latestDate < today() && <div className="muted">Today’s data hasn’t come through from your watch yet.</div>}
        <div className="tiles">
          {TILES.map(k => {
            const at = lastDays(7).reverse().find(d => g.days[d]?.[k] != null), v = at ? g.days[at][k] : null;
            return (
              <div className="tile" key={k}>
                <div className="muted">{label(k).label}</div>
                <div className="big">{fmtVal(v)}<span className="muted">{v != null && label(k).unit ? ' ' + label(k).unit : ''}</span></div>
                {at && at !== latestDate && <div className="muted" style={{ fontSize: 12 }}>from {fmtDate(at, true)}</div>}
              </div>
            );
          })}
        </div>
      </div>
    )}

    <div className="card">
      <h2>Trend</h2>
      <div className="seg" role="group" aria-label="Range">
        {RANGES.map(r => <button key={r} className={range === r ? 'on' : ''} onClick={() => { setRange(r); setSelDate(null); }}>{r} days</button>)}
      </div>
      <select aria-label="Metric" value={metric} onChange={e => { setMetric(e.target.value as MetricKey); setSelDate(null); }}>
        {METRICS.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}
      </select>
      {sum
        ? <div className="health-sum" role="status">
          <b>Average {fmtVal(sum.mean)}{unit}</b>
          {sum.low != null && sum.high != null ? <> · likely {fmtVal(sum.low)}–{fmtVal(sum.high)}</> : <> · <span className="muted">too few days for a likely range</span></>}
          <div className="muted">{sum.n} of {completeDays} days have data (today not counted)</div>
        </div>
        : <div className="muted" style={{ margin: '8px 0' }}>No data for {m.label.toLowerCase()} in the last {range} days (not counting today).</div>}
      <TrendChart dates={dates} values={values} sel={sel} onSel={i => setSelDate(dates[i])} label={`${m.label}, last ${range} days`} />
      <div className="muted health-readout" style={{ minHeight: 20 }}>
        {sel >= 0 && <>{fmtDate(dates[sel])}: <b>{values[sel] == null ? 'no data' : fmtVal(values[sel]) + unit}</b></>}
      </div>
      <p className="muted" style={{ fontSize: 12 }}>“Likely range” is where your true typical level probably sits, given this many days. It is not the range of single days. Gaps mean the watch hadn’t synced.</p>
    </div>
  </>);
}
