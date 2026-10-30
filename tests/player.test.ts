import { describe, expect, it } from 'vitest';
import { addRound, firstPlays, levelFor, newPlayer, stats, streaks, type PlayedRound } from '../src/game/player';

const on = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).toISOString();
const played = (over: Partial<PlayedRound> = {}): PlayedRound => ({ id: 'r1', day: 'x', real: false, call: 'up', conf: 'med', reason: 'gut', outcome: 'up', correct: true, botCorrect: false, points: 100, at: on(2026, 10, 30), ...over });

describe('addRound', () => {
  it('adds the points of a new round', () => {
    expect(addRound(newPlayer(), played()).points).toBe(100);
  });
  it('never scores a replay', () => {
    const o = addRound(addRound(newPlayer(), played()), played());
    expect(o.points).toBe(100);
    expect(o.rounds[1].points).toBe(0);
  });
  it('keeps negative rounds', () => {
    expect(addRound(newPlayer(), played({ points: -75 })).points).toBe(-75);
  });
});

describe('firstPlays', () => {
  it('counts each round once, as first played', () => {
    const list = firstPlays([played(), played({ correct: false }), played({ id: 'r2' })]);
    expect(list.map(r => r.id)).toEqual(['r1', 'r2']);
    expect(list[0].correct).toBe(true);
  });
});

describe('levelFor', () => {
  it('opens levels at 0, 1, 3 and 5 rounds', () => {
    expect([0, 1, 2, 3, 4, 5, 40].map(n => levelFor(n).n)).toEqual([1, 2, 2, 3, 3, 4, 4]);
  });
});

describe('streaks', () => {
  const now = new Date(2026, 9, 30, 18);
  const days = (...ds: [number, number, number][]) => ds.map((d, i) => played({ id: 'r' + i, at: on(...d) }));
  it('is zero with no rounds', () => expect(streaks([], now)).toEqual({ current: 0, best: 0 }));
  it('counts days in a row ending today', () => {
    expect(streaks(days([2026, 10, 28], [2026, 10, 29], [2026, 10, 30]), now).current).toBe(3);
  });
  it('stays alive until today ends', () => {
    expect(streaks(days([2026, 10, 28], [2026, 10, 29]), now).current).toBe(2);
  });
  it('breaks after a missed day but keeps the best run', () => {
    expect(streaks(days([2026, 10, 20], [2026, 10, 21], [2026, 10, 22], [2026, 10, 28]), now)).toEqual({ current: 0, best: 3 });
  });
  it('crosses month ends', () => {
    expect(streaks(days([2026, 9, 30], [2026, 10, 1]), new Date(2026, 9, 1, 18)).current).toBe(2);
  });
  it('counts two rounds on one day once', () => {
    expect(streaks(days([2026, 10, 30], [2026, 10, 30]), now).current).toBe(1);
  });
  it('ignores practice rounds', () => {
    expect(streaks([played({ practice: true })], now).current).toBe(0);
  });
});

describe('stats', () => {
  const votes = { atlas: 'up', echo: 'down', shield: 'flat', nova: 'up' } as const;
  it('tallies you, the bot and each confidence level', () => {
    const S = stats([played(), played({ id: 'r2', conf: 'high', correct: false, botCorrect: true })]);
    expect([S.played, S.right, S.botRight]).toEqual([2, 1, 1]);
    expect(S.byConf.med).toEqual({ n: 1, right: 1 });
    expect(S.byConf.high).toEqual({ n: 1, right: 0 });
  });
  it('grades each crew member against the outcome', () => {
    const S = stats([played({ votes })]);
    expect(S.byCrew.atlas.right).toBe(1);
    expect(S.byCrew.echo.right).toBe(0);
  });
  it('does not let a replay improve a record', () => {
    expect(stats([played({ correct: false }), played()]).right).toBe(0);
  });
  it('copes with older saved rounds that have no votes', () => {
    expect(stats([played()]).byCrew.nova).toEqual({ n: 0, right: 0 });
  });
});
