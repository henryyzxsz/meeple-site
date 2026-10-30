// Shared page chrome: logo, menu drawer (with Motion setting), required footer, visibility pausing.
import '../styles/base.css';
export const FOOTER = 'Educational purposes only. Not investment advice. Imaginary data and simulated trading.';
const LINKS: [string, string][] = [['/play', "Today's puzzle"], ['/play?mode=practice', 'Practice'], ['/how-to-play', 'How to play'], ['/about', 'What is Meeple?'], ['/disclosures', 'Disclosures']];
const MOTION_KEY = 'meeple.motion';
export type MotionPref = 'auto' | 'full' | 'reduced';
export function applyMotion(v: MotionPref) { const h = document.documentElement; if (v === 'auto') delete h.dataset.motion; else h.dataset.motion = v; }
export function reducedMotion(): boolean { const m = document.documentElement.dataset.motion; return m === 'reduced' || (m !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches); }
export const logoSvg = `<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="8" r="5" fill="#7B5CFF"/><path d="M6 28c0-7 4-12 10-12s10 5 10 12z" fill="#7B5CFF"/><circle cx="16" cy="8" r="2" fill="#22D3EE"/></svg>`;
export function mountShell(opts: { minimal?: boolean; play?: boolean } = {}) {
  let pref: MotionPref = 'auto'; try { pref = (localStorage.getItem(MOTION_KEY) as MotionPref) || 'auto'; } catch {}
  applyMotion(pref);
  const here = location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  const header = document.createElement('header'); header.className = 'top';
  header.innerHTML = `<a class="skip" href="#main">Skip to content</a><a class="logo" href="/">${logoSvg}<span>meeple</span></a><span style="display:flex;gap:10px;align-items:center">${opts.play ? '<a class="btn primary" href="/play" style="padding:9px 16px">Play</a>' : ''}<button class="iconbtn" id="menubtn" aria-label="Menu" aria-expanded="false" aria-controls="drawer">☰</button></span>`;
  const drawer = document.createElement('nav'); drawer.className = 'drawer'; drawer.id = 'drawer'; drawer.setAttribute('aria-label', 'Menu');
  drawer.innerHTML = `<div class="eyebrow" style="margin:4px 0 10px">MENU</div>` + LINKS.map(([h, t]) => `<a href="${h}"${h === here ? ' aria-current="page"' : ''}>${t}</a>`).join('') +
    `<a href="/lab" class="lablink">The Lab (older experiments)</a><fieldset><legend class="eyebrow">Motion</legend>${(['auto', 'full', 'reduced'] as MotionPref[]).map(v => `<label><input type="radio" name="motion" value="${v}" style="width:auto"${v === pref ? ' checked' : ''}> ${v === 'auto' ? 'Auto' : v === 'full' ? 'Full' : 'Reduced'}</label>`).join('')}</fieldset>`;
  const scrim = document.createElement('div'); scrim.className = 'scrim';
  const footer = document.createElement('footer'); footer.className = 'foot';
  footer.innerHTML = `<b>${FOOTER}</b><span><a href="/disclosures">Disclosures</a> · <a href="/about">About</a></span>`;
  document.body.prepend(header); if (!document.querySelector('footer.foot')) document.body.append(footer); document.body.append(scrim, drawer);
  const btn = header.querySelector<HTMLButtonElement>('#menubtn')!;
  const set = (open: boolean) => { drawer.classList.toggle('open', open); scrim.classList.toggle('open', open); btn.setAttribute('aria-expanded', String(open)); if (open) drawer.querySelector<HTMLElement>('a')?.focus(); else btn.focus(); };
  btn.onclick = () => set(!drawer.classList.contains('open')); scrim.onclick = () => set(false);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && drawer.classList.contains('open')) set(false); });
  drawer.querySelectorAll<HTMLInputElement>('input[name=motion]').forEach(r => r.onchange = () => { applyMotion(r.value as MotionPref); try { localStorage.setItem(MOTION_KEY, r.value); } catch {} });
  document.addEventListener('visibilitychange', () => document.documentElement.classList.toggle('bg', document.hidden));
  if (opts.minimal) header.classList.add('minimal');
}
/** Pause CSS animations inside elements while they are offscreen. */
export function pauseOffscreen(els: Iterable<Element>) {
  if (!('IntersectionObserver' in window)) return;
  const io = new IntersectionObserver(es => es.forEach(x => x.target.classList.toggle('off', !x.isIntersecting)));
  for (const el of els) io.observe(el);
}
export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
