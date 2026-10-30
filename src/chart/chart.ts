import type { Puzzle, BestTrade } from '../puzzle/generate';
import { BARS, barTime } from '../puzzle/generate';

export interface Mark { who: 'you' | 'bot'; dir: 1 | -1; entryBar: number; entry: number; stop: number; target: number; exitBar?: number; exit?: number }
export interface ChartOpts {
  shown: number; animateFrom?: number; reduced?: boolean; fullSpan?: boolean;
  levels?: number[]; activeLevel?: number; marks?: Mark[]; ghost?: BestTrade | null;
}
export const W = 720, H = 400;
const PADL = 8, PADR = 58, TOP = 26, PRICE_H = 278, VOL_TOP = 318, VOL_H = 52;
const f2 = (x: number) => x.toFixed(2);

export interface Geom { lo: number; hi: number; span: number; step: number; x: (i: number) => number; y: (v: number) => number; price: (svgY: number) => number }
export function geom(p: Puzzle, o: ChartOpts): Geom {
  const shown = Math.max(1, Math.min(BARS, o.shown));
  let lo = Math.min(p.prior.low, p.prior.close), hi = Math.max(p.prior.high, p.prior.close);
  for (const b of p.bars.slice(0, shown)) { lo = Math.min(lo, b[2]); hi = Math.max(hi, b[1]); }
  for (const m of o.marks || []) { lo = Math.min(lo, m.stop, m.target); hi = Math.max(hi, m.stop, m.target); }
  const pad = (hi - lo) * 0.08 || hi * 0.002; lo -= pad; hi += pad;
  // x-domain: the revealed bars plus room for what comes next, so early charts aren't squashed.
  const span = o.fullSpan ? BARS : Math.min(BARS, Math.max(shown + 8, Math.ceil(shown * 1.4)));
  const step = (W - PADL - PADR) / span;
  return { lo, hi, span, step, x: i => PADL + i * step + step / 2, y: v => TOP + (hi - v) / (hi - lo) * PRICE_H, price: sy => hi - (sy - TOP) / PRICE_H * (hi - lo) };
}

