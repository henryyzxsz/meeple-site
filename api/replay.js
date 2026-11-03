// GET /api/replay: re-enacts Meeple's latest paper trades for /challenge. Read-only, with no keys and no private fills.
const { replay } = require("../lib/replay");
module.exports = async (req, res) => {
  if (req.method !== "GET") return res.status(405).end();
  res.setHeader("content-type", "application/json");
  try {
    // Only real scene IDs, so made-up values can't skip the CDN cache and run the function over and over.
    const raw = req.query?.scene, scene = typeof raw === "string" && raw ? raw : undefined;
    if (scene && !/^(SPY|QQQ|IWM)-\d{4}-\d{2}-\d{2}-\d{1,2}$/.test(scene)) { res.setHeader("cache-control", "no-store"); return res.status(400).end(JSON.stringify({ error: "Unknown scene" })); }
    const data = await replay({ scene });
    res.setHeader("cache-control", "s-maxage=300, stale-while-revalidate=600");
    res.status(200).end(JSON.stringify(data));
  } catch {
    res.setHeader("cache-control", "no-store");
    res.status(503).end(JSON.stringify({ error: "Replay unavailable" }));
  }
};
