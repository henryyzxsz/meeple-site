const test=require('node:test'),assert=require('node:assert/strict');
const {premarket,fromChart,eastern}=require('../lib/premarket');
const chart=(starts,close=500)=>({chart:{result:[{timestamp:starts.map(t=>t/1000),indicators:{quote:[{open:starts.map(()=>close),high:starts.map(()=>close+.5),low:starts.map(()=>close-.5),close:starts.map((_,i)=>i===1?null:close),volume:starts.map(()=>10)}]}}]}});
const ok=json=>({ok:true,json:async()=>json});

test('premarket runs from 4:00 to 9:30 New York time, across daylight saving',()=>{
 assert.equal(new Date(eastern('2026-11-03','04:00')).toISOString(),'2026-11-03T09:00:00.000Z');
 assert.equal(new Date(eastern('2026-07-01','09:30')).toISOString(),'2026-07-01T13:30:00.000Z');
});
test('bars are stamped with the end of their minute, gaps dropped, and nothing from the open on',()=>{
 const from=eastern('2026-11-03','04:00'),open=eastern('2026-11-03','09:30');
 const bars=fromChart(chart([from,from+60000,open-60000,open]),from,open,1);
 assert.deepEqual(bars.map(b=>b.time),[from+60000,open]);
 assert.equal(bars[0].high,500.5);
});
test('falls back to 5-minute bars when Yahoo no longer has 1-minute ones',async()=>{
 const from=eastern('2026-11-03','04:00'),calls=[];
 const p=await premarket('SPY','2026-11-03',async url=>{calls.push(url);return url.includes('interval=1m')?{ok:false}:ok(chart([from,from+300000*2]))},Date.parse('2026-11-06T12:00:00Z'));
 assert.equal(p.minutes,5);assert.equal(p.bars[0].time,from+300000);assert.equal(calls.length,2);
});
test('only the three game indexes and recent past days are asked for',async()=>{
 const now=Date.parse('2026-11-06T12:00:00Z'),never=async()=>{throw Error('no fetch')};
 for(const [s,d] of [['TSLA','2026-11-03'],['SPY','11/03/2026'],['SPY','2026-11-07'],['SPY','2026-07-01']])await assert.rejects(()=>premarket(s,d,never,now),/Invalid/);
 assert.deepEqual((await premarket('QQQ','2026-11-03',async()=>ok({}),now)).bars,[]);
});
