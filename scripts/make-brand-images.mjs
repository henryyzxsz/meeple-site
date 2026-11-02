// Draws the favicon set and the social preview image into dist/. Run it again if the logo or hero art changes.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const dist = new URL('../dist/', import.meta.url);
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage();

const logo = fs.readFileSync(new URL('favicon.svg', dist), 'utf8');
for (const [name, size] of [['favicon-32.png', 32], ['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
  await page.setViewportSize({ width: size, height: size });
  // The rounded corners come off for the larger icons, because phones add their own.
  const art = name === 'favicon-32.png' ? logo : logo.replace('rx="6"', 'rx="0"');
  await page.setContent(`<!doctype html><style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${art}`);
  await page.screenshot({ path: fileURLToPath(new URL(name, dist)), omitBackground: true });
}

// A .ico file can simply wrap one PNG.
const png = fs.readFileSync(new URL('favicon-32.png', dist)), head = Buffer.alloc(22);
head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4); head[6] = 32; head[7] = 32; head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12);
head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
fs.writeFileSync(new URL('favicon.ico', dist), Buffer.concat([head, png]));
fs.rmSync(new URL('favicon-32.png', dist));

const home = fs.readFileSync(new URL('index.html', dist), 'utf8');
const sprite = home.match(/<svg class="sprite"[\s\S]*?<\/svg>/)[0], scene = home.match(/<div class="heroart"[^>]*>(<svg[\s\S]*?<\/svg>)/)[1];
await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(`<!doctype html><link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=IBM+Plex+Mono:wght@500&display=swap" rel="stylesheet">
<style>*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;display:grid;grid-template-columns:510px 1fr;align-items:center;gap:30px;padding:0 56px;background:#101114;color:#e8eaef;font-family:"Space Grotesk",sans-serif}
.sprite{position:absolute;width:0;height:0}.brand{font-size:30px;font-weight:700}.brand i{color:#79a8ff;font-style:normal}h1{margin:44px 0 22px;font-size:82px;line-height:1;letter-spacing:-.03em}h1 span{display:block;color:#79a8ff}p{color:#c9ccd4;font-size:27px;line-height:1.35}small{display:block;margin-top:26px;color:#a1a6b1;font:500 17px "IBM Plex Mono",monospace;letter-spacing:.06em}.art{overflow:hidden;border:2px solid #30343d;border-radius:18px}.art svg{display:block;width:100%}</style>
${sprite}<div><div class="brand"><i>▥</i> meeple</div><h1>Can you beat <span>Meeple?</span></h1><p>Trade a real market hour with practice money.</p><small>EDUCATIONAL SIMULATION</small></div><div class="art">${scene}</div>`, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: fileURLToPath(new URL('og-image.jpg', dist)), type: 'jpeg', quality: 84 });
await browser.close();
