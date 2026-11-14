'use strict';
// Educational fallback only. No implied volatility or later prices are inferred.
const VERSION = 'estimated-practice-v1';
function cdf(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const tail = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - tail : tail;
}
function estimate(contract, frame, closeTime) {
  const s = frame.close, k = contract.strike, t = Math.max(0, closeTime - frame.time) / (365 * 86400_000);
  const intrinsic = Math.max(0, contract.type === 'call' ? s - k : k - s);
  if (!t) return intrinsic;
  const sd = 0.35 * Math.sqrt(t), d1 = (Math.log(s / k) + sd * sd / 2) / sd, d2 = d1 - sd;
  return Math.max(intrinsic, contract.type === 'call' ? s * cdf(d1) - k * cdf(d2) : k * cdf(-d2) - s * cdf(-d1));
}
function withEstimatedPrices(day, mode) {
  if (!mode || mode === 'historical') return day;
  if (mode !== VERSION) throw new Error('Invalid pricing mode');
  const round = n => Math.round(n * 100) / 100;
  const frames = day.frames.map(frame => {
    const quotes = { ...frame.quotes };
    for (const c of day.contracts || []) {
      if (quotes[c.symbol]?.tradable !== false && quotes[c.symbol]) continue;
      // Imported contracts expire on this session's close. Later expiries must
      // get their own explicit model, not be silently valued as same-day.
      if (c.expiry !== day.date || !Number.isFinite(c.strike) || c.strike <= 0) continue;
      const value = estimate(c, frame, day.frames.at(-1).time), spread = Math.max(0.01, value * 0.025);
      quotes[c.symbol] = { bid: Math.max(0, round(value - spread)), ask: Math.max(0.01, round(value + spread)),
        time: frame.time, simulated: true, estimated: true, tradable: true, model: VERSION };
    }
    return { ...frame, quotes };
  });
  return { ...day, frames, pricing: { ...day.pricing, kind: VERSION, label: 'Estimated prices allowed · practice only',
    description: 'Missing or stale option prices use a fixed 35% volatility model, zero rates and same-day expiry. These are estimates, not recorded prices. This round cannot save competitive results or unlock stats.' } };
}
module.exports = { VERSION, withEstimatedPrices, estimate };
