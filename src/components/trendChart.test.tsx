import { render } from '@testing-library/react';
import { TrendChart } from './TrendChart';

const dates = (n: number) => Array.from({ length: n }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
const draw = (values: (number | null)[]) => render(<TrendChart dates={dates(values.length)} values={values} sel={-1} onSel={() => {}} label="t" />).container;

describe('TrendChart gaps', () => {
  it('breaks the line at a missing day instead of bridging or dropping to zero', () => {
    expect(draw([1, 2, null, 4, 5]).querySelectorAll('polyline').length).toBe(2);
    expect(draw([1, 2, 3]).querySelectorAll('polyline').length).toBe(1);
  });
  it('an isolated day has no line (just a dot) and a lone value is not joined to its neighbours', () => {
    const c = draw([1, null, 3]);
    expect(c.querySelectorAll('polyline').length).toBe(0);
    expect(c.querySelectorAll('circle').length).toBe(2);
  });
  it('plots nothing for a missing day (no point at zero)', () => {
    const c = draw([5, null, 5]);
    expect(c.querySelectorAll('circle').length).toBe(2);
  });
  it('shows an empty message when there is no data at all', () => {
    expect(draw([null, null]).textContent).toMatch(/No data in this period/);
  });
});
