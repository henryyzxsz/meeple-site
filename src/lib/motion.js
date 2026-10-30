// Shared motion helpers. Everything here stands down when a visitor asks for reduced motion.
export function motionReduced() { const m = document.documentElement.dataset.motion; return m === 'reduced' || (m !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches); }

const PRESSABLE = 'button,.btn,summary,.seg label,[role=button],.avatar';
const COLORS = ['#d5f984', '#f3b77c', '#b5a4e8', '#8dc7cb'];

/** Arcade pixels that pop out of whatever was pressed. */
export function burstAt(x, y) {
  if (motionReduced()) return;
  const box = document.createElement('div');
  box.className = 'burst'; box.setAttribute('aria-hidden', 'true'); box.style.left = x + 'px'; box.style.top = y + 'px';
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2, d = 24 + Math.random() * 20, p = document.createElement('i');
    p.style.setProperty('--dx', (Math.cos(a) * d).toFixed(1) + 'px'); p.style.setProperty('--dy', (Math.sin(a) * d).toFixed(1) + 'px');
    p.style.background = COLORS[i % COLORS.length];
    box.append(p);
  }
  document.body.append(box); setTimeout(() => box.remove(), 560);
}

/** A falling shower of pixels for the big moments. */
export function confetti() {
  if (motionReduced()) return;
  const box = document.createElement('div');
  box.className = 'confetti'; box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 46; i++) {
    const p = document.createElement('i');
    p.style.left = (Math.random() * 100).toFixed(1) + '%'; p.style.background = COLORS[i % COLORS.length];
    p.style.animationDelay = (Math.random() * 0.5).toFixed(2) + 's'; p.style.animationDuration = (1.3 + Math.random() * 0.9).toFixed(2) + 's';
    p.style.setProperty('--drift', (Math.random() * 120 - 60).toFixed(0) + 'px');
    box.append(p);
  }
  document.body.append(box); setTimeout(() => box.remove(), 3000);
}

/** Numbers tick up to their value. Mark them with data-count, and data-sign to keep the plus sign. */
export function countUps(root) {
  root.querySelectorAll('[data-count]').forEach(el => {
    const to = +el.dataset.count, sign = 'sign' in el.dataset;
    const show = v => { const n = Math.round(v); el.textContent = (n < 0 ? '−' : sign && n > 0 ? '+' : '') + Math.abs(n).toLocaleString('en-US'); };
    if (motionReduced() || !to) return show(to);
    const t0 = performance.now(), run = t => { const k = Math.min((t - t0) / 750, 1); show(to * (1 - (1 - k) ** 3)); if (k < 1) requestAnimationFrame(run); };
    requestAnimationFrame(run);
  });
}

let watcher;
/** Sections rise into place the first time they scroll into view. */
export function reveals(root) {
  const items = root.querySelectorAll('.reveal:not(.in)');
  if (!('IntersectionObserver' in window)) return items.forEach(el => el.classList.add('in'));
  watcher ||= new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) { x.target.classList.add('in'); watcher.unobserve(x.target); } }), { rootMargin: '0px 0px -5% 0px' });
  items.forEach(el => watcher.observe(el));
}

export function initMotion() {
  document.addEventListener('pointerdown', e => { const b = e.button === 0 && e.target.closest(PRESSABLE); if (b && !b.disabled) burstAt(e.clientX, e.clientY); });
  document.addEventListener('click', e => { if (e.detail) return; const b = e.target.closest(PRESSABLE); if (b) { const r = b.getBoundingClientRect(); burstAt(r.left + r.width / 2, r.top + r.height / 2); } });
  reveals(document);
}
