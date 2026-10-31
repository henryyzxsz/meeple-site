// GET /api/replay: re-enacts Meeple's latest paper trades for /challenge. Read-only, with no keys and no private fills.
const { replay } = require("../lib/replay");
module.exports = async (req, res) => {
  if (req.method !== "GET") return res.status(405).end();
  res.setHeader("content-type", "application/json");
  try {
    const scene = typeof req.query?.scene === "string" ? req.query.scene.slice(0, 40) : undefined;
    const data = await replay({ scene });
    res.setHeader("cache-control", "s-maxage=300, stale-while-revalidate=600");
    res.status(200).end(JSON.stringify(data));
  } catch {
    res.setHeader("cache-control", "no-store");
    res.status(503).end(JSON.stringify({ error: "Replay unavailable" }));
  }
};
