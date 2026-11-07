const test=require('node:test'),assert=require('node:assert/strict');
const {buildSync}=require('../ui-build/node_modules/esbuild');
const {mkdtempSync}=require('node:fs'),{join}=require('node:path'),{tmpdir}=require('node:os');
const file=join(mkdtempSync(join(tmpdir(),'meeple-ind-')),'indicators.cjs');
buildSync({entryPoints:[join(__dirname,'../components/indicators.ts')],bundle:true,platform:'node',format:'cjs',outfile:file});
const {closedTrades,openBook,group,ema,rsi,vwap,series,viewsAt,leanOf}=require(file);
const OPEN=Date.parse('2026-11-03T14:30:00Z');
const day=(closes,volume=1000)=>closes.map((c,i)=>({time:OPEN+i*60000,open:i?closes[i-1]:c,high:Math.max(c,i?closes[i-1]:c)+.1,low:Math.min(c,i?closes[i-1]:c)-.1,close:c,volume}));

test('closed trades pair each sell with the average price it opened at',()=>{
 const t=[{contract:'A',side:'buy',quantity:1,price:1,time:1},{contract:'A',side:'buy',quantity:1,price:2,time:2},{contract:'A',side:'sell',quantity:2,price:2.25,time:3}];
 const [c]=closedTrades(t);
 assert.equal(c.quantity,2);assert.equal(c.entry,1.5);assert.equal(c.pnl,150);assert.equal(Math.round(c.pct),50);assert.equal(c.opened,1);assert.equal(c.closed,3);
});
test('a short leg makes money when it is bought back cheaper, and partial closes leave the rest open',()=>{
 const t=[{contract:'S',side:'sell',quantity:2,price:1.2,time:1},{contract:'S',side:'buy',quantity:1,price:.8,time:2,automatic:true}];
 const out=closedTrades(t);
 assert.equal(out.length,1);assert.equal(out[0].long,false);assert.equal(out[0].pnl,40);assert.ok(out[0].pct>0);assert.equal(out[0].automatic,true);
 assert.deepEqual(closedTrades([{contract:'B',side:'buy',quantity:1,price:1,time:1}]),[]);
});
test('indicators stay in range and VWAP needs volume',()=>{
 const closes=Array.from({length:40},(_,i)=>100+Math.sin(i/3)*2);
 const r=rsi(closes);assert.equal(r[13],null);assert.ok(r.slice(14).every(v=>v>=0&&v<=100));
 assert.equal(rsi(Array(20).fill(5))[19],50);
 assert.equal(ema([1,1,1],9)[2],1);
 assert.ok(vwap(day(closes,0)).every(v=>v===null));
 const v=vwap(day(closes)).at(-1);assert.ok(v>Math.min(...closes)-1&&v<Math.max(...closes)+1);
});
test('six views read a rising day as leaning up, with the one-index view sitting out',()=>{
 const bars=day(Array.from({length:40},(_,i)=>100+i*.15).map((c,i)=>i>34?c+1:c),1000).map((b,i)=>i>34?{...b,volume:3000}:b);
 const s=series(bars);
 assert.ok(s.fromOpen);assert.ok(s.range.high<bars.at(-1).close);
 const v=viewsAt(bars,s,bars.length-1,'SPY');
 assert.equal(v.length,6);
 assert.deepEqual(v.map(x=>x.name),['Atlas','Echo','Shield','Nova','Orbit','Sage']);
 assert.equal(v.find(x=>x.name==='Orbit').lean,'off');
 assert.equal(v.find(x=>x.name==='Shield').lean,'up');
 assert.equal(leanOf(v).lean,'up');
});
test('the server stamps the 9:30 candle 9:31, and the opening range still counts from the open',()=>{
 const s=series(day([100,101,102,103,104,105]).map(b=>({...b,time:b.time+60000})));
 assert.ok(s.fromOpen);assert.equal(s.range.high,104.1);
});
test('five-minute candles group on the clock and remember their last minute',()=>{
 const bars=day([1,2,3,4,5,6,7]).map(b=>({...b,time:b.time+60000}));
 const g=group(bars,5);
 assert.equal(g.length,2);assert.deepEqual(g.map(x=>x.last),[4,6]);
 assert.equal(g[0].bar.open,1);assert.equal(g[0].bar.close,5);assert.equal(g[0].bar.high,5.1);assert.equal(g[0].bar.volume,5000);assert.equal(g[1].bar.time,bars[6].time);
});
test('the open book keeps the average price of what is still held',()=>{
 const b=openBook([{contract:'A',side:'buy',quantity:2,price:1,time:1},{contract:'A',side:'buy',quantity:2,price:2,time:2},{contract:'A',side:'sell',quantity:1,price:3,time:3},{contract:'S',side:'sell',quantity:1,price:1.2,time:4}]);
 assert.deepEqual(b.A,{qty:3,avg:1.5});assert.deepEqual(b.S,{qty:-1,avg:1.2});
});
test('without the 9:30 open on the chart, the opening range sits out',()=>{
 const bars=day([100,101,102,103,104,105]).map(b=>({...b,time:b.time+60*60000}));
 const s=series(bars);assert.equal(s.range,null);
 assert.equal(viewsAt(bars,s,5,'QQQ').find(x=>x.name==='Shield').lean,'off');
});
