import { describe, expect, it } from 'vitest';
import { afterLosses, breakeven, maxGain, payoff } from '../src/learn/payoff';

describe('payoff', () => {
  it('prices a call at the deadline', () => {
    expect(payoff('call', 100, 3, 106)).toBe(3);
    expect(payoff('call', 100, 3, 90)).toBe(-3);
  });
  it('prices a put at the deadline', () => {
    expect(payoff('put', 100, 3, 90)).toBe(7);
    expect(payoff('put', 100, 3, 110)).toBe(-3);
  });
  it('never loses more than the premium', () => {
    for (let p = 80; p <= 120; p++) {
      expect(payoff('call', 104, 5, p)).toBeGreaterThanOrEqual(-5);
      expect(payoff('put', 96, 5, p)).toBeGreaterThanOrEqual(-5);
    }
  });
  it('is exactly zero at breakeven', () => {
    expect(payoff('call', 100, 3, breakeven('call', 100, 3))).toBe(0);
    expect(payoff('put', 100, 3, breakeven('put', 100, 3))).toBe(0);
  });
  it('caps a put at the strike and leaves a call open', () => {
    expect(maxGain('call', 100, 3)).toBe(Infinity);
    expect(maxGain('put', 100, 3)).toBe(97);
  });
});

describe('afterLosses', () => {
  it('shows how fast big pieces shrink a pile', () => {
    expect(afterLosses(1)).toBeCloseTo(95.1, 1);
    expect(afterLosses(5)).toBeCloseTo(77.4, 1);
    expect(afterLosses(20)).toBeCloseTo(32.8, 1);
    expect(afterLosses(50)).toBeCloseTo(3.1, 1);
  });
});
