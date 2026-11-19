'use strict';
const { importNews } = require('./news-context');
const { buildMarketDay, normalizeBars } = require('./historical-pricing');

function easternTimestamp(date, clock) {
  const guess = Date.parse(`${date}T${clock}:00Z`);
  const offsetName = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'shortOffset' })
    .formatToParts(new Date(guess)).find(p => p.type === 'timeZoneName').value;
  const offset = Number(offsetName.replace('GMT', ''));
  if (!Number.isFinite(offset)) throw new Error('Invalid market timezone');
  return new Date(guess - offset * 3_600_000).toISOString();
}

async function importLatestDay({ symbol, now = new Date(), request }) {
  if (!['SPY', 'QQQ', 'IWM'].includes(symbol)) throw new Error('Unsupported index');
  const end = now.toISOString().slice(0, 10);
  const start = new Date(now.getTime() - 30 * 86_400_000).toISOString().slice(0, 10);
  const calendar = await request('paper', `/v2/calendar?start=${start}&end=${end}`);
  const available = calendar.filter(d => Date.parse(easternTimestamp(d.date, d.close)) < now.getTime())
    .sort((a, b) => b.date.localeCompare(a.date));
  if (!available.length) throw new Error('No completed market day is available');
  const session = available[0];
  const from = easternTimestamp(session.date, session.open);
  const until = easternTimestamp(session.date, session.close);
  const stock = await request('data', `/v2/stocks/${symbol}/bars?` + new URLSearchParams({
    timeframe: '1Min', start: from, end: until, feed: 'iex', adjustment: 'raw', limit: '1000',
  }));
  if (stock.next_page_token) throw new Error('Stock candle page is incomplete');
  const underlyingBars = (stock.bars || []).filter(b => Date.parse(b.t) >= Date.parse(from) && Date.parse(b.t) < Date.parse(until));
  if (!underlyingBars.length) throw new Error('No underlying candles are available');
  if (Date.parse(underlyingBars[0].t) !== Date.parse(from)) throw new Error('The recorded day is missing its opening minute');
  const spot = underlyingBars[0].o;
  // Initial catalog stays near the opening market price. Using an opening
  // price avoids selecting contracts from later winning price movements.
  const bounds = { strike_price_gte: String(spot * 0.99), strike_price_lte: String(spot * 1.01) };
  const contractQuery = new URLSearchParams({ underlying_symbols: symbol, expiration_date: session.date,
    limit: '1000', ...bounds });
  const pages = await Promise.all(['active', 'inactive'].map(status => request('paper', `/v2/options/contracts?${contractQuery}&status=${status}`)));
  if (pages.some(p => p.next_page_token)) throw new Error('Contract list is incomplete');
  const unique = new Map(pages.flatMap(p => p.option_contracts || []).map(c => [c.symbol, c]));
  const contracts = ['call', 'put'].flatMap(kind => [...unique.values()]
    .filter(c => c.type === kind && c.underlying_symbol === symbol && c.expiration_date === session.date && Number(c.multiplier) === 100)
    .sort((a, b) => Math.abs(Number(a.strike_price) - spot) - Math.abs(Number(b.strike_price) - spot)).slice(0, 5));
  if (contracts.filter(c => c.type === 'call').length < 2 || contracts.filter(c => c.type === 'put').length < 2) {
    throw new Error('Not enough standard calls and puts for this index day');
  }
  const options = await request('data', '/v1beta1/options/bars?' + new URLSearchParams({
    symbols: contracts.map(c => c.symbol).join(','), timeframe: '1Min', start: from, end: until, limit: '10000',
  }));
  if (options.next_page_token) throw new Error('Option candle page is incomplete');
  const optionBars = Object.fromEntries(contracts.map(c => [c.symbol,
    (options.bars?.[c.symbol] || []).filter(b => Date.parse(b.t) >= Date.parse(from) && Date.parse(b.t) < Date.parse(until))
  ]).filter(([, bars]) => bars.length));
  if (Object.keys(optionBars).length < 4) throw new Error('Insufficient recorded option prices');
  const day = buildMarketDay({ symbol, date: session.date, underlyingBars, optionBars });
  // Require the last regular-session minute so a partial source response
  // cannot silently shorten the day or settle positions prematurely.
  if (day.frames.at(-1).time !== Date.parse(until)) throw new Error('The recorded day is missing its closing minute');
  day.contracts = contracts.map(c => ({
    symbol: c.symbol, type: c.type, strike: Number(c.strike_price), expiry: c.expiration_date, multiplier: 100,
  }));
  day.source = { provider: 'Alpaca', underlyingFeed: 'iex', options: 'historical bars' };
  // Premarket candles (4:00 ET to the open) are planning context only: no option
  // quotes, never game frames. IEX premarket is thin, so a failure leaves it empty.
  const early = easternTimestamp(session.date, '04:00');
  try {
    const pre = await request('data', `/v2/stocks/${symbol}/bars?` + new URLSearchParams({
      timeframe: '1Min', start: early, end: from, feed: 'iex', adjustment: 'raw', limit: '1000',
    }));
    day.premarket = pre.next_page_token ? [] : normalizeBars((pre.bars || []).filter(b => Date.parse(b.t) >= Date.parse(early) && Date.parse(b.t) < Date.parse(from)));
  } catch { day.premarket = []; }
  Object.assign(day, await importNews(request, symbol, early, until));
  return day;
}
module.exports = { easternTimestamp, importLatestDay };
