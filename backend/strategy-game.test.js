'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {startGame,finish}=require('./game-core'),strategy=require('./strategy-game');
function day(symbol='SPY',flat=false){
 const contract=`${symbol}261103C00501000`,time=Date.parse('2026-11-03T14:31:00Z');
 return {symbol,date:'2026-11-03',contracts:[{symbol:contract,type:'call',strike:501}],frames:Array.from({length:121},(_,i)=>{const open=flat?500:500+i*.04,close=flat?500:open+.035;return {time:time+i*60000,open,close,high:flat?500:close+.01,low:flat?500:open-.01,volume:100,quotes:{[contract]:{time:time+i*60000,ask:1+i*.005,bid:.95+i*.005,tradable:true}}}})};
}
function play(tape,end=60,playerCash=10000){const game=startGame(tape,{strategyVersion:strategy.VERSION});game.endIndex=end;game.player.cash=playerCash;for(let i=0;i<=end;i++){game.cursor=i;strategy.step(tape,game)}return game}
test('short rounds can enter on closed-candle signals for all three indexes',()=>{for(const symbol of ['SPY','QQQ','IWM']){const tape=day(symbol),g=play(tape);assert.ok(g.brain.entries>0);assert.ok(g.meeple.trades.some(t=>t.side==='buy'));assert.ok(g.meeple.trades.filter(t=>t.side==='buy').every(t=>t.time>=tape.frames[9].time));assert.ok(g.meeple.trades.filter(t=>t.side==='buy').every(t=>t.quantity*t.price*100<=500));assert.ok(g.meeple.trades.filter(t=>t.side==='buy').every(t=>t.time<tape.frames[60].time))}});
test('flat data produces no manufactured trades and explains why',()=>{const g=play(day('SPY',true));assert.deepEqual(g.meeple.trades,[]);assert.ok(g.brain.thoughts.some(t=>t.text.includes('No entry')))});
test('future candles and the player balance cannot alter Meeple decisions',()=>{const tape=day(),changed=structuredClone(tape);for(let i=41;i<changed.frames.length;i++)changed.frames[i].open=changed.frames[i].high=changed.frames[i].low=changed.frames[i].close=900;const a=play(tape,40,10000),b=play(changed,40,500);assert.deepEqual(a.meeple,b.meeple);assert.deepEqual(a.brain,b.brain)});
test('forced window exit receives an accurate strategy review',()=>{const tape=day(),g=play(tape);finish(tape,g);strategy.finalize(tape,g);assert.equal(g.brain.position,null);assert.ok(g.brain.closedTrades.at(-1).reason.includes('selected game window'));const before=g.brain.closedTrades.length;strategy.finalize(tape,g);assert.equal(g.brain.closedTrades.length,before)});
