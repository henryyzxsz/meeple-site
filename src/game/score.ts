// Scoring and tile quality. Results are in R (multiples of the risk you chose). No dollars anywhere.
import type { Puzzle } from '../puzzle/generate';
import { TURNS, BARS, PATTERNS } from '../puzzle/generate';
import type { Side, BoardMap, Trade, Action } from './engine';
import { applyMove, simulate, tradeR, openingRead, newSide, round1, chunkEnd } from './engine';

export interface Tile { action: Action; well: boolean | null }   // null = passed or nothing to decide
export interface Process { levels: number; read: boolean; pattern: boolean; stop: boolean; points: number; max: number; matched: string[] }
export interface Result { r: number; tiles: Tile[]; process: Process; discipline: boolean }

const KEY_NAMES: Record<string, string> = { vwapAtMap: 'VWAP', priorHigh: 'prior high', priorLow: 'prior low', dayOpen: 'the open', round: 'a round number' };

export function processScore(p: Puzzle, map: BoardMap, side: Side): Process {
  const keys = Object.entries(p.levels).filter(([k]) => k in KEY_NAMES) as [string, number][];
  const used = new Set<string>();
  for (const lv of map.levels) {
    const hit = keys.find(([k, v]) => !used.has(k) && Math.abs(lv / v - 1) <= 0.001);
    if (hit) used.add(hit[0]);
  }
  const levels = Math.min(3, used.size), read = map.read === openingRead(p), pattern = map.pattern === p.pattern;
  const stop = !side.trade || side.trade.stopKind !== 'tight';   // no trade means no risk taken
  return { levels, read, pattern, stop, points: levels + (read ? 1 : 0) + (pattern ? 2 : 0) + (stop ? 1 : 0), max: 7, matched: [...used].map(k => KEY_NAMES[k]) };
}

/** Would a plain normal-stop, medium-target trade from this turn have worked (>= +1R) in either direction? */
export function missedMove(p: Puzzle, k: number): boolean {
  for (const a of ['L', 'S'] as const) {
    let s = applyMove(p, newSide(), k, { action: a });
    s = simulate(p, s, TURNS[k], BARS);
    if (tradeR(s.trade) >= 1) return true;
  }
  return false;
}
const closeAt = (p: Puzzle, n: number) => p.bars[Math.min(BARS, n) - 1][3];

export function tiles(p: Puzzle, side: Side): Tile[] {
  const t = side.trade as Trade | null;
  return side.turns.map(rec => {
    const k = rec.turn;
    switch (rec.action) {
      case 'L': case 'S': return { action: rec.action, well: tradeR(t) > 0 };
      case 'H': {
        const end = t && t.exitBar !== undefined && t.exitBar < chunkEnd(k) ? t.exit! : closeAt(p, chunkEnd(k));
        return { action: 'H', well: !!t && t.dir * (end - closeAt(p, TURNS[k])) >= 0 };
      }
      case 'X': {
        if (!t) return { action: 'X', well: null };
        const held = simulate(p, { trade: { ...t, exitBar: undefined, exit: undefined, reason: undefined }, turns: [] }, TURNS[k], BARS);
        return { action: 'X', well: tradeR(t) >= tradeR(held.trade) - 0.05 };
      }
      case 'P': return { action: 'P', well: null };
      default: return { action: '.', well: null };
    }
  });
}

export function score(p: Puzzle, map: BoardMap, side: Side): Result {
  return { r: round1(tradeR(side.trade)), tiles: tiles(p, side), process: processScore(p, map, side), discipline: !side.trade && p.pattern === 'choppy_range' };
}

export type Outcome = 'beat' | 'tied' | 'lost';
export const outcome = (you: number, bot: number): Outcome => Math.abs(you - bot) < 0.05 ? 'tied' : you > bot ? 'beat' : 'lost';
export const patternName = (id: string) => PATTERNS.find(x => x.id === id)?.name ?? id;

/** Spoiler-free share text: actions and shapes only, never prices or the chart. */
export function shareText(num: number | null, you: Result, bot: Result | null, url: string): string {
  const g = (ts: Tile[]) => ts.map(t => t.action === '.' ? '·' : t.action + (t.action === 'P' || t.well === null ? '–' : t.well ? '■' : '□')).join(' ');
  const r = (x: number) => `${x > 0 ? '+' : ''}${x.toFixed(1)}R`;
  const lines = [num ? `Meeple #${num} · MEEP` : 'Meeple practice · MEEP', `Me  ${g(you.tiles)}  ${r(you.r)}`];
  if (bot) lines.push(`Bot ${g(bot.tiles)}  ${r(bot.r)}`);
  lines.push(`Process ${you.process.points}/${you.process.max}`, url);
  return lines.join('\n');
}
