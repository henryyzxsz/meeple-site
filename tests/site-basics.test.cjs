const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, ".."), dist = path.join(root, "dist");
const read = f => fs.readFileSync(path.join(dist, f), "utf8");
const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
const PUBLIC_PAGES = { "/": "index.html", "/learn": "learn.html", "/challenge": "challenge.html", "/bot": "bot.html", "/contact": "contact.html", "/privacy": "privacy.html", "/terms": "terms.html" };
const allFiles = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? allFiles(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const exists = url => {
  const clean = url.split(/[?#]/)[0];
  if (clean === "/") return true;
  return fs.existsSync(path.join(dist, clean)) || fs.existsSync(path.join(dist, clean + ".html")) || vercel.redirects.some(r => r.source === clean);
};

test("every public page has a title, description, canonical link and social preview", () => {
  for (const [url, file] of Object.entries(PUBLIC_PAGES)) {
    const t = read(file), get = re => (t.match(re) || [])[1];
    assert.ok(get(/<title>([^<]+)<\/title>/), file + " title");
    const desc = get(/<meta name="description" content="([^"]+)"/);
    assert.ok(desc && desc.length >= 50 && desc.length <= 160, file + " description length");
    assert.strictEqual(get(/<link rel="canonical" href="([^"]+)"/), "https://themeeple.vercel.app" + url);
    assert.ok(get(/<meta property="og:image" content="([^"]+)"/), file + " og:image");
    assert.ok(get(/<meta name="twitter:card" content="([^"]+)"/), file + " twitter card");
    assert.ok(t.includes('href="/favicon.svg"') && t.includes('href="/apple-touch-icon.png"'), file + " icons");
    assert.ok(t.includes('/shared/site-extras.js'), file + " cookie choice and form checks");
    assert.ok(t.includes('href="/privacy"') && t.includes('href="/terms"'), file + " legal links");
    assert.ok(t.includes("data-cookie-settings"), file + " cookie settings");
  }
});

test("the sitemap lists exactly the public pages, and robots.txt points to it", () => {
  const listed = [...read("sitemap.xml").matchAll(/<loc>https:\/\/themeeple\.vercel\.app([^<]*)<\/loc>/g)].map(m => m[1]).sort();
  assert.deepStrictEqual(listed, Object.keys(PUBLIC_PAGES).sort());
  assert.match(read("robots.txt"), /Sitemap: https:\/\/themeeple\.vercel\.app\/sitemap\.xml/);
});

test("social images and icons exist and are compressed", () => {
  for (const f of ["og-image.jpg", "favicon.ico", "favicon.svg", "apple-touch-icon.png", "icon-192.png", "icon-512.png"]) assert.ok(fs.existsSync(path.join(dist, f)), f);
  assert.ok(fs.statSync(path.join(dist, "og-image.jpg")).size < 150 * 1024);
});

test("internal links on public pages all lead somewhere", () => {
  for (const f of [...Object.values(PUBLIC_PAGES), "404.html"]) {
    for (const [, url] of read(f).matchAll(/(?:href|src)="(\/[^"]*)"/g)) assert.ok(exists(url), `${f} links to ${url}`);
  }
});

test("redirects lead somewhere and retire the old puzzle pages", () => {
  for (const r of vercel.redirects) assert.ok(exists(r.destination), r.source);
  for (const old of ["/about", "/disclosures", "/how-to-play", "/play", "/lab", "/meet", "/intro"]) assert.ok(vercel.redirects.some(r => r.source === old), old);
  // The retired pages are gone from dist/, so their old addresses only work through these redirects.
  for (const gone of ["play", "about", "disclosures", "how-to-play", "lab", "meet"]) assert.ok(!fs.existsSync(path.join(dist, gone + ".html")), gone);
});

test("HTTPS is forced and security headers are set on every page", () => {
  const rule = vercel.headers.find(h => h.source === "/(.*)"), names = rule.headers.map(h => h.key);
  for (const h of ["Strict-Transport-Security", "X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy"]) assert.ok(names.includes(h), h);
  assert.match(rule.headers.find(h => h.key === "Strict-Transport-Security").value, /max-age=\d{8,}/);
});

test("the content security policy only runs this site's own scripts", () => {
  const csp = vercel.headers.find(h => h.source === "/(.*)").headers.find(h => h.key === "Content-Security-Policy").value;
  const part = name => (csp.split(";").map(s => s.trim()).find(s => s.startsWith(name + " ")) || "").split(/\s+/).slice(1);
  assert.deepEqual(part("default-src"), ["'self'"]);
  assert.ok(!part("script-src").some(s => s === "'unsafe-inline'" || s === "'unsafe-eval'" || s.startsWith("http")), "scripts come only from this site");
  for (const d of ["object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"]) assert.ok(csp.includes(d), d);
  // An inline script is only allowed by its exact fingerprint, so editing one means updating vercel.json too.
  const crypto = require("node:crypto");
  for (const f of fs.readdirSync(dist).filter(f => f.endsWith(".html")))
    for (const m of read(f).matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
      const hash = `'sha256-${crypto.createHash("sha256").update(m[1]).digest("base64")}'`;
      assert.ok(part("script-src").includes(hash), `${f} has an inline script the policy would block. Add ${hash} to script-src in vercel.json.`);
    }
  for (const f of allFiles(dist).filter(f => /\.(html|js)$/.test(f))) assert.doesNotMatch(fs.readFileSync(f, "utf8"), /\son(click|load|error|submit)\s*=\s*["']/i, `${path.basename(f)} uses an inline event handler`);
});

test("no secrets or http links are served to browsers", () => {
  const banned = [/APCA_[A-Z_]*/, /BLOB_READ_WRITE/, /\bsk-[A-Za-z0-9]{16,}/, /\bghp_[A-Za-z0-9]{20,}/, /\bPK[A-Z0-9]{18}\b/, /process\.env/];
  for (const file of allFiles(dist).filter(f => /\.(html|js|css|json)$/.test(f))) {
    const t = fs.readFileSync(file, "utf8");
    for (const re of banned) assert.ok(!re.test(t), `${path.relative(dist, file)} has ${re}`);
  }
  for (const file of [...Object.values(PUBLIC_PAGES), "404.html"]) assert.ok(!/(?:src|href)="http:\/\//.test(read(file)), file);
});

test("analytics only start after a yes", () => {
  const js = read("shared/site-extras.js");
  assert.ok(!Object.values(PUBLIC_PAGES).some(f => read(f).includes("_vercel/insights")), "no page loads analytics directly");
  assert.match(js, /if \(choice === "accepted"\) startAnalytics\(\)/);
});

test("the site opens on Home: one intro page, with a menu that covers every part of the site", () => {
  const t = read("index.html");
  assert.match(t, /<h1>This is <span class="m-grad">Meeple\.<\/span><\/h1>/);
  for (const page of ["home", "play", "scoreboard", "news", "about", "contact"]) assert.ok(t.includes(`<button data-page="${page}">`), page + " in the menu");
  assert.ok(!/outthink/i.test(t), "the old slogan is gone");
  // The separate welcome page and its files are gone, and the old /home address leads to the one page.
  for (const gone of ["home.html", "shared/welcome.css", "shared/welcome.js", "shared/old-links.js"]) assert.ok(!fs.existsSync(path.join(dist, gone)), gone);
  assert.ok(vercel.redirects.some(r => r.source === "/home" && r.destination === "/"), "/home leads to /");
  for (const f of allFiles(dist).filter(f => /\.(html|js|css|xml)$/.test(f))) assert.doesNotMatch(fs.readFileSync(f, "utf8"), /["'`(]\/home\b|\/shared\/welcome\./, path.relative(dist, f) + " still points at the old pages");
  assert.ok(!vercel.redirects.some(r => /^\/home\b/.test(r.destination)), "no redirect lands on /home");
});

test("Home has no jargon flip cards, and each section appears once", () => {
  const t = read("index.html");
  assert.doesNotMatch(t + read("shared/intro.css") + read("shared/intro.js"), /m-jargon|m-term\b|Jargon, translated/);
  for (const id of ["top", "campaign", "basics", "game", "reveal", "mind", "playbooks", "discipline", "more"]) {
    assert.strictEqual(t.split(`id="${id}"`).length - 1, 1, id + " section");
    assert.ok(t.includes(`data-go="${id}"`), id + " in the page rail");
  }
  // The honest line about risk stays with the basics.
  assert.match(t, /Real options can lose all their value quickly/);
});

test("the contact form saves its messages through the existing request endpoint", () => {
  const t = read("contact.html");
  assert.ok(t.includes('id="contactform"') && t.includes('name="email"') && t.includes('name="why"') && t.includes('name="website"'));
  assert.match(read("shared/site-extras.js"), /form#contactform/);
  assert.match(read("shared/contact.js"), /fetch\("\/api\/request"/);
});

test("the home page shows straight away, with no flash of the old boardroom", () => {
  const t = read("index.html");
  assert.match(t, /<section class="intro hidden">/);
  assert.match(t, /<div id="boardroom" class="hidden">/);
  assert.match(t, /<section id="home" class="hidden sec"><script>[^<]*classList\.remove\("hidden"\)<\/script>/);
});

test("the 404 page isn't indexed and offers a way back", () => {
  const t = read("404.html");
  assert.match(t, /noindex/);
  assert.ok(t.includes('href="/challenge"') && t.includes('href="/"'));
});
