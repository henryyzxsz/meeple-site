// Templated debrief cards from the crew. No model calls: every line is built from the puzzle and your moves.
import type { Puzzle, PatternId } from '../puzzle/generate';
import { barTime, BARS } from '../puzzle/generate';
import type { Side, BoardMap } from './engine';
import { tradeR, openingRead } from './engine';
import type { Result } from './score';

export interface Card { who: 'Atlas' | 'Echo' | 'Shield' | 'Nova'; role: string; text: string }
const LESSON: Record<PatternId, string> = {
  gap_and_go: 'A gap that holds above the prior high early often keeps going. The lesson: when the first pullbacks stay shallow, the move has room.',
  gap_fill: 'This gap faded back toward the prior close. The lesson: a gap that cannot make new highs in the first hour often drifts back to fill.',
  dip_and_turn: 'An early dip found buyers near a key level and turned. The lesson: watch how price behaves at levels you mapped, not just the direction.',
  v_reversal: 'A steady slide reversed sharply and reclaimed most of it. The lesson: a stretched move away from VWAP can snap back fast.',
  trend_day: 'One direction all day, with small pullbacks. The lesson: on trend days, holding usually beats trading in and out.',
  choppy_range: 'Price chopped back and forth inside a range. The lesson: some days the best move is no move.',
  fakeout_breakout: 'The breakout past the range failed and reversed. The lesson: a break that cannot hold for a few bars is often a trap.',
  afternoon_fade: 'Strong morning, then a steady fade after lunch. The lesson: morning strength does not promise an afternoon follow-through.',
};
const pct = (x: number) => `${x >= 0 ? '+' : ''}${x.toFixed(2)}%`;
const readName = { up: 'an uptrend', down: 'a downtrend', range: 'a range' } as const;

export function crewCards(p: Puzzle, map: BoardMap, you: Side, res: Result): Card[] {
  const b = p.bars, open = b[0][0], close = b[BARS - 1][3], day = (close / open - 1) * 100;
  const above = p.vwap.filter((v, i) => b[i][3] >= v).length / BARS;
  const atlas: Card = { who: 'Atlas', role: 'price and momentum', text: `MEEP went ${pct(day)} from the open to the close. The opening 90 minutes looked like ${readName[openingRead(p)]}${map.read ? `, and you read ${readName[map.read]}` : ''}. ${LESSON[p.pattern]}` };
  const echo: Card = { who: 'Echo', role: 'context', text: `MEEP opened ${pct(p.gapPct)} from the prior close and spent ${Math.round(above * 100)}% of the day above VWAP (the day's average traded price). ${Math.abs(p.gapPct) > 0.5 ? 'A big gap sets the stage: the question is whether it holds or fills.' : 'With only a small gap, the prior day\'s high and low were the levels that mattered.'}${res.process.matched.length ? ` Your map caught ${res.process.matched.join(', ')}.` : ' None of your lines sat on a key level this time; try the prior high, prior low, the open or VWAP.'}` };
  const t = you.trade;
  const shield: Card = { who: 'Shield', role: 'risk', text: !t
    ? `You took no trade, so you risked nothing and scored 0R.${res.discipline ? ' On a choppy day, that is discipline.' : ''}`
    : `You chose a ${t.stopKind} stop and a ${t.targetKind} target. The trade ended ${t.reason === 'stop' ? 'at your stop' : t.reason === 'target' ? 'at your target' : t.reason === 'exit' ? 'when you exited' : 'at the 3:25 rule'} for ${tradeR(t).toFixed(1)}R. ${t.stopKind === 'tight' ? 'Tight stops get shaken out by normal wiggles more often.' : 'Your stop gave the trade room to breathe.'}` };
  const best = p.best;
  const nova: Card = { who: 'Nova', role: 'the decision', text: !best ? 'There was no clean move on this day.'
    : `In hindsight, the best single move was a ${best.dir} from ${barTime(best.entryBar + 1)} to ${barTime(best.exitBar)} ET (${pct(best.movePct)}). ${t ? (t.entryBar === best.entryBar + 1 && (t.dir === 1) === (best.dir === 'long') ? 'You found it.' : `You entered ${t.dir === 1 ? 'long' : 'short'} at ${barTime(t.entryBar)} ET.`) : 'You sat this one out.'} Hindsight is perfect; the goal is a good process, not this exact trade.` };
  return [Math.abs(p.gapPct) > 0.5 ? echo : atlas, shield, nova];
}

export function botNote(youR: number, botR: number | null): string {
  if (botR === null) return '';
  if (botR > youR + 0.05) return 'The bot weighted a turn after a strong early move, a test of a key level, and waiting until after 9:45 ET, and it cuts trades quickly. Terms are in the <a href="/how-to-play#glossary">glossary</a>.';
  if (youR > botR + 0.05) return 'You beat the bot. It only acts when its few rules line up, so it misses moves it was not built to see. It is an early beta.';
  return 'You and the bot ended level.';
}
