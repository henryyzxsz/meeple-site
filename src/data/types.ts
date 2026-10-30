/** One 1-minute bar: [minute since 9:30 ET open, open, high, low, close, volume]. */
export type Bar = [number, number, number, number, number, number];
export type SessionTag = 'gap up' | 'gap down' | 'trend day' | 'chop' | 'reversal';
export interface Session { sym: string; date: string; prev_close: number; source: string; simulated: boolean; tag: SessionTag; bars: Bar[] }
export interface SessionMeta { id: string; sym: string; date: string; tag: SessionTag; bars: number }
export interface LedgerTrade { [k: string]: unknown }
export interface Ledger { record: { closed: number; wins: number; losses: number; win_rate: number | null; realized: number; avg_win: number | null; avg_loss: number | null; best: number | null; worst: number | null }; equity_curve: { d: string; eq: number }[]; notebook: LedgerTrade[]; paper: { equity: number; positions: unknown[] } | null; generated_at?: string }
/** The single data-service interface. Swap the implementation to move from bundled sessions to live Alpaca paper data. */
export interface DataService {
  listSessions(): Promise<SessionMeta[]>;
  getSession(id: string): Promise<Session>;
  getLedger(): Promise<Ledger>;
}
