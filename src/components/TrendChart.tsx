import { dateObj, fmt } from '../lib/format';
import { niceTicks } from './Chart';

/** Line chart of one value per day. Missing days are drawn as GAPS (the line breaks), never as zero. */
export function TrendChart({ dates, values, sel, onSel, label }: {
  dates: string[]; values: (number | null)[]; sel: number; onSel: (i: number) => void; label: string;
}) {
  const W = 340, H = 200, ml = 42, mr = 14, mt = 12, mb = 26, iw = W - ml - mr, ih = H - mt - mb;
  const have = values.filter((v): v is number => v != null);
  if (!have.length) return <div className="empty" style={{ padding: 20 }}>No data in this period.</div>;
  const ticks = niceTicks(Math.min(...have), Math.max(...have), 4);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1], N = dates.length;
  const X = (i: number) => (N === 1 ? ml + iw / 2 : ml + (i / (N - 1)) * iw);
  const Y = (v: number) => mt + ih - ((v - y0) / (y1 - y0)) * ih;
  const lab = (d: string) => dateObj(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const runs: number[][] = [];
  values.forEach((v, i) => { if (v == null) return; const last = runs[runs.length - 1]; if (last && last[last.length - 1] === i - 1) last.push(i); else runs.push([i]); });
  const colW = N === 1 ? iw : iw / (N - 1);
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {ticks.map(t => (
        <g key={t}><line className="grid" x1={ml} x2={W - mr} y1={Y(t)} y2={Y(t)} /><text x={ml - 6} y={Y(t) + 3} textAnchor="end">{fmt(t)}</text></g>
      ))}
      <text x={ml} y={H - 8} textAnchor="start">{lab(dates[0])}</text>
      {N > 2 && <text x={X((N - 1) / 2)} y={H - 8} textAnchor="middle">{lab(dates[Math.round((N - 1) / 2)])}</text>}
      {N > 1 && <text x={W - mr} y={H - 8} textAnchor="end">{lab(dates[N - 1])}</text>}
      {runs.filter(r => r.length > 1).map(r => <polyline key={r[0]} className="line" points={r.map(i => X(i) + ',' + Y(values[i]!)).join(' ')} />)}
      {values.map((v, i) => v == null ? null
        : (N <= 31 || i === sel || runs.some(r => r.length === 1 && r[0] === i)) && <circle key={i} className={`pt${i === sel ? ' sel' : ''}`} cx={X(i)} cy={Y(v)} r={i === sel ? 5 : N <= 31 ? 3 : 3.5} />)}
      {dates.map((d, i) => (
        <rect key={d} data-act="day" x={X(i) - colW / 2} y={mt} width={colW} height={ih} fill="transparent" style={{ cursor: 'pointer' }} onClick={() => onSel(i)} />
      ))}
    </svg>
  );
}
