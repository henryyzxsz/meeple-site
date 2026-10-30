import { describe, it, expect } from 'vitest';
import { generatePuzzle, MAP_BARS, BARS } from '../src/puzzle/generate';
import { renderChart } from '../src/chart/chart';
describe('chart', () => {
  const p = generatePuzzle('2026-10-30');
  it('draws only the revealed bars', () => {
    const svg = renderChart(p, { shown: MAP_BARS });
    expect((svg.match(/<g class="c /g) || []).length).toBe(MAP_BARS);
    expect(svg).toContain('Imaginary data. Not a real market.');
  });
  it('does not leak hidden bars into the axis or labels', () => {
    const svg = renderChart(p, { shown: MAP_BARS });
    const later = p.bars.slice(MAP_BARS).map(b => `C ${b[3].toFixed(2)}<`);
    for (const s of later) expect(svg).not.toContain(s);
  });
  it('renders a full day without NaN', () => {
    const svg = renderChart(p, { shown: BARS });
    expect((svg.match(/<g class="c /g) || []).length).toBe(BARS);
    expect(svg).not.toMatch(/NaN|Infinity/);
  });
});
