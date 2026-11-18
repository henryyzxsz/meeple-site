// How a light-theme color becomes its dark-theme partner. One function, used for every color on the site,
// so a background and the text, border or chart line that sits on it always move together.
// The hue is kept. Only lightness is remapped (in OKLab, which matches how light a color looks), with a small chroma adjustment.
"use strict";

const toLinear = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

function rgbToOklch([r, g, b]) {
  const R = toLinear(r / 255), G = toLinear(g / 255), B = toLinear(b / 255);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(a, bb), Math.atan2(bb, a)];
}
function oklchToLinear([L, C, h]) {
  const a = C * Math.cos(h), b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
// Back to sRGB, lowering the chroma until the color exists on a screen.
function oklchToRgb([L, C, h]) {
  for (let c = C; ; c *= 0.94) {
    const lin = oklchToLinear([L, c, h]);
    if (c < 0.002 || lin.every(v => v >= -0.0005 && v <= 1.0005)) return lin.map(v => Math.round(Math.min(1, Math.max(0, toGamma(Math.min(1, Math.max(0, v))))) * 255));
  }
}

// Lightness in the light theme -> lightness in the dark theme.
// Dark text becomes light text. Light surfaces become dark ones, and the order among surfaces is kept:
// the page stays a little darker than the cards on it, and tinted panels stay a little lighter than cards.
const CURVE = [[0, 0.975], [0.2, 0.95], [0.3, 0.92], [0.45, 0.8], [0.55, 0.76], [0.65, 0.7], [0.75, 0.6], [0.85, 0.46], [0.9, 0.385], [0.93, 0.335], [0.955, 0.29], [0.97, 0.24], [0.978, 0.192], [0.985, 0.188], [0.992, 0.222], [1, 0.23]];
function lightness(L) {
  for (let i = 1; i < CURVE.length; i++) if (L <= CURVE[i][0]) { const [x0, y0] = CURVE[i - 1], [x1, y1] = CURVE[i]; return y0 + (y1 - y0) * (L - x0) / (x1 - x0); }
  return CURVE[CURVE.length - 1][1];
}

/** [r, g, b] in the light theme -> [r, g, b] in the dark theme. */
function darkRgb(rgb) {
  let [L, C, h] = rgbToOklch(rgb);
  const out = lightness(Math.min(1, Math.max(0, L)));
  if (out < 0.48) {
    // Dark surfaces: pale tints get a little more color so a green or amber panel still reads as green or amber,
    // and plain greys lean slightly toward navy so every surface belongs to the same family.
    if (C < 0.006) { C = 0.018; h = 4.62; } else C = Math.min(C * 2, 0.075);
  } else if (C > 0.02) {
    // Light text and lines: keep the color, eased back a touch so it doesn't glow against a dark background.
    C = Math.min(C * 0.92, 0.17);
  }
  return oklchToRgb([out, C, h]);
}

const hex2 = n => n.toString(16).padStart(2, "0");
/** "#rgb", "#rgba", "#rrggbb" or "#rrggbbaa" -> the dark-theme hex, with any transparency unchanged. */
function darkHex(hex) {
  let h = hex.slice(1).toLowerCase();
  if (h.length === 3 || h.length === 4) h = [...h].map(c => c + c).join("");
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/.test(h)) return hex;
  const rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  return "#" + darkRgb(rgb).map(hex2).join("") + h.slice(6);
}
// How readable one color is on another (WCAG contrast ratio), for tests.
function contrast(a, b) {
  const lum = hex => { const h = hex.slice(1), [r, g, bl] = [0, 2, 4].map(i => toLinear(parseInt(h.slice(i, i + 2), 16) / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05);
}
module.exports = { darkHex, darkRgb, contrast, lightness, rgbToOklch };
