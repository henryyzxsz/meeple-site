// GET /api/markets: index levels, the VIX and year-to-date moves for the News tab. Uses no personal or trading data.
const { markets } = require("../lib/markets");
module.exports = async (req, res) => {
  if (req.method !== "GET") return res.status(405).end();
  res.setHeader("content-type", "application/json");
  try {
    const m = await markets();
    res.setHeader("cache-control", "s-maxage=60, stale-while-revalidate=120");
    res.status(200).end(JSON.stringify(m));
  } catch {
    res.setHeader("cache-control", "no-store");
    res.status(503).end(JSON.stringify({ error: "Market data unavailable" }));
  }
};
