// GET /api/premarket?symbol=SPY&date=2026-11-03: premarket candles for the Play page's plan step. Uses no personal or trading data.
const { premarket } = require("../lib/premarket");
module.exports = async (req, res) => {
  if (req.method !== "GET") return res.status(405).end();
  res.setHeader("content-type", "application/json");
  try {
    const p = await premarket(String(req.query?.symbol || ""), String(req.query?.date || ""));
    // A past morning doesn't change; an empty answer may just be Yahoo hiccuping, so it isn't kept long.
    res.setHeader("cache-control", p.bars.length ? "s-maxage=86400, stale-while-revalidate=604800" : "s-maxage=60");
    res.status(200).end(JSON.stringify(p));
  } catch {
    res.setHeader("cache-control", "no-store");
    res.status(400).end(JSON.stringify({ error: "Use symbol SPY, QQQ or IWM and a recent market date" }));
  }
};
