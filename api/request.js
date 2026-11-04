// POST /api/request: a visitor asks for access to the Meeple model, or sends a message from /contact. Saved privately to Vercel Blob; nothing is public.
const { put } = require("@vercel/blob");
const clean = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const MIN_FILL_MS = 1500, WINDOW_MS = 10 * 60 * 1000, MAX_PER_WINDOW = 5;
// Kept in memory, so each server instance counts on its own. The IP address is never saved with a request.
const recent = new Map();
const tooMany = ip => {
  const now = Date.now(), hits = (recent.get(ip) || []).filter(t => now - t < WINDOW_MS);
  hits.push(now);
  if (recent.size > 5000) recent.clear();
  recent.set(ip, hits);
  return hits.length > MAX_PER_WINDOW;
};
const crossSite = req => {
  try { return !!req.headers.origin && new URL(req.headers.origin).host !== (req.headers["x-forwarded-host"] || req.headers.host); } catch { return true; }
};
module.exports = async (req, res) => {
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  if (req.method !== "POST") return res.status(405).end(JSON.stringify({ ok: false, error: "POST only" }));
  if (crossSite(req)) return res.status(403).end(JSON.stringify({ ok: false, error: "Please send this from the Meeple site." }));
  let b = req.body;
  if (typeof b === "string") { try { b = JSON.parse(b); } catch { b = {}; } }
  b = b || {};
  if (b.website) return res.status(200).end(JSON.stringify({ ok: true })); // honeypot: bots fill hidden fields
  const elapsed = Number(b.elapsed);
  if (b.elapsed == null || b.elapsed === "" || !Number.isFinite(elapsed)) return res.status(400).end(JSON.stringify({ ok: false, error: "Please refresh the page and try again." }));
  if (elapsed < MIN_FILL_MS) return res.status(200).end(JSON.stringify({ ok: true })); // only bots finish the form this fast
  if (tooMany(String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown")) return res.status(429).end(JSON.stringify({ ok: false, error: "Too many requests. Please try again in a few minutes." }));
  const name = clean(b.name, 80), email = clean(b.email, 120), why = clean(b.why, 1000), exp = clean(b.experience, 40);
  if (!name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).end(JSON.stringify({ ok: false, error: "Please add your name and a valid email." }));
  const at = new Date().toISOString();
  const id = at.replace(/[:.]/g, "-") + "-" + Math.random().toString(36).slice(2, 8);
  try {
    await put(`requests/${id}.json`, JSON.stringify({ at, kind: b.kind === "contact" ? "contact" : "access", name, email, experience: exp, why, version: "v1", ua: clean(req.headers["user-agent"], 200) }, null, 2),
      { access: "private", contentType: "application/json", addRandomSuffix: false });
    return res.status(200).end(JSON.stringify({ ok: true, id }));
  } catch (e) {
    return res.status(500).end(JSON.stringify({ ok: false, error: "Couldn't save your request. Please try again." }));
  }
};
