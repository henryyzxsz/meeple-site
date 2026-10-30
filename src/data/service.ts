import type { DataService, Session, SessionMeta, Ledger } from './types';
/** Bundled real sessions (public/sessions/*.json) plus the live paper ledger from /api/boardroom. */
export class BundledDataService implements DataService {
  private idx?: Promise<SessionMeta[]>;
  private cache = new Map<string, Promise<Session>>();
  constructor(private base = '/sessions/') {}
  listSessions() { return this.idx ??= fetch(this.base + 'index.json').then(r => r.json()).then(j => j.sessions as SessionMeta[]); }
  getSession(id: string) {
    if (!/^[A-Z]{2,5}-\d{4}-\d{2}-\d{2}$/.test(id)) return Promise.reject(new Error('bad session id'));
    let p = this.cache.get(id); if (!p) { p = fetch(this.base + id + '.json').then(r => { if (!r.ok) throw new Error('session ' + r.status); return r.json(); }); this.cache.set(id, p); } return p;
  }
  async getLedger(): Promise<Ledger> {
    const d = await fetch('/api/boardroom', { cache: 'no-store' }).then(r => r.json());
    return { record: d.record, equity_curve: d.equity_curve || [], notebook: d.notebook || [], paper: d.paper || null, generated_at: d.generated_at };
  }
}
export const data: DataService = new BundledDataService();
