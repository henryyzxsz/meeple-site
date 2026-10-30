// Beat the Bot game rules. Pure functions, shared by the player and (later) the bot side.
import type { Puzzle, PatternId } from '../puzzle/generate';
import { BARS, MAP_BARS, TURNS, FORCED_EXIT_BAR } from '../puzzle/generate';

export type Read = 'up' | 'down' | 'range';
export type StopKind = 'tight' | 'normal' | 'wide';
export type TargetKind = 'small' | 'medium' | 'large';
/** L long, S short, P pass, H hold, X exit, '.' no decision left (trade already closed). */
export type Action = 'L' | 'S' | 'P' | 'H' | 'X' | '.';
export const STOP_ATR: Record<StopKind, number> = { tight: 0.7, normal: 1.5, wide: 2.5 };
export const TARGET_ATR: Record<TargetKind, number> = { small: 1.5, medium: 3, large: 5 };

export interface Trade {
  dir: 1 | -1; entryBar: number; entry: number; stop: number; target: number; stopKind: StopKind; targetKind: TargetKind;
  exitBar?: number; exit?: number; reason?: 'stop' | 'target' | 'exit' | 'close';
}
export interface TurnRec { turn: number; at: number; action: Action }
export interface Side { trade: Trade | null; turns: TurnRec[] }
export interface BoardMap { levels: number[]; read: Read | null; pattern: PatternId | null }
export interface Move { action: Action; stop?: StopKind; target?: TargetKind }

export const newSide = (): Side => ({ trade: null, turns: [] });
export const isOpen = (s: Side) => !!s.trade && s.trade.exitBar === undefined;
export const isClosed = (s: Side) => !!s.trade && s.trade.exitBar !== undefined;
/** Moves the side may make at a turn. */
export const legal = (s: Side): Action[] => isClosed(s) ? ['.'] : isOpen(s) ? ['H', 'X'] : ['L', 'S', 'P'];

/** Average bar range of the last 12 revealed bars (a simple volatility yardstick). */
export function atr(p: Puzzle, shown: number): number {
  const xs = p.bars.slice(Math.max(0, shown - 12), shown);
  return xs.reduce((a, b) => a + (b[1] - b[2]), 0) / (xs.length || 1);
}
/** Index of the next turn after `turnIdx`, as a bar count; the day's end after the last turn. */
export const chunkEnd = (turnIdx: number) => turnIdx + 1 < TURNS.length ? TURNS[turnIdx + 1] : BARS;

/** Applies a move made at turn `turnIdx` (TURNS[turnIdx] bars revealed). Returns a new side; does not simulate forward. */
export function applyMove(p: Puzzle, s: Side, turnIdx: number, m: Move): Side {
  const at = TURNS[turnIdx], ok = legal(s);
  const action: Action = ok.includes(m.action) ? m.action : ok.includes('P') ? 'P' : ok.includes('H') ? 'H' : '.';
  const out: Side = { trade: s.trade ? { ...s.trade } : null, turns: [...s.turns, { turn: turnIdx, at, action }] };
  const px = p.bars[at][0];               // the next bar's open
  if (action === 'L' || action === 'S') {
    const dir = action === 'L' ? 1 : -1, a = atr(p, at), sk = m.stop || 'normal', tk = m.target || 'medium';
    out.trade = { dir, entryBar: at, entry: px, stop: px - dir * STOP_ATR[sk] * a, target: px + dir * TARGET_ATR[tk] * a, stopKind: sk, targetKind: tk };
  } else if (action === 'X' && out.trade) {
    Object.assign(out.trade, { exitBar: at, exit: px, reason: 'exit' as const });
  }
  return out;
}

/** Walks an open trade through bars [from, to); closes it on stop, target, or the 3:25 forced exit. */
export function simulate(p: Puzzle, s: Side, from: number, to: number): Side {
  if (!isOpen(s)) return s;
  const t = { ...s.trade! };
  for (let i = Math.max(from, t.entryBar); i < to; i++) {
    const [o, h, l] = p.bars[i];
    if (i === FORCED_EXIT_BAR) { Object.assign(t, { exitBar: i, exit: o, reason: 'close' }); break; }
    const hitStop = t.dir === 1 ? l <= t.stop : h >= t.stop, hitTgt = t.dir === 1 ? h >= t.target : l <= t.target;
    if (hitStop) {                                          // stop first when both touch: the cautious assumption
      const gapThrough = t.dir === 1 ? o < t.stop : o > t.stop;
      Object.assign(t, { exitBar: i, exit: gapThrough ? o : t.stop, reason: 'stop' }); break;
    }
    if (hitTgt) { const gap = t.dir === 1 ? o > t.target : o < t.target; Object.assign(t, { exitBar: i, exit: gap ? o : t.target, reason: 'target' }); break; }
  }
  return { ...s, trade: t };
}

export const tradeR = (t: Trade | null, mark?: number): number => {
  if (!t) return 0; const px = t.exit ?? mark; if (px === undefined) return 0;
  return t.dir * (px - t.entry) / Math.abs(t.entry - t.stop);
};
export const round1 = (x: number) => Math.round(x * 10) / 10 + 0;

/** Plays a full side from a list of moves (missing moves default to pass/hold). Handy for tests and replays. */
export function playThrough(p: Puzzle, moves: Move[]): Side {
  let s = newSide();
  for (let k = 0; k < TURNS.length; k++) {
    s = isClosed(s) ? { ...s, turns: [...s.turns, { turn: k, at: TURNS[k], action: '.' }] } : applyMove(p, s, k, moves[k] || { action: isOpen(s) ? 'H' : 'P' });
    s = simulate(p, s, TURNS[k], chunkEnd(k));
  }
  return s;
}

/** What the opening bars actually did: the "right" trend read. */
export function openingRead(p: Puzzle): Read {
  const xs = p.bars.slice(0, MAP_BARS), hi = Math.max(...xs.map(b => b[1])), lo = Math.min(...xs.map(b => b[2]));
  const net = xs[MAP_BARS - 1][3] - xs[0][0];
  return Math.abs(net) > 0.45 * (hi - lo) ? (net > 0 ? 'up' : 'down') : 'range';
}
