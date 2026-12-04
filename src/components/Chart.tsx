import { dateObj, fmt } from '../lib/format';

export interface Pt { date: string; v: number; sets: import('../lib/types').SetRec[]; pr: boolean }

export function niceTicks(lo: number, hi: number, n: number): number[] {
  if (hi === lo) { const p = Math.max(1, Math.abs(lo) * 0.1); lo -= p; hi += p; }
  const raw = (hi - lo) / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
  const a = Math.floor(lo / step + 1e-9) * step, b = Math.ceil(hi / step - 1e-9) * step, t: number[] = [];
  for (let v = a; v <= b + step / 2; v += step) t.push(+v.toFixed(6));
  return t;
}

export function Chart({ pts, sel, onSel }: { pts: Pt[]; sel: number; onSel: (i: number) => void }) {
  const W = 340, H = 220, ml = 42, mr = 14, mt = 14, mb = 28, iw = W - ml - mr, ih = H - mt - mb;
  const vals = pts.map(p => p.v);
  const ticks = niceTicks(Math.min(...vals), Math.max(...vals), 4);
  const y0 = ticks[0], y1 = ticks[ticks.length - 1];
  const ts = pts.map(p => dateObj(p.date).getTime()), t0 = Math.min(...ts), t1 = Math.max(...ts);
  const X = (t: number) => (t1 === t0 ? ml + iw / 2 : ml + ((t - t0) / (t1 - t0)) * iw);
  const Y = (v: number) => mt + ih - ((v - y0) / (y1 - y0)) * ih;
  const multiYear = new Date(t1).getFullYear() !== new Date(t0).getFullYear();
  const lab = (t: number) => new Date(t).toLocaleDateString(undefined, multiYear ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' });
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Progress chart">
      {ticks.map(t => (
        <g key={t}>
          <line className="grid" x1={ml} x2={W - mr} y1={Y(t)} y2={Y(t)} />
          <text x={ml - 6} y={Y(t) + 3} textAnchor="end">{fmt(t)}</text>
        </g>
      ))}
      {t1 === t0
        ? <text x={X(t0)} y={H - 8} textAnchor="middle">{lab(t0)}</text>
        : (<>
          <text x={ml} y={H - 8} textAnchor="start">{lab(t0)}</text>
          <text x={W - mr} y={H - 8} textAnchor="end">{lab(t1)}</text>
          {pts.length > 2 && <text x={X((t0 + t1) / 2)} y={H - 8} textAnchor="middle">{lab((t0 + t1) / 2)}</text>}
        </>)}
      {pts.length > 1 && <polyline className="line" points={pts.map((p, i) => X(ts[i]) + ',' + Y(p.v)).join(' ')} />}
      {pts.map((p, i) => (
        <g key={i}>
          <circle className={`pt${i === sel ? ' sel' : ''}${p.pr ? ' pr' : ''}`} cx={X(ts[i])} cy={Y(p.v)} r={i === sel ? 5.5 : 4} />
          <circle data-act="pt" data-i={i} cx={X(ts[i])} cy={Y(p.v)} r={14} fill="transparent" style={{ cursor: 'pointer' }} onClick={() => onSel(i)} />
        </g>
      ))}
    </svg>
  );
}
