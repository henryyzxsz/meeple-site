'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { startGame, placeOrder, finish } = require('./game-core');
const strategy = require('./strategy-responsive');
const { normalizeNews, newsContext, importNews } = require('./news-context');
const { withEstimatedPrices, VERSION } = require('./estimated-pricing');
const { validateExit, recordExit, processExits } = require('./automatic-exits');
function tape(symbol='SPY',direction=1) {
  const start=Date.parse('2026-11-13T14:31:00Z');
  const call=`${symbol}261113C00500000`,put=`${symbol}261113P00500000`;
  return {symbol,date:'2026-11-13',contracts:[{symbol:call,type:'call',strike:500,expiry:'2026-11-13'},{symbol:put,type:'put',strike:500,expiry:'2026-11-13'}],
    frames:Array.from({length:121},(_,i)=>{const open=500+direction*i*.03,close=open+direction*.025,time=start+i*60000;return {time,open,close,high:Math.max(open,close)+.01,low:Math.min(open,close)-.01,volume:100,quotes:{[call]:{bid:1,ask:1.05,time},[put]:{bid:1,ask:1.05,time}}}})};
}
function play(day,end=59) {const game=startGame(day,{strategyVersion:strategy.VERSION});game.endIndex=60;for(let i=0;i<=end;i++){game.cursor=i;strategy.step(day,game)}return game;}
test('responsive strategy enters both trends on each index before the old ten-minute gate',()=>{
  for(const symbol of ['SPY','QQQ','IWM'])for(const direction of [1,-1]){
    const day=tape(symbol,direction),game=play(day),fills=game.meeple.trades;
    assert.ok(fills.length>=4);assert.equal(fills[0].time,day.frames[2].time);
    assert.equal(fills[0].contract,day.contracts[direction===1?0:1].symbol);
    assert.ok(fills[0].quantity*fills[0].price*100<=1000);
    assert.ok(game.brain.closedTrades.every(t=>t.entryReason&&t.exitReason));
  }
});
test('missing minutes do not require complete five-minute buckets, but long gaps and flat prices do not manufacture trades',()=>{
  const day=tape();day.frames=day.frames.filter((_,i)=>i%5!==1);assert.ok(play(day,40).meeple.trades.length);
  const flat=tape('SPY',0);assert.equal(play(flat).meeple.trades.length,0);
  assert.equal(strategy.features([day.frames[0],day.frames[1],{...day.frames[2],time:day.frames[2].time+10*60000}]),null);
});
test('news cannot originate a trade; conflicting news halves the fixed budget',()=>{
  const a=tape(),b=structuredClone(a);b.news=[{time:a.frames[0].time,title:'Stocks fall',direction:-1}];
  const normal=play(a,2),conflict=play(b,2);assert.equal(normal.brain.position.budget,1000);assert.equal(conflict.brain.position.budget,500);
  assert.ok(conflict.meeple.trades[0].quantity<normal.meeple.trades[0].quantity);
  const flat=tape('SPY',0);flat.news=b.news;assert.equal(play(flat).meeple.trades.length,0);
});
test('future news, future candles and player actions never change earlier decisions',()=>{
  const day=tape(),other=structuredClone(day);other.news=[{time:day.frames[30].time,title:'Stocks fall',direction:-1}];
  for(let i=30;i<other.frames.length;i++)other.frames[i].close=200;
  assert.deepEqual(play(day,20),play(other,20));
  const run=startGame(day,{strategyVersion:strategy.VERSION});run.endIndex=60;run.player.cash=1;
  for(let i=0;i<=20;i++){run.cursor=i;strategy.step(day,run)}assert.deepEqual(run.meeple,play(day,20).meeple);
});
test('updated headlines are unavailable until their last update; failed news access permits chart rules',async()=>{
  const news=normalizeNews([{id:1,headline:'Stock market rallies',created_at:'2026-11-13T14:00:00Z',updated_at:'2026-11-13T16:00:00Z'}],'SPY');
  assert.equal(newsContext({news},Date.parse('2026-11-13T15:00:00Z'),1).status,'unavailable');
  assert.equal(newsContext({news},Date.parse('2026-11-13T16:01:00Z'),-1).sizeMultiplier,.5);
  assert.equal((await importNews(async()=>{throw Error('denied')},'SPY','x','y')).newsStatus,'unavailable');
});
test('estimated fallback is explicit, causal, shared, and preserves original observations',()=>{
  const day=tape(),c=day.contracts[0].symbol;delete day.frames[0].quotes[c];
  const modeled=withEstimatedPrices(day,VERSION);assert.equal(modeled.frames[0].quotes[c].estimated,true);assert.equal(modeled.frames[1].quotes[c].estimated,undefined);
  const changed=structuredClone(day);changed.frames[70].close=1000;
  assert.deepEqual(withEstimatedPrices(changed,VERSION).frames[0],modeled.frames[0]);assert.equal(day.frames[0].quotes[c],undefined);
  const g=startGame(modeled);placeOrder(modeled,g,'player',[{contract:c,side:'buy',quantity:1}]);placeOrder(modeled,g,'meeple',[{contract:c,side:'buy',quantity:1}]);assert.deepEqual(g.player,g.meeple);
});
test('stops fill at the reached bid after a price gap and never fill a stale quote',()=>{
  const day=tape(),c=day.contracts[0].symbol,g=startGame(day),legs=[{contract:c,side:'buy',quantity:2}];
  const exit=validateExit({stopLossPercent:10},legs,g);recordExit(g,placeOrder(day,g,'player',legs).fills,exit,'exit1');
  day.frames[1].quotes[c].bid=.5;day.frames[1].quotes[c].tradable=false;g.cursor=1;processExits(day,g);assert.equal(g.player.trades.length,1);
  day.frames[2].quotes[c].bid=.4;g.cursor=2;processExits(day,g);assert.equal(g.player.trades.at(-1).price,.4);assert.equal(g.player.trades.at(-1).exitReason,'stop-loss');assert.equal(g.player.positions[c],undefined);
  processExits(day,g);assert.equal(g.player.trades.length,2);
});
test('profit targets work on a debit spread and manual changes cancel linked exits',()=>{
  const day=tape(),c=day.contracts[0].symbol,s='SPY261113C00501000';day.contracts.push({symbol:s,type:'call',strike:501,expiry:day.date});
  for(const f of day.frames)f.quotes[s]={time:f.time,bid:.5,ask:.55};
  const g=startGame(day),legs=[{contract:c,side:'buy',quantity:1},{contract:s,side:'sell',quantity:1}];
  recordExit(g,placeOrder(day,g,'player',legs).fills,{stopLossPercent:null,takeProfitPercent:20},'p');
  day.frames[1].quotes[c].bid=1.5;day.frames[1].quotes[c].ask=1.55;g.cursor=1;processExits(day,g);assert.equal(g.player.trades.length,4);assert.deepEqual(g.player.positions,{});
  const second=startGame(day);recordExit(second,placeOrder(day,second,'player',[legs[0]]).fills,{stopLossPercent:10,takeProfitPercent:null},'p');
  recordExit(second,placeOrder(day,second,'player',[{...legs[0],side:'sell'}]).fills,null,'manual');assert.equal(second.automaticExits.length,0);
});
test('invalid exit percentages and attaching to an existing contract are rejected',()=>{
  const day=tape(),g=startGame(day),legs=[{contract:day.contracts[0].symbol,side:'buy',quantity:1}];
  for(const n of [NaN,Infinity,-1,0,100,'10'])assert.throws(()=>validateExit({stopLossPercent:n},legs,g),/Invalid/);
  placeOrder(day,g,'player',legs);assert.throws(()=>validateExit({stopLossPercent:10},legs,g),/new position/);
});
test('finishing keeps separate entry and exit reasons',()=>{const d=tape(),g=play(d,5);finish(d,g);strategy.finalize(d,g);assert.ok(g.brain.closedTrades[0].entryReason.includes('Two completed'));assert.ok(g.brain.closedTrades[0].exitReason.includes('window ended'));});
