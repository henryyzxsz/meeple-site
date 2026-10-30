import { FLAT_BAND, outcome, type Round } from './rounds';

const money = (v: number) => '$' + v.toFixed(2);

/** A small sketch of the round: yesterday's close, the open, the first 15 minutes and, once revealed, the close. */
export function briefChart(R: Round, reveal = false): string {
  const open = R.prev * (1 + R.gap / 100), after = open * (1 + R.first15 / 100);
  const top = R.prev * (1 + FLAT_BAND / 100), bottom = R.prev * (1 - FLAT_BAND / 100);
  const vals = [R.prev, open, after, top, bottom, ...(reveal ? [R.close] : [])];
  const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.16;
  const y = (v: number) => +(112 - ((v - lo + pad) / (hi - lo + 2 * pad)) * 96).toFixed(1);
  const X = [36, 112, 190, 290], hue = (up: boolean) => (up ? '#d5f984' : '#f3b77c');
  const dot = (x: number, v: number, c: string) => `<rect x="${x - 3}" y="${y(v) - 3}" width="6" height="6" fill="${c}"/>`;
  const label = (x: number, name: string, v: string) => `<text x="${x}" y="130" text-anchor="middle" class="bc-name">${name}</text><text x="${x}" y="142" text-anchor="middle" class="bc-val">${v}</text>`;
  const morning = hue(after >= open), day = outcome(R).dir === 'down' ? '#f3b77c' : '#d5f984';
  const rest = reveal
    ? `<path class="drawline late" pathLength="1" d="M${X[2]} ${y(after)}L${X[3]} ${y(R.close)}" stroke="${day}" stroke-width="2.5" fill="none"/>${dot(X[3], R.close, day)}`
    : `<path d="M${X[2]} ${y(after)}L${X[3]} ${y(R.prev)}" stroke="#6b7562" stroke-width="2" stroke-dasharray="2 5" fill="none"/><g class="bc-q"><rect x="${X[3] - 9}" y="${y(R.prev) - 9}" width="18" height="18" fill="#20251e" stroke="#6b7562"/><text x="${X[3]}" y="${y(R.prev) + 4}" text-anchor="middle">?</text></g>`;
  return `<svg viewBox="0 0 320 148" role="img" aria-label="Price sketch: ${money(R.prev)} at yesterday's close, ${money(open)} at the open, ${money(after)} after 15 minutes${reveal ? `, ${money(R.close)} at the close` : ''}." shape-rendering="geometricPrecision">
<rect x="0" y="${y(top)}" width="320" height="${(y(bottom) - y(top)).toFixed(1)}" fill="#d5f98414"/><path d="M0 ${y(R.prev)}H320" stroke="#515e3c" stroke-dasharray="4 4"/><text x="316" y="${y(top) + 9}" text-anchor="end" class="bc-zone">FLAT ZONE</text>
<path d="M${X[0]} ${y(R.prev)}L${X[1]} ${y(open)}" stroke="#7d8875" stroke-width="2" stroke-dasharray="5 4" fill="none"/>
<path class="drawline" pathLength="1" d="M${X[1]} ${y(open)}L${X[2]} ${y(after)}" stroke="${morning}" stroke-width="2.5" fill="none"/>${rest}
${dot(X[0], R.prev, '#7d8875')}${dot(X[1], open, morning)}${dot(X[2], after, morning)}
${label(X[0], 'YESTERDAY', money(R.prev))}${label(X[1], 'OPEN', money(open))}${label(X[2], '+15 MIN', money(after))}${label(X[3], 'CLOSE', reveal ? money(R.close) : '?')}
</svg>`;
}
