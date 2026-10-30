// The rules of one Meeple round: the numbers, the crew's votes, the result and the score.
// Simulated rounds use made-up numbers and are always labeled as simulated on screen.
export type Dir = 'up' | 'down' | 'flat';
export type Conf = 'low' | 'med' | 'high';
export interface Round { id: string; real: boolean; practice?: boolean; day: string; prev: number; gap: number; first15: number; close: number }
export interface CrewRead { a: number; vote: Dir; t: string }

/** A close within this % of yesterday's close counts as flat. */
export const FLAT_BAND = 0.2;
export const pctText = (x: number) => (x > 0 ? '+' : '') + x.toFixed(2) + '%';
export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function outcome(R: Round): { pct: number; dir: Dir } {
  const pct = (R.close / R.prev - 1) * 100;
  return { pct, dir: Math.abs(pct) < FLAT_BAND ? 'flat' : pct > 0 ? 'up' : 'down' };
}

/** Each agent's simple, visible rule, plus Nova counting the votes. */
export function crew(R: Round): CrewRead[] {
  const s = (x: number): Dir => (x > 0.05 ? 'up' : x < -0.05 ? 'down' : 'flat');
  const g: Dir = R.gap > 0.2 ? 'up' : R.gap < -0.2 ? 'down' : 'flat';
  const big = Math.abs(R.gap) > 0.5, sh: Dir = big ? (R.gap > 0 ? 'down' : 'up') : 'flat';
  const v: Dir[] = [s(R.first15), g, sh], c = { up: 0, down: 0, flat: 0 };
  v.forEach(x => c[x]++);
  const nova: Dir = c.up >= 2 ? 'up' : c.down >= 2 ? 'down' : 'flat';
  return [
    { a: 0, vote: v[0], t: `SPY moved ${pctText(R.first15)} in the first 15 minutes. I follow momentum, so I'm reading that as ${v[0] === 'flat' ? 'no clear direction' : v[0]} by the close.` },
    { a: 1, vote: v[1], t: `It opened ${pctText(R.gap)} versus yesterday. ${g === 'flat' ? "That's a small gap, so the morning news didn't move it much." : 'A gap like that usually means news moved buyers or sellers overnight, and I expect it to carry.'}` },
    { a: 2, vote: sh, t: big ? `A ${pctText(R.gap)} gap is big. Big gaps often partly reverse during the day, so I'm taking the other side.` : 'Nothing here is strong enough to bet on. When the evidence is weak, I vote flat.' },
    { a: 3, vote: nova, t: `I count the votes: ${v.join(', ')}. ${nova === 'flat' ? "No majority, so the crew's call is flat." : `The majority says ${nova}, so that's the crew's call.`}` },
  ];
}

/** Right calls earn more when you were more sure, and wrong ones cost more. */
export const scoreCall = (right: boolean, conf: Conf) => (right ? { low: 50, med: 100, high: 150 } : { low: 0, med: -25, high: -75 })[conf];

interface Scenario { id: string; prev: number; gap: number; first15: number; close: number }
const sim = (id: string, prev: number, gap: number, first15: number, closePct: number): Scenario => ({ id: 'sim-' + id, prev, gap, first15, close: +(prev * (1 + closePct / 100)).toFixed(2) });

/** Made-up market days. They teach the patterns the crew argues about, and the days the crew gets wrong. */
export const DECK: Scenario[] = [
  sim('01', 500.0, 0.42, -0.18, 0.11),
  sim('02', 512.3, 0.15, 0.31, 0.74),
  sim('03', 498.75, -0.62, -0.2, -1.05),
  sim('04', 521.1, 0.85, -0.25, -0.35),
  sim('05', 505.4, 0.05, 0.02, -0.08),
  sim('06', 489.9, -0.12, 0.28, 0.66),
  sim('07', 533.6, 0.3, 0.16, -0.72),
  sim('08', 476.25, -0.95, 0.35, 0.24),
  sim('09', 508.8, -0.33, -0.09, 0.12),
  sim('10', 515.2, 0.58, 0.12, 1.02),
  sim('11', 494.35, -0.24, -0.14, -0.63),
  sim('12', 527.45, 0.22, -0.3, 0.38),
  sim('13', 501.7, -0.71, -0.06, -0.15),
  sim('14', 518.05, 0.08, -0.34, -0.88),
  sim('15', 483.6, 0.47, 0.21, 0.29),
  sim('16', 540.15, -0.18, 0.07, -0.05),
];

const dayNumber = (d: Date) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);

/** The same round for every visitor on a given day. Stepping by 5 walks the whole deck before it repeats. */
export function dailyRound(d: Date): Round {
  const s = DECK[(dayNumber(d) * 5) % DECK.length];
  return { ...s, id: 'daily-' + dayKey(d), real: false, day: 'Simulated example' };
}

export function practiceRound(played: Set<string>, rnd = Math.random): Round {
  const fresh = DECK.filter(s => !played.has('practice-' + s.id)), pool = fresh.length ? fresh : DECK;
  const s = pool[Math.floor(rnd() * pool.length)];
  return { ...s, id: 'practice-' + s.id, real: false, practice: true, day: 'Practice' };
}
