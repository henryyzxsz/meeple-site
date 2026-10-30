// The Rulebook's teaching tools: an option payoff diagram and the arithmetic of a losing streak.
// Every number here is a generic example on a made-up $100 stock, never a trade idea.
export type Kind = 'call' | 'put';

/** Profit or loss per share at the deadline, after paying the premium. */
export const payoff = (kind: Kind, strike: number, premium: number, price: number) => (kind === 'call' ? Math.max(price - strike, 0) : Math.max(strike - price, 0)) - premium;
export const breakeven = (kind: Kind, strike: number, premium: number) => (kind === 'call' ? strike + premium : strike - premium);
export const maxGain = (kind: Kind, strike: number, premium: number) => (kind === 'call' ? Infinity : strike - premium);
/** What's left of a pile after n losses in a row, risking a fixed share of it each time. */
export const afterLosses = (risk: number, n = 5, pile = 100) => pile * (1 - risk / 100) ** n;

const PX = (p: number) => 44 + ((p - 80) / 40) * 500;
const PY = (v: number) => 14 + ((30 - v) / 40) * 190;
const usd = (v: number) => (v < 0 ? '−$' : '$') + Math.abs(v).toFixed(2);

export function payoffSvg(kind: Kind, strike: number, premium: number, price: number): string {
  const pts = [80, strike, 120].map(p => `${PX(p).toFixed(1)},${PY(payoff(kind, strike, premium, p)).toFixed(1)}`).join(' ');
  const pl = payoff(kind, strike, premium, price), be = breakeven(kind, strike, premium), c = pl >= 0 ? '#d5f984' : '#f3b77c';
  const tick = (v: number, t: string) => `<text x="36" y="${PY(v) + 3}" text-anchor="end" class="bc-name">${t}</text>`;
  const axis = (p: number) => `<text x="${PX(p)}" y="222" text-anchor="middle" class="bc-name">$${p}</text>`;
  return `<svg viewBox="0 0 560 230" role="img" aria-label="Profit or loss of this ticket at the deadline, for stock prices from $80 to $120.">
<rect x="44" y="${PY(30)}" width="500" height="${PY(0) - PY(30)}" fill="#d5f98410"/><rect x="44" y="${PY(0)}" width="500" height="${PY(-10) - PY(0)}" fill="#f3b77c12"/>
<path d="M44 ${PY(0)}H544" stroke="#6b7562"/>${tick(30, '+$30')}${tick(0, '$0')}${tick(-10, '−$10')}${axis(80)}${axis(90)}${axis(100)}${axis(110)}${axis(120)}
<path d="M${PX(strike)} ${PY(30)}V${PY(-10)}" stroke="#515e3c" stroke-dasharray="3 4"/><text x="${PX(strike)}" y="10" text-anchor="middle" class="bc-name">STRIKE</text>
<path d="M${PX(be)} ${PY(0) - 5}V${PY(0) + 5}" stroke="#e7ebde" stroke-width="2"/>
<polyline points="${pts}" fill="none" stroke="#d5f984" stroke-width="3" stroke-linejoin="miter"/>
<path d="M${PX(price)} ${PY(30)}V${PY(-10)}" stroke="${c}" stroke-opacity=".55"/><rect class="pf-dot" x="${PX(price) - 5}" y="${PY(pl) - 5}" width="10" height="10" fill="${c}"/>
</svg>`;
}

export function mountPayoff(el: HTMLElement) {
  const S = { kind: 'call' as Kind, strike: 100, premium: 3, price: 106 };
  const slider = (id: string, label: string, min: number, max: number, step: number, v: number) => `<label class="slider"><span>${label} <b id="${id}v"></b></span><input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${v}"></label>`;
  el.innerHTML = `<div class="payoff"><div><fieldset class="seg"><legend>THE TICKET</legend><label><input type="radio" name="pfkind" value="call" checked><span>Call</span></label><label><input type="radio" name="pfkind" value="put"><span>Put</span></label></fieldset>
${slider('pfstrike', 'Strike', 90, 110, 1, S.strike)}${slider('pfpremium', 'Premium paid', 1, 8, 0.5, S.premium)}${slider('pfprice', 'Stock price at the deadline', 80, 120, 1, S.price)}</div>
<div><div id="pfchart" class="pfchart"></div><p class="pfsay" id="pfsay" role="status"></p><div class="pffacts"><div><span class="eyebrow muted">BREAKEVEN</span><b id="pfbe"></b></div><div><span class="eyebrow muted">MOST YOU CAN LOSE</span><b id="pfloss"></b></div><div><span class="eyebrow muted">MOST YOU CAN MAKE</span><b id="pfgain"></b></div></div></div></div>`;
  const q = <T extends HTMLElement>(id: string) => el.querySelector<T>('#' + id)!;
  const draw = () => {
    const { kind, strike, premium, price } = S, pl = payoff(kind, strike, premium, price), mg = maxGain(kind, strike, premium);
    q('pfchart').innerHTML = payoffSvg(kind, strike, premium, price);
    q('pfstrikev').textContent = '$' + strike; q('pfpremiumv').textContent = usd(premium); q('pfpricev').textContent = '$' + price;
    q('pfbe').textContent = usd(breakeven(kind, strike, premium)); q('pfloss').textContent = usd(premium); q('pfgain').textContent = mg === Infinity ? 'No limit' : usd(mg);
    q('pfsay').innerHTML = `At <b>$${price}</b> this ${kind} ${pl > 0 ? 'makes' : pl < 0 ? 'loses' : 'breaks even, making'} <b class="${pl < 0 ? 'loss' : pl > 0 ? 'win' : ''}">${usd(Math.abs(pl))}</b> per share.`;
  };
  el.querySelectorAll<HTMLInputElement>('input[name=pfkind]').forEach(r => r.onchange = () => { S.kind = r.value as Kind; draw(); });
  ([['pfstrike', 'strike'], ['pfpremium', 'premium'], ['pfprice', 'price']] as const).forEach(([id, key]) => q<HTMLInputElement>(id).oninput = e => { S[key] = +(e.target as HTMLInputElement).value; draw(); });
  draw();
}

export const ruinBars = () => [1, 5, 20, 50].map((r, i) => {
  const left = afterLosses(r);
  return `<div class="barrow" style="--i:${i}"><span>Risk ${r}% a turn</span><div class="bar"><i style="--w:${left.toFixed(1)}%;--c:${left < 50 ? 'var(--orange)' : 'var(--lime)'}"></i></div><b class="mono">${left.toFixed(1)} left</b></div>`;
}).join('');
