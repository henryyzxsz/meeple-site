// A player's progress: rounds, streaks, levels and the numbers behind the scoreboard.
import { dayKey, type Conf, type Dir } from './rounds';

export type Who = 'atlas' | 'echo' | 'shield' | 'nova';
export interface PlayedRound { id: string; day: string; real: boolean; practice?: boolean; call: Dir; conf: Conf; reason: string; outcome: Dir; correct: boolean; botCorrect: boolean; points: number; at: string; pct?: number; votes?: Record<Who, Dir> }
export interface Player { version: number; points: number; rounds: PlayedRound[]; unlockAll?: boolean }

/** Rulebook levels open as distinct rounds are played. */
export const LEVELS = [
  { n: 1, need: 0, title: 'The board', rank: 'New player' },
  { n: 2, need: 1, title: 'Reading the board', rank: 'Table regular' },
  { n: 3, need: 3, title: 'Option tickets', rank: 'Ticket reader' },
  { n: 4, need: 5, title: 'Staying in the game', rank: 'House rules pro' },
];

export const newPlayer = (): Player => ({ version: 1, points: 0, rounds: [] });

/** A replay of a round you've already played never scores. */
export function addRound(o: Player, r: PlayedRound): Player {
  const round = o.rounds.some(x => x.id === r.id) ? { ...r, points: 0 } : r;
  return { ...o, rounds: [...o.rounds, round], points: o.points + round.points };
}

/** Each round once, as first played. A replay already knows the answer, so it never counts toward a record. */
export function firstPlays(rounds: PlayedRound[]): PlayedRound[] {
  const seen = new Set<string>();
  return rounds.filter(r => { const fresh = !seen.has(r.id); seen.add(r.id); return fresh; });
}

export const levelFor = (played: number) => LEVELS[LEVELS.filter(l => played >= l.need).length - 1];

const dayNum = (k: string) => { const [y, m, d] = k.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };

/** Days in a row with a daily round. Today's streak stays alive until today ends. */
export function streaks(rounds: PlayedRound[], now: Date): { current: number; best: number } {
  const days = [...new Set(rounds.filter(r => !r.practice).map(r => dayNum(dayKey(new Date(r.at)))))].sort((a, b) => a - b);
  let best = 0, run = 0;
  days.forEach((d, i) => { run = i && d === days[i - 1] + 1 ? run + 1 : 1; best = Math.max(best, run); });
  const today = dayNum(dayKey(now)), last = days[days.length - 1];
  return { current: last === today || last === today - 1 ? run : 0, best };
}

export function stats(rounds: PlayedRound[]) {
  const F = firstPlays(rounds), voted = F.filter(r => r.votes);
  const tally = (list: PlayedRound[]) => ({ n: list.length, right: list.filter(r => r.correct).length });
  const agent = (w: Who) => ({ n: voted.length, right: voted.filter(r => r.votes![w] === r.outcome).length });
  return {
    played: F.length, right: tally(F).right, botRight: F.filter(r => r.botCorrect).length,
    byConf: { low: tally(F.filter(r => r.conf === 'low')), med: tally(F.filter(r => r.conf === 'med')), high: tally(F.filter(r => r.conf === 'high')) },
    byCrew: { atlas: agent('atlas'), echo: agent('echo'), shield: agent('shield'), nova: agent('nova') },
  };
}
