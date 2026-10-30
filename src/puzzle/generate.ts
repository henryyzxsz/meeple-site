/**
 * Deterministic imaginary-day generator for "Beat the Bot".
 * Everything here is FICTIONAL data for the made-up ticker MEEP. Same seed -> identical day.
 */
import { hashSeed, rng } from '../engine/rng';

export const TICKER = 'MEEP';
export const BARS = 78;                       // 5-minute bars, 9:30-16:00 ET
export const MAP_BARS = 18;                   // visible while mapping the board
export const TURNS = [18, 30, 42, 54, 66];    // turn happens after this many bars are revealed
export const FORCED_EXIT_BAR = 71;            // bar 71 starts 15:25 ET ("3:25 rule"): exit at its open
export const LAUNCH_DATE = '2026-10-30';      // puzzle #1

export type PatternId = 'gap_and_go' | 'gap_fill' | 'dip_and_turn' | 'v_reversal' | 'trend_day' | 'choppy_range' | 'fakeout_breakout' | 'afternoon_fade';
export const PATTERNS: { id: PatternId; name: string }[] = [
  { id: 'gap_and_go', name: 'Gap-and-go' }, { id: 'gap_fill', name: 'Gap-fill' },
  { id: 'dip_and_turn', name: 'Dip-and-turn' }, { id: 'v_reversal', name: 'V-reversal' },
  { id: 'trend_day', name: 'Trend day' }, { id: 'choppy_range', name: 'Choppy range' },
  { id: 'fakeout_breakout', name: 'Fakeout breakout' }, { id: 'afternoon_fade', name: 'Afternoon fade' },
];

/** [open, high, low, close, volume] */
export type Bar = [number, number, number, number, number];
export interface KeyLevels { vwap: number; vwapAtMap: number; priorHigh: number; priorLow: number; dayOpen: number; round: number }
export interface BestTrade { dir: 'long' | 'short'; entryBar: number; exitBar: number; entry: number; exit: number; movePct: number }
export interface Puzzle {
  seed: string; ticker: string; pattern: PatternId; dir: 1 | -1;
  prior: { close: number; high: number; low: number };
  gapPct: number; bars: Bar[]; vwap: number[]; levels: KeyLevels; best: BestTrade | null;
}

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
/** Time of a bar's start, minutes after 9:30. */
export const barTime = (i: number) => { const m = 570 + i * 5; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
/** Round-number step used by the bot (10^floor(log10 p) / 20). */
export const roundStep = (p: number) => 10 ** Math.floor(Math.log10(p)) / 20;

/** Shape (percent from the day's open, before noise) for each template. */
function shapeFor(id: PatternId, R: () => number, dir: 1 | -1, gap: number): (t: number) => number {
  const u = (a: number, b: number) => a + (b - a) * R();
  switch (id) {
    case 'gap_and_go': { const A = u(0.9, 1.6), k = u(14, 26); return t => dir * A * (1 - Math.exp(-t / k)); }
    case 'gap_fill': { const end = u(34, 48), extra = u(0, 0.25); return t => -gap * smooth(t / end) - Math.sign(gap) * extra * smooth((t - end) / 20); }
    case 'dip_and_turn': { const D = u(0.7, 1.1), at = Math.round(u(10, 16)), up = u(0.5, 1.0);
      return t => t <= at ? -dir * D * smooth(t / at) : -dir * D + dir * (D + up) * smooth((t - at) / u(26, 26.0001)); }
    case 'v_reversal': { const D = u(1.1, 1.8), at = Math.round(u(30, 40)), back = u(0.75, 1.05);
      return t => t <= at ? -dir * D * smooth(t / at) : -dir * D + dir * D * back * smooth((t - at) / (77 - at - 6)); }
    case 'trend_day': { const A = u(1.2, 2.2); return t => dir * A * (t / 77) ** 0.9; }
    case 'choppy_range': { const P = u(14, 22), ph = u(0, 6.28), A = u(0.18, 0.28); return t => A * Math.sin(2 * Math.PI * t / P + ph) - A * Math.sin(ph); }
    case 'fakeout_breakout': { const top = u(0.35, 0.5), at = Math.round(u(32, 38)), pop = u(0.3, 0.45), fall = u(0.6, 1.0);
      return t => t < at - 6 ? top * 0.5 * (1 - Math.cos(2 * Math.PI * t / 13)) * dir
        : t < at ? dir * (top + pop * smooth((t - (at - 6)) / 6))
        : dir * (top + pop - (top + pop + fall) * smooth((t - at) / 22)); }
    case 'afternoon_fade': { const peak = u(0.9, 1.4), at = Math.round(u(38, 50)), keep = u(-0.3, 0.25);
      return t => t <= at ? dir * peak * smooth(t / at) : dir * (peak - (peak - keep * peak) * smooth((t - at) / (77 - at))); }
  }
}

export function generatePuzzle(seed: string): Puzzle {
  const R = rng(hashSeed('meep:' + seed));
  const u = (a: number, b: number) => a + (b - a) * R();
  const z = () => { const a = Math.max(R(), 1e-12), b = R(); return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * b); };
  const pattern = PATTERNS[Math.floor(R() * PATTERNS.length)].id;
  const dir: 1 | -1 = R() < 0.5 ? 1 : -1;
  const priorClose = r4(u(40, 180));
  let gap = 0;
  if (pattern === 'gap_and_go' || pattern === 'gap_fill') gap = dir * u(0.6, 1.2) * (pattern === 'gap_fill' ? 1 : 1);
  else if (pattern === 'trend_day') gap = dir * u(0.1, 0.4);
  else gap = u(-0.25, 0.25);
  const open = priorClose * (1 + gap / 100);
  const shape = shapeFor(pattern, R, dir, gap);
  // Noise: AR(1) around the shape with clustered volatility and rare small jumps.
  const base = pattern === 'choppy_range' ? 0.045 : 0.06;
  let n = 0, v = base * base, e = 0;
  const closes: number[] = [];
  for (let t = 0; t < BARS; t++) {
    v = 0.15 * base * base + 0.7 * v + 0.15 * e * e;
    const sd = Math.sqrt(v);
    e = sd * z() + (R() < 0.02 ? (R() < 0.5 ? -1 : 1) * 2.2 * sd : 0);
    n = 0.75 * n + e;
    closes.push(open * (1 + (shape(t + 1) + n) / 100));
  }
  const bars: Bar[] = [];
  let prev = open;
  for (let t = 0; t < BARS; t++) {
    const o = t === 0 ? open : prev * (1 + 0.01 * 0.012 * z());
    const c = closes[t];
    const wick = () => Math.abs(z()) * 0.035 / 100 * o + 0.004 / 100 * o;
    const h = Math.max(o, c) + wick(), l = Math.min(o, c) - wick();
    const ushape = 1 + 1.6 * Math.exp(-t / 6) + 0.9 * Math.exp(-(77 - t) / 5);
    const vol = Math.round(40000 * ushape * (1 + 30 * Math.abs(c / o - 1)) * u(0.75, 1.25));
    bars.push([r4(o), r4(h), r4(l), r4(c), vol]);
    prev = c;
  }
  const vwap = runningVwap(bars);
  const dHi = Math.max(...bars.map(b => b[1])), dLo = Math.min(...bars.map(b => b[2]));
  // Prior-day range: tie a level to the turning point on bounce days so the levels matter.
  let priorHigh = Math.max(priorClose, open) * (1 + u(0.3, 0.9) / 100);
  let priorLow = Math.min(priorClose, open) * (1 - u(0.3, 0.9) / 100);
  if (pattern === 'dip_and_turn' || pattern === 'v_reversal') {
    if (dir === 1) priorLow = dLo * (1 - u(0.0, 0.04) / 100); else priorHigh = dHi * (1 + u(0.0, 0.04) / 100);
  }
  if (pattern === 'fakeout_breakout') {
    const hi18 = Math.max(...bars.slice(0, 30).map(b => b[1])), lo18 = Math.min(...bars.slice(0, 30).map(b => b[2]));
    if (dir === 1) priorHigh = hi18 * (1 + u(0.0, 0.05) / 100); else priorLow = lo18 * (1 - u(0.0, 0.05) / 100);
  }
  priorHigh = Math.max(priorHigh, priorClose); priorLow = Math.min(priorLow, priorClose);
  const lastMap = bars[MAP_BARS - 1][3], step = roundStep(lastMap);
  const levels: KeyLevels = {
    vwap: r4(vwap[BARS - 1]), vwapAtMap: r4(vwap[MAP_BARS - 1]), priorHigh: r4(priorHigh), priorLow: r4(priorLow),
    dayOpen: r4(open), round: r4(Math.round(lastMap / step) * step),
  };
  return { seed, ticker: TICKER, pattern, dir, prior: { close: priorClose, high: r4(priorHigh), low: r4(priorLow) },
    gapPct: r4(gap), bars, vwap: vwap.map(r4), levels, best: bestTrade(bars) };
}

