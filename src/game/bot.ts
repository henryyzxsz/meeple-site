// The bot opponent's hook. The bot's logic runs only on the server (POST /api/bot-move); nothing about it ships to the browser.
// Contract: request { seed, turn, botState } -> response { move: { action, stop?, target? }, botState }.
// The server rebuilds the puzzle from the seed and only looks at bars revealed by that turn.
// Until that route exists, every call returns null and the game shows the bot as not playing yet.
import type { Move } from './engine';
export interface BotReply { move: Move; botState: unknown }
let unavailable = false;
export async function botMove(seed: string, turn: number, botState: unknown): Promise<BotReply | null> {
  if (unavailable) return null;
  try {
    const r = await fetch('/api/bot-move', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seed, turn, botState }) });
    if (!r.ok) { unavailable = true; return null; }
    const j = await r.json();
    if (!j || !j.move || typeof j.move.action !== 'string') { unavailable = true; return null; }
    return j as BotReply;
  } catch { unavailable = true; return null; }
}
