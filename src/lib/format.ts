import type { Exercise, SetRec } from './types';

export const pad = (n: number) => String(n).padStart(2, '0');
export const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
export const dateObj = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const fmtDate = (s: string, short?: boolean) =>
  dateObj(s).toLocaleDateString(undefined, short ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
/** Parse a typed value ("12,5", "") into a number, or null. */
export const num = (v: unknown): number | null => {
  if (v === '' || v == null) return null;
  const n = Number(String(v).replace(',', '.'));
  return isFinite(n) ? n : null;
};
export const fmt = (n: number | null) => (n == null ? '' : String(+n.toFixed(2)));
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const unitText = (ex: Exercise) => (ex.unit === 'kg' ? 'kg' : ex.unit === 'bw' ? 'bodyweight' : ex.label || 'units');
export const weightHdr = (ex: Exercise) => (ex.unit === 'kg' ? 'kg' : ex.unit === 'bw' ? '+kg' : ex.label || 'units');
export const suffixFor = (ex: Exercise) => (ex.unit === 'bw' ? ' reps' : ex.unit === 'kg' ? ' kg' : ' ' + (ex.label || ''));
export function setText(ex: Exercise, s: SetRec): string {
  const r = s.reps == null ? '?' : fmt(s.reps), w = s.weight;
  if (ex.unit === 'bw') return r + (w ? ' +' + fmt(w) + 'kg' : '');
  const u = ex.unit === 'kg' ? 'kg' : ex.label || '';
  return w == null ? r + ' reps' : r + ' × ' + fmt(w) + u;
}
