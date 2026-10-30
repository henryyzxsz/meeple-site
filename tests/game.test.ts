import { describe, it, expect } from 'vitest';
import { generatePuzzle, TURNS, BARS, FORCED_EXIT_BAR, MAP_BARS } from '../src/puzzle/generate';
import { playThrough, applyMove, newSide, simulate, tradeR, legal, openingRead } from '../src/game/engine';
import { score, shareText, outcome, processScore } from '../src/game/score';
import { crewCards } from '../src/game/insights';

const seeds = Array.from({ length: 60 }, (_, i) => `p-t${i}`);
describe('game engine', () => {
  it('passing every turn scores 0R with no trade', () => {
    for (const s of seeds.slice(0, 10)) { const p = generatePuzzle(s); const side = playThrough(p, []); expect(side.trade).toBeNull(); expect(score(p, { levels: [], read: null, pattern: null }, side).r).toBe(0); expect(side.turns.length).toBe(TURNS.length); }
  });
  it('one trade only, always closed by the 3:25 rule at the latest', () => {
    for (const s of seeds) {
      const p = generatePuzzle(s);
      const side = playThrough(p, [{ action: 'L', stop: 'wide', target: 'large' }, { action: 'S' }, { action: 'H' }, { action: 'H' }, { action: 'H' }]);
      expect(side.trade!.dir).toBe(1);
      expect(side.trade!.exitBar).toBeLessThanOrEqual(FORCED_EXIT_BAR);
      if (side.trade!.reason === 'close') expect(side.trade!.exit).toBe(p.bars[FORCED_EXIT_BAR][0]);
    }
  });
  it('stops and targets trigger inside revealed bars at the right price', () => {
    for (const s of seeds) {
      const p = generatePuzzle(s);
      const side = playThrough(p, [{ action: 'S', stop: 'tight', target: 'small' }]);
      const t = side.trade!;
      if (t.reason === 'stop') expect(tradeR(t)).toBeLessThanOrEqual(-0.99);
      if (t.reason === 'target') expect(tradeR(t)).toBeGreaterThan(0);
      for (let i = t.entryBar; i < t.exitBar!; i++) { const [, h, l] = p.bars[i]; expect(h).toBeLessThan(t.stop); expect(l).toBeGreaterThan(t.target); }
    }
  });
  it('entering at the last turn is forced out at bar 71', () => {
    const p = generatePuzzle('p-last');
    let s = newSide(); for (let k = 0; k < 4; k++) s = applyMove(p, s, k, { action: 'P' });
    s = applyMove(p, s, 4, { action: 'L', stop: 'wide', target: 'large' }); s = simulate(p, s, TURNS[4], BARS);
    expect(s.trade!.entryBar).toBe(66); expect(s.trade!.exitBar).toBeLessThanOrEqual(71);
  });
  it('illegal moves fall back safely', () => {
    const p = generatePuzzle('p-x'); const s = applyMove(p, newSide(), 0, { action: 'H' });
    expect(s.turns[0].action).toBe('P'); expect(legal(s)).toEqual(['L', 'S', 'P']);
  });
});
describe('scoring', () => {
  it('awards level points within 0.1% of key levels and the right read', () => {
    const p = generatePuzzle('2026-10-30');
    const map = { levels: [p.levels.priorHigh * 1.0005, p.levels.dayOpen, p.levels.priorLow * 1.01], read: openingRead(p), pattern: p.pattern };
    const pr = processScore(p, map, newSide());
    expect(pr.levels).toBe(2); expect(pr.read).toBe(true); expect(pr.pattern).toBe(true); expect(pr.points).toBe(6);
  });
  it('share text is spoiler free', () => {
    const p = generatePuzzle('2026-10-30');
    const r = score(p, { levels: [], read: 'up', pattern: null }, playThrough(p, [{ action: 'L' }]));
    const t = shareText(1, r, null, 'https://themeeple.vercel.app/play');
    expect(t).toContain('Meeple #1'); expect(t).not.toMatch(/\d+\.\d{2}/); expect(t).not.toMatch(/\$/);
    expect(t).not.toContain('Gap');
  });
  it('outcomes and insights', () => {
    expect(outcome(1, 0.98)).toBe('tied'); expect(outcome(1, 0)).toBe('beat'); expect(outcome(-1, 0)).toBe('lost');
    for (const s of seeds.slice(0, 20)) {
      const p = generatePuzzle(s); const side = playThrough(p, [{ action: 'P' }, { action: 'L' }]);
      const cards = crewCards(p, { levels: [], read: 'range', pattern: null }, side, score(p, { levels: [], read: 'range', pattern: null }, side));
      expect(cards.length).toBe(3);
      for (const c of cards) { expect(c.text).not.toMatch(/NaN|undefined|\$|\b(signal|alert|tip|recommendation|guaranteed)\b/i); }
    }
    expect(MAP_BARS).toBe(18);
  });
});