/** Renders the puzzle as an SVG string. Only the first `shown` bars are drawn; hidden bars never affect the scale. */
export function renderChart(p: Puzzle, o: ChartOpts): string {
  const shown = Math.max(1, Math.min(BARS, o.shown)), g = geom(p, o), { x, y, step, span } = g;
  const bars = p.bars.slice(0, shown), bw = Math.max(2, step * 0.62);
  const vmax = Math.max(...bars.map(b => b[4])) || 1;
  const out: string[] = [];
  out.push(`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Imaginary MEEP chart, ${shown} of ${BARS} five-minute bars shown, last price ${f2(bars[shown - 1][3])}">`);
  out.push(`<defs><filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter><marker id="arr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#F6F1E7"/></marker></defs>`);
  for (let t = 0; t <= 5; t++) { const v = g.lo + (g.hi - g.lo) * t / 5, yy = y(v); out.push(`<line class="grid" x1="${PADL}" x2="${W - PADR}" y1="${f2(yy)}" y2="${f2(yy)}"/><text class="ax" x="${W - PADR + 6}" y="${f2(yy + 3)}">${f2(v)}</text>`); }
  const tstep = span > 48 ? 12 : 6;
  for (let i = 0; i < span; i += tstep) out.push(`<text class="ax" x="${f2(x(i))}" y="${H - 8}" text-anchor="middle">${barTime(i)}</text>`);
  const ref = (v: number, cls: string, label: string) => out.push(`<line class="ref ${cls}" x1="${PADL}" x2="${W - PADR}" y1="${f2(y(v))}" y2="${f2(y(v))}"/><text class="reflab ${cls}" x="${W - PADR - 4}" y="${f2(y(v) - 4)}" text-anchor="end">${label} ${f2(v)}</text>`);
  ref(p.prior.high, 'ph', 'Prior high'); ref(p.prior.low, 'pl', 'Prior low'); ref(p.prior.close, 'pc', 'Prior close');
  if (shown < span) out.push(`<rect class="future" x="${f2(PADL + shown * step)}" y="${TOP - 6}" width="${f2((span - shown) * step)}" height="${VOL_TOP + VOL_H - TOP + 6}"/><text class="futlab" x="${f2(PADL + shown * step + (span - shown) * step / 2)}" y="${TOP + PRICE_H / 2}" text-anchor="middle">hidden</text>`);
  const vw = p.vwap.slice(0, shown).map((v, i) => `${i ? 'L' : 'M'}${f2(x(i))} ${f2(y(v))}`).join('');
  out.push(`<path class="vwap" d="${vw}"/><text class="reflab vw" x="${f2(Math.min(x(shown - 1) + 6, W - PADR - 36))}" y="${f2(y(p.vwap[shown - 1]) - 6)}">VWAP</text>`);
  // ghost: the hindsight best trade
  if (o.ghost) { const gh = o.ghost; out.push(`<line class="ghost" x1="${f2(x(gh.entryBar))}" y1="${f2(y(gh.entry))}" x2="${f2(x(gh.exitBar))}" y2="${f2(y(gh.exit))}" marker-end="url(#arr)"/><text class="ghostlab" x="${f2(x(gh.entryBar))}" y="${f2(y(gh.entry) + (gh.dir === 'long' ? 14 : -8))}">best move in hindsight</text>`); }
  const from = o.animateFrom ?? shown;
  bars.forEach((b, i) => {
    const [op, h, l, c, v] = b, cls = c >= op ? 'up' : 'dn';
    const top = y(Math.max(op, c)), bh = Math.max(1, Math.abs(y(op) - y(c)));
    const anim = !o.reduced && i >= from ? ' data-new="1"' : '';
    out.push(`<g class="c ${cls}"${anim}${i === shown - 1 && !o.reduced && i >= from ? ' data-last="1"' : ''}><title>${barTime(i)} ET · O ${f2(op)} H ${f2(h)} L ${f2(l)} C ${f2(c)}</title>`
      + `<line x1="${f2(x(i))}" x2="${f2(x(i))}" y1="${f2(y(h))}" y2="${f2(y(l))}"/>`
      + `<rect x="${f2(x(i) - bw / 2)}" y="${f2(top)}" width="${f2(bw)}" height="${f2(bh)}" rx="1"/>`
      + `<rect class="vol" x="${f2(x(i) - bw / 2)}" y="${f2(VOL_TOP + VOL_H - v / vmax * VOL_H)}" width="${f2(bw)}" height="${f2(v / vmax * VOL_H)}"/></g>`);
  });
  // your mapped levels (draggable while mapping)
  (o.levels || []).forEach((v, i) => {
    const yy = f2(y(Math.min(g.hi, Math.max(g.lo, v))));
    out.push(`<g class="lvl${o.activeLevel === i ? ' on' : ''}" data-lvl="${i}"><line class="lvlhit" x1="${PADL}" x2="${W - PADR}" y1="${yy}" y2="${yy}"/><line class="lvlln" x1="${PADL}" x2="${W - PADR}" y1="${yy}" y2="${yy}"/><text class="lvllab" x="${PADL + 4}" y="${f2(+yy - 5)}">Your level ${i + 1} · ${f2(v)}</text></g>`);
  });
  for (const m of o.marks || []) {
    const end = m.exitBar ?? shown - 1, x0 = x(m.entryBar), x1 = x(Math.min(end, shown - 1));
    out.push(`<g class="mk ${m.who}"><line class="mstop" x1="${f2(x0)}" x2="${f2(Math.max(x1, x0 + 10))}" y1="${f2(y(m.stop))}" y2="${f2(y(m.stop))}"/><line class="mtgt" x1="${f2(x0)}" x2="${f2(Math.max(x1, x0 + 10))}" y1="${f2(y(m.target))}" y2="${f2(y(m.target))}"/>`
      + `<text class="mlab" x="${f2(x0 + 2)}" y="${f2(y(m.stop) + (m.dir === 1 ? 11 : -4))}">${m.who === 'you' ? 'your' : 'bot'} stop</text><text class="mlab" x="${f2(x0 + 2)}" y="${f2(y(m.target) + (m.dir === 1 ? -4 : 11))}">${m.who === 'you' ? 'your' : 'bot'} target</text>`
      + `<path class="mentry" d="M${f2(x0)} ${f2(y(m.entry) + (m.dir === 1 ? 9 : -9))}l-5 ${m.dir === 1 ? 7 : -7}h10z"/>`
      + (m.exitBar !== undefined && m.exit !== undefined && m.exitBar < shown ? `<rect class="mexit" x="${f2(x(m.exitBar) - 4)}" y="${f2(y(m.exit) - 4)}" width="8" height="8" transform="rotate(45 ${f2(x(m.exitBar))} ${f2(y(m.exit))})"/>` : '') + `</g>`);
  }
  const last = bars[shown - 1];
  out.push(`<line class="lastln" x1="${PADL}" x2="${W - PADR}" y1="${f2(y(last[3]))}" y2="${f2(y(last[3]))}"/><rect class="lastbox" x="${W - PADR + 1}" y="${f2(y(last[3]) - 9)}" width="${PADR - 2}" height="18" rx="4"/><text class="lasttx" x="${W - PADR + 6}" y="${f2(y(last[3]) + 4)}">${f2(last[3])}</text>`);
  out.push(`<text class="wm" x="${PADL + 4}" y="14">MEEP · Imaginary data. Not a real market.</text></svg>`);
  return out.join('');
}
