import { describe, expect, test } from 'vitest';
import { generatePuzzle, PATTERNS, BARS, dailySeed, puzzleNumber, type Puzzle, type PatternId } from '../src/puzzle/generate';

const N = 600;
const all: Puzzle[] = Array.from({ length: N }, (_, i) => generatePuzzle('seed-' + i));
const of = (id: PatternId) => all.filter(p => p.pattern === id);
const pct = (a: number, b: number) => (a / b - 1) * 100;
const closes = (p: Puzzle) => p.bars.map(b => b[3]);
const at = (p: Puzzle, i: number) => p.bars[i][3];
const o = (p: Puzzle) => p.levels.dayOpen;

describe('puzzle generator', () => {
  test('same seed gives identical data', () => {
    expect(generatePuzzle('2026-10-30')).toEqual(generatePuzzle('2026-10-30'));
    expect(generatePuzzle('a')).not.toEqual(generatePuzzle('b'));
  });
  test('no NaNs, no negative prices, valid OHLC, 78 bars', () => {
    for (const p of all) {
      expect(p.bars.length).toBe(BARS);
      for (const [op, h, l, c, v] of p.bars) {
        for (const x of [op, h, l, c, v]) expect(Number.isFinite(x)).toBe(true);
        expect(l).toBeGreaterThan(0); expect(h).toBeGreaterThanOrEqual(Math.max(op, c)); expect(l).toBeLessThanOrEqual(Math.min(op, c)); expect(v).toBeGreaterThan(0);
      }
      for (const x of Object.values(p.levels)) expect(Number.isFinite(x) && x > 0).toBe(true);
      expect(p.prior.high).toBeGreaterThanOrEqual(p.prior.close); expect(p.prior.low).toBeLessThanOrEqual(p.prior.close);
    }
  });
  test('every template shows up', () => { for (const t of PATTERNS) expect(of(t.id).length).toBeGreaterThan(30); });
  test('no two days look identical', () => { expect(new Set(all.map(p => closes(p).join())).size).toBe(N); });
  const share = (id: PatternId, ok: (p: Puzzle) => boolean) => { const xs = of(id); return xs.filter(ok).length / xs.length; };
  test('gap-and-go: big gap, day closes further in the gap direction', () => {
    expect(share('gap_and_go', p => Math.abs(p.gapPct) >= 0.5 && Math.sign(pct(at(p, 77), o(p))) === Math.sign(p.gapPct) && Math.abs(pct(at(p, 77), o(p))) > 0.5)).toBeGreaterThan(0.95);
  });
  test('gap-fill: big gap, price gets back to the prior close', () => {
    expect(share('gap_fill', p => Math.abs(p.gapPct) >= 0.5 && p.bars.some(b => b[2] <= p.prior.close * 1.001 && b[1] >= p.prior.close * 0.999))).toBeGreaterThan(0.95);
  });
  test('dip-and-turn: early extreme against the day, close beyond the open the other way', () => {
    expect(share('dip_and_turn', p => {
      const c = closes(p), ext = p.dir === 1 ? c.indexOf(Math.min(...c)) : c.indexOf(Math.max(...c));
      return ext >= 6 && ext <= 26 && p.dir * pct(c[77], o(p)) > 0.2;
    })).toBeGreaterThan(0.9);
  });
  test('V-reversal: midday extreme, most of the move recovered', () => {
    expect(share('v_reversal', p => {
      const c = closes(p), e = p.dir === 1 ? Math.min(...c) : Math.max(...c), i = c.indexOf(e);
      return i >= 22 && i <= 48 && Math.abs(c[77] - e) / Math.abs(o(p) - e) > 0.55;
    })).toBeGreaterThan(0.9);
  });
  test('trend day: closes near the extreme, well away from the open', () => {
    expect(share('trend_day', p => {
      const c = closes(p), hi = Math.max(...c), lo = Math.min(...c), pos = (c[77] - lo) / (hi - lo);
      return p.dir * pct(c[77], o(p)) > 0.9 && (p.dir === 1 ? pos > 0.8 : pos < 0.2);
    })).toBeGreaterThan(0.9);
  });
  test('choppy range: small net move and a tight range', () => {
    expect(share('choppy_range', p => { const c = closes(p); return Math.abs(pct(c[77], o(p))) < 0.45 && pct(Math.max(...c), Math.min(...c)) < 1.1; })).toBeGreaterThan(0.9);
  });
  test('fakeout breakout: pokes past the early range, then closes back through it', () => {
    expect(share('fakeout_breakout', p => {
      const c = closes(p), early = c.slice(0, 26), late = c.slice(26, 45);
      return p.dir === 1 ? Math.max(...late) > Math.max(...early) && c[77] < Math.max(...early) - 0.3 / 100 * o(p)
        : Math.min(...late) < Math.min(...early) && c[77] > Math.min(...early) + 0.3 / 100 * o(p);
    })).toBeGreaterThan(0.9);
  });
  test('afternoon fade: peak after late morning, most of it given back', () => {
    expect(share('afternoon_fade', p => {
      const c = closes(p), e = p.dir === 1 ? Math.max(...c) : Math.min(...c), i = c.indexOf(e);
      return i >= 28 && i <= 60 && Math.abs(c[77] - o(p)) / Math.abs(e - o(p)) < 0.55;
    })).toBeGreaterThan(0.9);
  });
  test('hindsight best trade enters at a turn and exits no later than 3:25', () => {
    for (const p of all) { expect(p.best).not.toBeNull(); expect([17, 29, 41, 53, 65]).toContain(p.best!.entryBar); expect(p.best!.exitBar).toBeLessThanOrEqual(71); }
  });
  test('daily seed uses New York time and numbers from launch', () => {
    expect(dailySeed(new Date('2026-10-31T03:30:00Z'))).toBe('2026-10-30');
    expect(dailySeed(new Date('2026-10-31T04:30:00Z'))).toBe('2026-10-31');
    expect(puzzleNumber('2026-10-30')).toBe(1); expect(puzzleNumber('2026-12-10')).toBe(42);
  });
});