export function runningVwap(bars: Bar[]): number[] {
  let pv = 0, vv = 0; return bars.map(b => { pv += (b[1] + b[2] + b[3]) / 3 * b[4]; vv += b[4]; return pv / (vv || 1); });
}

/** Hindsight best single trade: enter at a turn's close, exit at any later close (or the 3:25 forced exit). */
export function bestTrade(bars: Bar[]): BestTrade | null {
  let best: BestTrade | null = null;
  for (const n of TURNS) {
    const i = n - 1, entry = bars[i][3];
    for (let j = i + 1; j <= FORCED_EXIT_BAR; j++) {
      const exit = j === FORCED_EXIT_BAR ? bars[j][0] : bars[j][3];
      const m = (exit / entry - 1) * 100;
      if (!best || Math.abs(m) > Math.abs(best.movePct)) best = { dir: m >= 0 ? 'long' : 'short', entryBar: i, exitBar: j, entry, exit, movePct: r4(m) };
    }
  }
  return best;
}

/** YYYY-MM-DD in America/New_York, so everyone shares one daily puzzle. */
export function dailySeed(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export function puzzleNumber(seed: string): number {
  const d = Date.UTC(+seed.slice(0, 4), +seed.slice(5, 7) - 1, +seed.slice(8, 10));
  const l = Date.UTC(+LAUNCH_DATE.slice(0, 4), +LAUNCH_DATE.slice(5, 7) - 1, +LAUNCH_DATE.slice(8, 10));
  return Math.round((d - l) / 864e5) + 1;
}
export function randomPracticeSeed(): string {
  const a = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = 'p-';
  const buf = new Uint32Array(6); crypto.getRandomValues(buf); for (const x of buf) s += a[x % a.length]; return s;
}
