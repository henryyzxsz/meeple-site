import { describe, expect, it } from 'vitest';
import { crew, dailyRound, dayKey, DECK, outcome, practiceRound, scoreCall, type Round } from '../src/game/rounds';

const round = (over: Partial<Round>): Round => ({ id: 't', real: false, day: 'x', prev: 500, gap: 0, first15: 0, close: 500, ...over });

describe('outcome', () => {
  it('calls anything within 0.20% of yesterday flat', () => {
    expect(outcome(round({ close: 500.95 })).dir).toBe('flat');
    expect(outcome(round({ close: 499.05 })).dir).toBe('flat');
  });
  it('calls bigger moves up or down', () => {
    expect(outcome(round({ close: 501.05 })).dir).toBe('up');
    expect(outcome(round({ close: 498.95 })).dir).toBe('down');
  });
});

describe('crew', () => {
  it('has each agent follow their own rule', () => {
    const [atlas, echo, shield, nova] = crew(round({ gap: 0.85, first15: -0.25 }));
    expect([atlas.vote, echo.vote, shield.vote]).toEqual(['down', 'up', 'down']);
    expect(nova.vote).toBe('down');
  });
  it('makes Shield take the other side of a big gap only', () => {
    expect(crew(round({ gap: -0.95 }))[2].vote).toBe('up');
    expect(crew(round({ gap: 0.5 }))[2].vote).toBe('flat');
  });
  it('makes Nova call flat when no two agents agree', () => {
    expect(crew(round({ gap: 0.22, first15: -0.3 }))[3].vote).toBe('flat');
  });
});

describe('scoreCall', () => {
  it('rewards confidence when right and costs more when wrong', () => {
    expect(['low', 'med', 'high'].map(c => scoreCall(true, c as 'low'))).toEqual([50, 100, 150]);
    expect(['low', 'med', 'high'].map(c => scoreCall(false, c as 'low'))).toEqual([0, -25, -75]);
  });
});

describe('the simulated deck', () => {
  const asRound = (s: (typeof DECK)[number]) => round(s);
  it('has unique rounds', () => expect(new Set(DECK.map(s => s.id)).size).toBe(DECK.length));
  it('covers up, down and flat days', () => expect(new Set(DECK.map(s => outcome(asRound(s)).dir)).size).toBe(3));
  it('includes days the crew gets right and days it gets wrong', () => {
    const hits = DECK.map(s => crew(asRound(s))[3].vote === outcome(asRound(s)).dir);
    expect(hits).toContain(true);
    expect(hits).toContain(false);
  });
  it('keeps the original sample round', () => {
    const first = DECK[0];
    expect([first.prev, first.gap, first.first15, first.close]).toEqual([500, 0.42, -0.18, 500.55]);
  });
});

describe('dailyRound', () => {
  const day = (n: number) => new Date(2026, 9, 1 + n, 12);
  it('gives every visitor the same round on a day', () => {
    expect(dailyRound(new Date(2026, 9, 30, 8))).toEqual(dailyRound(new Date(2026, 9, 30, 22)));
  });
  it('is labeled as simulated and tied to the date', () => {
    const R = dailyRound(day(0));
    expect(R.real).toBe(false);
    expect(R.id).toBe('daily-' + dayKey(day(0)));
  });
  it('walks the whole deck before repeating', () => {
    const seen = new Set(Array.from({ length: DECK.length }, (_, i) => { const R = dailyRound(day(i)); return `${R.prev}/${R.gap}`; }));
    expect(seen.size).toBe(DECK.length);
  });
});

describe('practiceRound', () => {
  it('prefers rounds you have not played', () => {
    const played = new Set(DECK.slice(1).map(s => 'practice-' + s.id));
    expect(practiceRound(played).id).toBe('practice-' + DECK[0].id);
  });
  it('still deals when every round has been played', () => {
    const played = new Set(DECK.map(s => 'practice-' + s.id));
    expect(practiceRound(played, () => 0).practice).toBe(true);
  });
});
