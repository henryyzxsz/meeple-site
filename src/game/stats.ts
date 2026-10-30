// Local stats for the daily puzzle, kept only in this browser (versioned localStorage).
import type { Outcome } from './score';
export interface SavedGame { seed: string; num: number; r: number; botR: number | null; outcome: Outcome | null; share: string; state: unknown }
export interface Stats { v: 1; played: number; streak: number; best: number; lastDay: string | null; freezes: number; dist: { beat: number; tied: number; lost: number; nobot: number }; games: Record<string, SavedGame> }
const KEY = 'meeple.stats.v1';
const fresh = (): Stats => ({ v: 1, played: 0, streak: 0, best: 0, lastDay: null, freezes: 0, dist: { beat: 0, tied: 0, lost: 0, nobot: 0 }, games: {} });
export function loadStats(): Stats {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.v === 1) return { ...fresh(), ...s, dist: { ...fresh().dist, ...s.dist } }; } catch {}
  return fresh();
}
function save(s: Stats) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} }
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);

/** Records a finished daily puzzle. Returns the stats plus a friendly note about the streak. */
export function recordDaily(g: SavedGame): { stats: Stats; note: string } {
  const s = loadStats();
  if (s.games[g.seed]) return { stats: s, note: '' };
  let note = '';
  if (!s.lastDay) s.streak = 1;
  else {
    const gap = dayDiff(s.lastDay, g.seed);
    const missed = gap - 1;
    if (gap <= 0) { /* same or earlier day: no change */ }
    else if (missed === 0) s.streak += 1;
    else if (missed <= s.freezes) { s.freezes -= missed; s.streak += 1; note = `A streak freeze covered ${missed === 1 ? 'the day' : `${missed} days`} you missed.`; }
    else { note = s.streak > 1 ? 'New streak, same skills. Welcome back.' : ''; s.streak = 1; }
  }
  if (s.streak > 0 && s.streak % 7 === 0) { s.freezes = Math.min(2, s.freezes + 1); note = note || 'You earned a streak freeze. It covers one missed day.'; }
  s.best = Math.max(s.best, s.streak); s.played += 1; s.lastDay = g.seed;
  s.dist[g.outcome ?? 'nobot'] += 1; s.games[g.seed] = g;
  const keys = Object.keys(s.games).sort(); while (keys.length > 60) delete s.games[keys.shift()!];
  save(s); return { stats: s, note };
}
export const savedGame = (seed: string): SavedGame | null => loadStats().games[seed] || null;
