import type { Dir } from '../engine/replay';
import type { Conf } from '../engine/score';
/** Scene state machine. A scene can only be entered from its valid previous scene. */
export type Scene = 'lobby' | 'briefing' | 'call' | 'lockin' | 'deliberation' | 'timelapse' | 'result' | 'debrief' | 'next';
export const FLOW: Record<Scene, Scene[]> = {
  lobby: ['briefing'], briefing: ['call'], call: ['lockin'], lockin: ['deliberation'], deliberation: ['timelapse'],
  timelapse: ['result'], result: ['debrief'], debrief: ['next'], next: ['lobby'],
};
export interface RoundState { scene: Scene; sessionId: string | null; seed: string | null; call: Dir | null; conf: Conf | null; why: string | null; locked: boolean }
export type Action =
  | { type: 'START'; sessionId: string; seed: string } | { type: 'TO_CALL' }
  | { type: 'PICK'; call?: Dir; conf?: Conf; why?: string } | { type: 'REVIEW' } | { type: 'LOCK' }
  | { type: 'ADVANCE'; to: Scene } | { type: 'RESET' };
export const initial: RoundState = { scene: 'lobby', sessionId: null, seed: null, call: null, conf: null, why: null, locked: false };
const can = (from: Scene, to: Scene) => FLOW[from].includes(to);
export function reduce(s: RoundState, a: Action): RoundState {
  switch (a.type) {
    case 'START': return s.scene === 'lobby' ? { ...initial, scene: 'briefing', sessionId: a.sessionId, seed: a.seed } : s;
    case 'TO_CALL': return s.scene === 'briefing' ? { ...s, scene: 'call' } : s;
    case 'PICK': return s.scene === 'call' && !s.locked ? { ...s, call: a.call ?? s.call, conf: a.conf ?? s.conf, why: a.why ?? s.why } : s;
    case 'REVIEW': return s.scene === 'call' && s.call && s.conf && s.why ? { ...s, scene: 'lockin' } : s;
    case 'LOCK': return s.scene === 'lockin' && !s.locked ? { ...s, locked: true, scene: 'deliberation' } : s;
    case 'ADVANCE': return can(s.scene, a.to) && s.locked && ['timelapse', 'result', 'debrief', 'next', 'lobby'].includes(a.to) ? (a.to === 'lobby' ? initial : { ...s, scene: a.to }) : s;
    case 'RESET': return s.scene === 'next' || s.scene === 'lobby' ? initial : s;
  }
}
