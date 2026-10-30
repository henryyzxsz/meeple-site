// GET /api/news — public market news briefing for the Premarket tab. Uses no personal or trading data.
const { briefing } = require("../lib/news");
module.exports = async (req, res) => {
  if (req.method !== "GET") return res.status(405).end();
  const gaps = String(req.query.gaps || "").split(",").map(s => s.split(":")).filter(p => /^(SPY|QQQ|IWM)$/.test(p[0]) && isFinite(+p[1])).map(([sym, g]) => ({ sym, gap: +g }));
  const b = await briefing({ key: process.env.APCA_API_KEY_ID, secret: process.env.APCA_API_SECRET_KEY, gaps });
  res.setHeader("content-type", "application/json"); res.setHeader("cache-control", "s-maxage=30, stale-while-revalidate=30");
  res.status(200).end(JSON.stringify(b));
};
