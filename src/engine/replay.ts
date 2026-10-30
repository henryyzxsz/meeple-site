import type { Bar, Session } from '../data/types';
export const CLOSE_MIN = 389; // last 1-minute bar starts 15:59 ET
export const DECISION_MIN = 15; // the call is made at 9:45 ET, after the first 15 minutes
export type Dir = 'up' | 'down' | 'flat';
export const FLAT_BAND = 0.2; // percent
/** What is knowable at a given minute. No field here may depend on a bar after `minute`. */
export interface Info { minute: number; prev_close: number; open: number; last: number; gap_pct: number; move_since_open_pct: number; high: number; low: number; vwap: number }
/** Deterministic playback. Only bars up to the cursor are ever exposed (no look-ahead). */
export class Replay {
  private cursor: number;
  constructor(private s: Session, start = DECISION_MIN) { this.cursor = Math.max(0, start); }
  get session() { return { sym: this.s.sym, date: this.s.date, prev_close: this.s.prev_close, source: this.s.source, simulated: this.s.simulated, tag: this.s.tag }; }
  get minute() { return this.cursor; }
  get done() { return this.cursor >= CLOSE_MIN; }
  /** Bars whose minute is strictly before the cursor (a bar is complete once its minute has passed). */
  visible(): Bar[] { const out: Bar[] = []; for (const b of this.s.bars) { if (b[0] >= this.cursor) break; out.push(b); } return out; }
  seek(minute: number) { this.cursor = Math.min(CLOSE_MIN + 1, Math.max(0, Math.floor(minute))); return this; }
  step(n = 1) { return this.seek(this.cursor + n); }
  info(): Info { return infoFrom(this.s.prev_close, this.visible(), this.cursor); }
}
export function infoFrom(prev_close: number, bars: Bar[], minute: number): Info {
  if (!bars.length) return { minute, prev_close, open: prev_close, last: prev_close, gap_pct: 0, move_since_open_pct: 0, high: prev_close, low: prev_close, vwap: prev_close };
  const open = bars[0][1], last = bars[bars.length - 1][4]; let hi = -Infinity, lo = Infinity, pv = 0, v = 0;
  for (const b of bars) { hi = Math.max(hi, b[2]); lo = Math.min(lo, b[3]); const tp = (b[2] + b[3] + b[4]) / 3; pv += tp * b[5]; v += b[5]; }
  return { minute, prev_close, open, last, gap_pct: (open / prev_close - 1) * 100, move_since_open_pct: (last / open - 1) * 100, high: hi, low: lo, vwap: v ? pv / v : last };
}
/** How a round is scored: direction from the price at decision time to the final close. */
export function outcome(s: Session, decisionMinute = DECISION_MIN): { from: number; close: number; pct: number; dir: Dir } {
  const atDecision = infoFrom(s.prev_close, s.bars.filter(b => b[0] < decisionMinute), decisionMinute).last;
  const close = s.bars[s.bars.length - 1][4]; const pct = (close / atDecision - 1) * 100;
  return { from: atDecision, close, pct, dir: Math.abs(pct) < FLAT_BAND ? 'flat' : pct > 0 ? 'up' : 'down' };
}
