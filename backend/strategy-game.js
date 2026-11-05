'use strict';

// Active replay-only policy for short educational game rounds.
// Uses closed historical candles; never reads the player or future market frames.
// The Alpaca paper-bot strategy is separate and unchanged.
const { placeOrder, mark } = require('./game-core');
const VERSION = 'meeple-game-active-v2';
const MINUTE = 60_000;
const NY = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const clock = time => { const p = Object.fromEntries(NY.formatToParts(new Date(time)).map(x => [x.type, x.value])); return Number(p.hour) * 60 + Number(p.minute); };
const rounded = (n, places = 4) => Number(n.toFixed(places));
const pct = (a, b) => b ? (a / b - 1) * 100 : null;

function closedFiveMinute(frames) {
  const groups = new Map();
  for (const frame of frames) {
    const bucket = Math.floor((frame.time - MINUTE) / (5 * MINUTE));
    if (!groups.has(bucket)) groups.set(bucket, []);
    groups.get(bucket).push(frame);
  }
  return [...groups.values()].filter(rows => rows.length === 5 && rows.every((r, i) => !i || r.time - rows[i - 1].time === MINUTE))
    .map(rows => ({ time: rows[4].time, open: rows[0].open, high: Math.max(...rows.map(b => b.high)),
      low: Math.min(...rows.map(b => b.low)), close: rows[4].close, volume: rows.reduce((a, b) => a + (b.volume || 0), 0) }));
}

function features(bars) {
  if(bars.length<2)return null;
  const last=bars.at(-1),previous=bars.at(-2);
  if(last.time-previous.time!==5*MINUTE)return null;
  const ema=period=>bars.reduce((value,b,i)=>i?value+(b.close-value)*2/(period+1):b.close,0);
  const volume=bars.reduce((n,b)=>n+b.volume,0);
  const vwap=volume?bars.reduce((n,b)=>n+(b.high+b.low+b.close)/3*b.volume,0)/volume:null;
  const previousVolume=volume-last.volume;
  const previousVwap=previousVolume?(bars.slice(0,-1).reduce((n,b)=>n+(b.high+b.low+b.close)/3*b.volume,0)/previousVolume):null;
  const range=last.high-last.low,delta=last.close-last.open;
  const recent=bars.slice(-4),path=recent.slice(1).reduce((n,b,i)=>n+Math.abs(b.close-recent[i].close),0);
  const efficiency=path?Math.abs(last.close-recent[0].close)/path:0;
  return {time:last.time,minute:clock(last.time),price:last.close,previousClose:previous.close,
    high:last.high,low:last.low,previousHigh:previous.high,previousLow:previous.low,
    fast:ema(3),slow:ema(6),vwap,previousVwap,body:range?Math.abs(delta)/range:0,
    direction:Math.sign(delta),ret15:pct(last.close,bars[Math.max(0,bars.length-4)].close),
    openingHigh:bars[0].high,openingLow:bars[0].low,
    chop:bars.length>=4&&efficiency<0.18,
    recentLow:Math.min(...bars.slice(-3).map(b=>b.low)),recentHigh:Math.max(...bars.slice(-3).map(b=>b.high))};
}
function signal(f) {
  if(!f||f.minute<580||f.minute>=960)return null;
  const candidate=(trigger,kind,why)=>({trigger,kind,why});
  if(f.vwap!==null&&f.previousVwap!==null){
    if(f.previousClose<=f.previousVwap&&f.price>f.vwap&&f.direction>0)return candidate('vwap-reclaim','call','A completed candle reclaimed VWAP after trading below it.');
    if(f.previousClose>=f.previousVwap&&f.price<f.vwap&&f.direction<0)return candidate('vwap-reject','put','A completed candle fell below VWAP after trading above it.');
  }
  if(f.minute<=630){
    if(f.previousClose<=f.openingHigh&&f.price>f.openingHigh&&f.direction>0)return candidate('opening-break','call','Price closed above the first five-minute range.');
    if(f.previousClose>=f.openingLow&&f.price<f.openingLow&&f.direction<0)return candidate('opening-break','put','Price closed below the first five-minute range.');
  }
  if(f.fast>f.slow&&f.vwap!==null&&f.price>f.vwap&&f.ret15>=0.04&&f.price>f.previousClose&&f.direction>0)return candidate('trend','call','Short-term trend, VWAP and the latest completed candle point up.');
  if(f.fast<f.slow&&f.vwap!==null&&f.price<f.vwap&&f.ret15<=-0.04&&f.price<f.previousClose&&f.direction<0)return candidate('trend','put','Short-term trend, VWAP and the latest completed candle point down.');
  if(f.price>f.previousHigh&&f.previousClose<f.fast&&f.direction>0)return candidate('turn','call','A completed candle broke the previous high after a pullback.');
  if(f.price<f.previousLow&&f.previousClose>f.fast&&f.direction<0)return candidate('turn','put','A completed candle broke the previous low after a bounce.');
  return null;
}
function contextAllows(candidate,f){
  const direction=candidate.kind==='call'?1:-1;
  return !f.chop&&f.body>=0.2&&direction*(f.price-f.previousClose)>0;
}

