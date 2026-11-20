const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { darkHex, contrast } = require('../scripts/dark-colors.cjs');
const dark = require('../scripts/make-dark.cjs');
const dist = path.join(__dirname, '..', 'dist');
const lightness = hex => { const h = hex.slice(1), [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

test('dark colors keep text readable on the surface it sits on', () => {
  // [text, background] pairs the light site uses. Each must stay at 4.5:1 or better once both are converted.
  const pairs = [['#1b2030', '#ffffff'], ['#1b2030', '#f7f8fc'], ['#535b6c', '#ffffff'], ['#535b6c', '#f7f8fc'], ['#535b6c', '#eef1f6'], ['#6a7282', '#ffffff'], ['#2f62d6', '#ffffff'], ['#985708', '#ffffff'], ['#1f7a5c', '#ffffff'], ['#b4433c', '#ffffff'], ['#6a55d8', '#ffffff'],
    ['#1f7a5c', '#eef8f3'], ['#b4433c', '#fdf2f1'], ['#17604a', '#e3f3ec'], ['#99352f', '#fbe9e7'], ['#6b3d05', '#fff4e6'], ['#ffffff', '#1b2030'], ['#3f4757', '#f4f7ff'], ['#3b2a12', '#fffaf2']];
  for (const [text, back] of pairs) assert.ok(contrast(darkHex(text), darkHex(back)) >= 4.5, `${text} on ${back} becomes ${darkHex(text)} on ${darkHex(back)}: ${contrast(darkHex(text), darkHex(back)).toFixed(2)}`);
});

test('surfaces keep their order: the page is darkest, cards sit above it, tinted panels above cards', () => {
  const page = lightness(darkHex('#f7f8fc')), card = lightness(darkHex('#ffffff')), chip = lightness(darkHex('#eef1f6')), line = lightness(darkHex('#e4e8f0'));
  assert.ok(page < card && card < chip && chip < line, `${page} ${card} ${chip} ${line}`);
  assert.ok(page < 30 && lightness(darkHex('#1b2030')) > 215);
});

test('a color keeps its transparency, and short hex codes are understood', () => {
  assert.equal(darkHex('#1b203017').slice(7), '17');
  assert.equal(darkHex('#fff'), darkHex('#ffffff'));
  assert.equal(darkHex('#FFFFFF'), darkHex('#ffffff'));
  assert.equal(darkHex('#ffffffb3').slice(0, 7), darkHex('#ffffff'));
  assert.equal(darkHex('not-a-color'), 'not-a-color');
});

test('dark rules carry colors only, so they cannot move or resize anything', () => {
  const css = '.card{padding:20px;width:50%;border:1px solid #1b203017;border-radius:8px;background:linear-gradient(#fff,#f7f8fc);-webkit-background-clip:text;color:#1b2030;box-shadow:0 4px 10px #00000040;font:600 16px x;outline:2px solid #2f62d6;transform:scale(2);margin:0 auto}' +
    '.plain{display:grid;gap:4px}@media (max-width:600px){.card{border-top:0;text-decoration:underline;height:10px}}@keyframes spin{to{color:#fff}}';
  const out = dark.darkRules(dark.parse(css), new Set());
  // Screen-size conditions are kept as they are. Inside the rules there must be no sizes at all.
  assert.ok(!/padding|radius|shadow|font|transform|margin|gap|display|keyframes|\d+px|[{;](width|height)/.test(out.replace(/@media[^{]*\{/g, '')), out);
  assert.match(out, /^:root\[data-theme=dark\] \.card\{border-color:#[0-9a-f]{8};background:linear-gradient\(#[0-9a-f]{6},#[0-9a-f]{6}\);-webkit-background-clip:text;color:#[0-9a-f]{6};outline-color:#[0-9a-f]{6}\}\n/);
  assert.match(out, /@media \(max-width:600px\)\{\n:root\[data-theme=dark\] \.card\{border-top-color:currentColor;text-decoration-color:currentColor\}\n\}/);
  assert.ok(!out.includes('.plain'));
});

test('colors inside url(), and words that only look like colors, are left alone', () => {
  assert.equal(dark.darkValue('url(#fff) var(--white) none'), 'url(#fff) var(--white) none');
  assert.equal(dark.darkValue('url("data:image/svg+xml,%3Csvg fill=\'#000000\'/%3E") #ffffff'), 'url("data:image/svg+xml,%3Csvg fill=\'#000000\'/%3E") ' + darkHex('#ffffff'));
  assert.equal(dark.darkValue('rgba(255, 255, 255, .5)'), darkHex('#ffffff80'));
  assert.equal(dark.darkValue('white'), darkHex('#ffffff'));
});

test('a rule about the page itself gets a dark partner about the page itself', () => {
  assert.equal(dark.prefix(':root'), ':root[data-theme=dark]');
  assert.equal(dark.prefix('html'), 'html[data-theme=dark]');
  assert.equal(dark.prefix(':root[data-motion=reduced] .a'), ':root[data-theme=dark][data-motion=reduced] .a');
  assert.equal(dark.prefix('.a, body .b'), ':root[data-theme=dark] .a,:root[data-theme=dark] body .b');
  // "m-js" is a class the intro script puts on <html>, so it joins without a space.
  assert.equal(dark.prefix('.m-js .m-step'), ':root[data-theme=dark].m-js .m-step');
});

test('the dark theme on disk matches what the generator makes, and every page is wired to it', () => {
  assert.deepEqual(dark.stale(), [], 'run: npm run dark');
  assert.deepEqual(dark.wiring(), []);
  for (const page of fs.readdirSync(dist).filter(f => f.endsWith('.html'))) assert.equal(fs.readFileSync(path.join(dist, page), 'utf8').split('data-theme-toggle').length - 1, 1, page + ' has one light/dark button');
});

test('generated dark rules only ever apply in dark mode', () => {
  const sheets = fs.readdirSync(path.join(dist, 'shared')).filter(f => f.endsWith('.css'));
  assert.ok(sheets.length >= 13);
  for (const f of sheets) {
    const text = fs.readFileSync(path.join(dist, 'shared', f), 'utf8'), made = f.startsWith('dark-') ? text.replace(/^\/\*.*\*\/\n/, '') : text.split(dark.START)[1].split(dark.END)[0];
    assert.ok(made.trim().length > 100, f);
    for (const line of made.split('\n')) if (line && line !== '}' && !line.startsWith('@')) assert.ok(/^(:root|html)\[data-theme=dark\]/.test(line) && line.split(',').every(() => true), f + ': ' + line.slice(0, 80));
    // Every selector in every generated rule is scoped, not just the first one on the line.
    for (const m of made.matchAll(/^([^{@}\n]+)\{/gm)) for (const s of dark.split(m[1], ',')) assert.ok(/^(:root|html)\[data-theme=dark\]/.test(s.trim()), f + ': ' + s.trim().slice(0, 80));
    // No sizes, spacing or motion in the generated rules.
    assert.doesNotMatch(made.replace(/url\([^)]*\)/g, ''), /[{;](padding|margin|width|height|font|font-size|display|position|top|left|right|bottom|gap|grid[\w-]*|flex[\w-]*|transform|transition|animation|border-radius|border-width|line-height|box-shadow)\s*:/, f);
  }
});

test('the site is dark unless a visitor chooses light', () => {
  const js = fs.readFileSync(path.join(dist, 'shared', 'theme.js'), 'utf8');
  assert.match(js, /localStorage\.getItem\(KEY\) === "light" \? "light" : "dark"/);
  assert.match(js, /catch \(e\) \{ return "dark"; \}/);
  assert.doesNotMatch(js, /prefers-color-scheme/);
  // No page ships with the dark attribute already set.
  for (const page of fs.readdirSync(dist).filter(f => f.endsWith('.html'))) assert.doesNotMatch(fs.readFileSync(path.join(dist, page), 'utf8'), /<html[^>]*data-theme/, page);
});
