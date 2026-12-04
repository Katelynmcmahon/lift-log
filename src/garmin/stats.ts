/* Average and "likely range" (a 95% confidence interval on the mean), no libraries. */

// Two-sided 95% t critical values by degrees of freedom.
const T95: Record<number, number> = {
  1: 12.706, 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571, 6: 2.447, 7: 2.365, 8: 2.306, 9: 2.262, 10: 2.228,
  11: 2.201, 12: 2.179, 13: 2.16, 14: 2.145, 15: 2.131, 16: 2.12, 17: 2.11, 18: 2.101, 19: 2.093, 20: 2.086,
  21: 2.08, 22: 2.074, 23: 2.069, 24: 2.064, 25: 2.06, 26: 2.056, 27: 2.052, 28: 2.048, 29: 2.045, 30: 2.042,
  40: 2.021, 60: 2.0, 120: 1.98
};
/** Uses the next tabulated df at or below `df` (slightly wider, i.e. conservative). */
export function tCrit95(df: number): number {
  if (df < 1) return NaN;
  if (df > 120) return 1.96;
  for (let d = Math.floor(df); d >= 1; d--) if (T95[d] !== undefined) return T95[d];
  return NaN;
}

export interface Summary { n: number; mean: number; low: number | null; high: number | null }
export const MIN_DAYS_FOR_RANGE = 3;

/** Summary of the non-null values. null when there are none. The range needs >= 3 days. */
export function summarize(values: (number | null | undefined)[]): Summary | null {
  const v = values.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  const n = v.length;
  if (!n) return null;
  const mean = v.reduce((a, b) => a + b, 0) / n;
  if (n < MIN_DAYS_FOR_RANGE) return { n, mean, low: null, high: null };
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
  const half = tCrit95(n - 1) * sd / Math.sqrt(n);
  return { n, mean, low: mean - half, high: mean + half };
}