function step(day, game) {
  const frame = day.frames[game.cursor];
  const bars = closedFiveMinute(day.frames.slice(0, game.cursor + 1));
  const f = features(bars);
  const state = game.brain ||= { version: VERSION, entries: 0, lastEntry: null, lastLoss: null, lastDecision: null,
    realized: 0, position: null, thoughts: [], closedTrades: [] };
  if (state.version !== VERSION) throw new Error('Unsupported strategy version');
  function thought(text) { state.thoughts.push({ time: frame.time, text }); }
  function sell(quantity, reason) {
    const p = state.position;
    const result = placeOrder(day, game, 'meeple', [{ contract: p.contract, side: 'sell', quantity }]);
    const profit = rounded((result.fills[0].price - p.entry) * quantity * 100, 2);
    state.realized = rounded(state.realized + profit, 2);
    p.realized = rounded(p.realized + profit, 2);
    p.remaining -= quantity;
    thought(reason);
    if (!p.remaining) {
      if (p.realized < 0) state.lastLoss = frame.time;
      state.closedTrades.push({ ...p, exitTime: frame.time, profit: p.realized, reason });
      state.position = null;
      state.lastExit=frame.time;
    }
  }
  if (state.position) {
    const p = state.position;
    const q = frame.quotes[p.contract];
    if (q && q.tradable !== false) {
      p.peak = Math.max(p.peak, q.bid);
      const stop = Math.max(p.trimmed ? p.entry : p.entry * 0.5, p.peak >= p.entry * 1.75 ? p.peak * 0.4 : 0);
      const two = bars.filter(b => b.time - 5 * MINUTE >= p.entryTime).slice(-2);
      const invalidated = two.length === 2 && two[1].time - two[0].time === 5 * MINUTE
        && two.every(b => p.kind === 'call' ? b.close < p.invalidation : b.close > p.invalidation);
      if (q.bid <= stop || invalidated) {
        sell(p.remaining, invalidated ? 'The underlying broke the planned invalidation level for two completed candles.' : 'The option reached the strategy’s stop.');
      } else {
        const gains = [0.25, 0.5, 0.75, 1, 1.5, 2, 5, 10, 20];
        let rung = -1;
        for (let i = p.rung; i < gains.length; i++) if (q.bid >= p.entry * (1 + gains[i])) rung = i;
        if (rung >= 0) {
          const cumulative = rung === 0 ? 0.5 : rung === 1 ? 0.75 : 0.75 + (rung - 1) * 0.25 / 7;
          const sold = p.original - p.remaining;
          const target = rung === gains.length - 1 ? p.original : Math.min(p.original, Math.max(sold + 1, Math.ceil(p.original * cumulative - 1e-9)));
          p.rung = rung + 1;
          p.trimmed = true;
          sell(target - sold, `The option reached the +${gains[rung] * 100}% profit-taking step.`);
        }
      }
    }
  }
  if(game.endIndex!==undefined&&game.cursor>=game.endIndex)return;
  if (!f) { if(!state.thoughts.length)thought('Building context from completed five-minute candles. The first entry check starts after two completed candles.'); return; }
  if(state.lastDecision===f.time||frame.time-f.time>=5*MINUTE)return;
  state.lastDecision = f.time;
  if (state.position || state.entries >= 20 || state.realized <= -1000
    || (state.lastEntry !== null && frame.time - state.lastEntry < 5 * MINUTE)
    || (state.lastLoss !== null && frame.time - state.lastLoss < 5 * MINUTE)
    || (state.lastExit!==undefined&&frame.time-state.lastExit<5*MINUTE)) return;
  const candidate=signal(f);
  if(!candidate){thought('No entry: the completed candles have not confirmed a breakout, VWAP move, trend or reversal.');return;}
  if(!contextAllows(candidate,f)){thought('Entry skipped: the latest candle is too indecisive, choppy, or moving against the setup.');return;}
  const rank=null;
  const equity=mark(game.meeple,day,game);
  const budget=Math.min(game.meeple.cash,equity*0.05);
  const options = (day.contracts || []).filter(c => c.type === candidate.kind && frame.quotes[c.symbol]?.tradable !== false)
    .filter(c => frame.quotes[c.symbol]?.ask >= 0.5 && frame.quotes[c.symbol]?.ask * 100 <= budget)
    .filter(c => Math.abs(c.strike / f.price - 1) <= 0.01)
    .sort((a, b) => Math.abs(a.strike - f.price * (candidate.kind === 'call' ? 1.002 : 0.998)) - Math.abs(b.strike - f.price * (candidate.kind === 'call' ? 1.002 : 0.998)));
  const contract = options[0];
  if(!contract){thought('Entry skipped: no fresh contract meets the premium, strike-distance and five-percent position budget.');return;}
  const entry = frame.quotes[contract.symbol].ask;
  const quantity = Math.floor(budget / (entry * 100));
  if (quantity < 1) return;
  placeOrder(day, game, 'meeple', [{ contract: contract.symbol, side: 'buy', quantity }]);
  state.position = { contract: contract.symbol, kind: candidate.kind, entry, entryTime: frame.time, original: quantity,
    remaining: quantity, peak: entry, rung: 0, trimmed: false, realized: 0,
    invalidation: candidate.kind === 'call' ? f.recentLow * 0.9997 : f.recentHigh * 1.0003, score: rank };
  state.lastEntry = frame.time;
  state.entries++;
  thought(`${candidate.why} The setup cleared the direction and risk checks. A break of the recent ${candidate.kind === 'call' ? 'low' : 'high'} would weaken the idea.`);
}
function finalize(day,game){
 const state=game.brain,p=state?.position;
 if(!p)return;
 const fill=game.meeple.trades.findLast(t=>t.automatic&&t.contract===p.contract);
 if(!fill)return;
 const profit=rounded((fill.price-p.entry)*p.remaining*100,2);
 state.realized=rounded(state.realized+profit,2);
 const reason='The selected game window ended, so the remaining contracts were closed under the same rules as the player.';
 state.closedTrades.push({...p,remaining:0,exitTime:fill.time,profit:rounded(p.realized+profit,2),reason});
 state.thoughts.push({time:fill.time,text:reason});state.position=null;
}
module.exports = { VERSION, closedFiveMinute, features, signal, contextAllows, step, finalize };
