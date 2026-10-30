import type { Dir } from './replay';
export type Conf = 'low' | 'med' | 'high';
const P: Record<Conf, number> = { low: 0.4, med: 0.6, high: 0.8 };
/** Calibration (Brier-style): rewards matching confidence to how often you are right. 0..100, higher is better. */
export function calibration(history: { conf: Conf; correct: boolean }[]): number | null {
  if (!history.length) return null;
  const b = history.reduce((s, h) => s + (P[h.conf] - (h.correct ? 1 : 0)) ** 2, 0) / history.length;
  return Math.round((1 - b) * 100);
}
/** XP comes from learning actions, not from being right. */
export const XP = { finishRound: 20, completeDebrief: 30, collectInsight: 15, finishLesson: 40, wellCalibrated: 25 } as const;
export const levelFor = (xp: number) => { let lvl = 1, need = 100, left = xp; while (left >= need) { left -= need; lvl++; need = Math.round(need * 1.35); } return { level: lvl, into: left, need }; };
export const isCorrect = (call: Dir, actual: Dir) => call === actual;
