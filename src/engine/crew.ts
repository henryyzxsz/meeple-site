import type { Info, Dir } from './replay';
export interface AgentDef { id: 'atlas' | 'echo' | 'shield' | 'nova'; name: string; role: string; color: string; style: string; weakness: string }
export const CREW: AgentDef[] = [
  { id: 'atlas', name: 'Atlas', role: 'Market Reader', color: '#22D3EE', style: 'Follows momentum: whatever the first 15 minutes did, Atlas expects more of it.', weakness: 'Gets fooled when an early move runs out of steam and reverses.' },
  { id: 'echo', name: 'Echo', role: 'News Analyst', color: '#7B5CFF', style: 'Reads the gap: a big open away from yesterday means news moved people overnight.', weakness: 'Overreacts to headlines that the market has already priced in.' },
  { id: 'shield', name: 'Shield', role: 'Risk Manager', color: '#FF6B5E', style: 'Skeptical by default: big gaps often partly fill, and weak evidence means flat.', weakness: 'Misses strong trend days by betting against them.' },
  { id: 'nova', name: 'Nova', role: 'Decider', color: '#FFC857', style: 'Counts the three votes and goes with the majority. A split means flat.', weakness: 'Only as good as the crew. If they are all wrong, so is Nova.' },
];
export interface Vote { agent: AgentDef['id']; vote: Dir; because: string }
const f = (x: number) => (x > 0 ? '+' : '') + x.toFixed(2) + '%';
/** Crew votes use ONLY `info`, which is built from bars before the decision time. */
export function crewVotes(i: Info): { votes: Vote[]; bot: Dir } {
  const m = i.move_since_open_pct, g = i.gap_pct;
  const atlas: Dir = m > 0.05 ? 'up' : m < -0.05 ? 'down' : 'flat';
  const echo: Dir = g > 0.2 ? 'up' : g < -0.2 ? 'down' : 'flat';
  const shield: Dir = Math.abs(g) > 0.5 ? (g > 0 ? 'down' : 'up') : 'flat';
  const c = { up: 0, down: 0, flat: 0 }; [atlas, echo, shield].forEach(v => c[v]++);
  const nova: Dir = c.up >= 2 ? 'up' : c.down >= 2 ? 'down' : 'flat';
  return { bot: nova, votes: [
    { agent: 'atlas', vote: atlas, because: `SPY moved ${f(m)} in the first 15 minutes. I follow momentum, so I read that as ${atlas === 'flat' ? 'no clear direction' : atlas} by the close.` },
    { agent: 'echo', vote: echo, because: `It opened ${f(g)} versus yesterday's close. ${echo === 'flat' ? "That's a small gap, so overnight news didn't move it much." : 'A gap that size usually means news moved people overnight, and I expect it to carry.'}` },
    { agent: 'shield', vote: shield, because: Math.abs(g) > 0.5 ? `A ${f(g)} gap is big. Big gaps often partly reverse, so I'm taking the other side.` : 'Nothing here is strong enough to lean on. When the evidence is weak, I vote flat.' },
    { agent: 'nova', vote: nova, because: `Votes: ${atlas}, ${echo}, ${shield}. ${nova === 'flat' ? "No majority, so the crew's call is flat." : `The majority says ${nova}, so that's the crew's call.`}` },
  ] };
}
