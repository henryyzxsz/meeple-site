'use strict';

const MINUTE = 60_000;
const MAX_TRADE_AGE = 5 * MINUTE;
const round = value => Math.round((value + Number.EPSILON) * 100) / 100;

// Alpaca timestamps a bar at the start of its minute. Its close only becomes
// available one minute later. Never interpolate between past and future bars.
function normalizeBars(bars) {
  const result = bars.map(bar => ({
    time: Date.parse(bar.t) + MINUTE,
    open: bar.o, high: bar.h, low: bar.l, close: bar.c,
    volume: bar.v,
  })).sort((a, b) => a.time - b.time);
  for (let i = 0; i < result.length; i++) {
    const b = result[i];
    if (!Number.isFinite(b.time) || ![b.open, b.high, b.low, b.close].every(n => Number.isFinite(n) && n > 0)
      || b.low > Math.min(b.open, b.close) || b.high < Math.max(b.open, b.close)
      || (i > 0 && b.time === result[i - 1].time)) throw new Error('Invalid historical bar');
  }
  return result;
}

function buildMarketDay({ symbol, date, underlyingBars, optionBars }) {
  if (!['SPY', 'QQQ', 'IWM'].includes(symbol)) throw new Error('Unsupported index');
  const underlying = normalizeBars(underlyingBars);
  if (!underlying.length) throw new Error('Missing stock candles');
  const options = Object.entries(optionBars).map(([contract, bars]) => {
    if (!new RegExp(`^${symbol}\\d{6}[CP]\\d{8}$`).test(contract)) throw new Error('Invalid option contract');
    return { contract, bars: normalizeBars(bars), cursor: -1 };
  });
  if (!options.length) throw new Error('Missing option candles');
  const frames = underlying.map(bar => {
    const quotes = {};
    for (const option of options) {
      while (option.cursor + 1 < option.bars.length && option.bars[option.cursor + 1].time <= bar.time) option.cursor++;
      const observed = option.bars[option.cursor];
      if (!observed) continue;
      // A fixed simulated spread, disclosed in the day metadata. Neither value
      // is represented as an actual historical exchange quote.
      const halfSpread = Math.max(0.01, observed.close * 0.025);
      quotes[option.contract] = {
        bid: Math.max(0, round(observed.close - halfSpread)),
        ask: round(observed.close + halfSpread),
        time: bar.time,
        observedAt: observed.time,
        simulated: true,
        tradable: bar.time - observed.time <= MAX_TRADE_AGE,
      };
    }
    return { ...bar, quotes };
  });
  return {
    schema: 1, symbol, date, frames,
    pricing: {
      kind: 'historical-bars-simulated-fills-v1',
      label: 'Historical prices · simulated fills',
      description: 'Buy and sell prices are simulated around the most recent completed option candle. Both sides use identical rules.',
      halfSpreadFraction: 0.025, minimumHalfSpread: 0.01,
      maxTradePriceAgeMs: MAX_TRADE_AGE,
    },
  };
}
module.exports = { normalizeBars, buildMarketDay };
