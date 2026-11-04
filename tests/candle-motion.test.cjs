const test=require('node:test'),assert=require('node:assert/strict');
const {buildSync}=require('../ui-build/node_modules/esbuild');
const {mkdtempSync}=require('node:fs'),{join}=require('node:path'),{tmpdir}=require('node:os');
const file=join(mkdtempSync(join(tmpdir(),'meeple-candle-')),'motion.cjs');
buildSync({entryPoints:[join(__dirname,'../components/candle-motion.ts')],bundle:true,platform:'node',format:'cjs',outfile:file});
const {formingCandle}=require(file);
test('animated candles fluctuate but stay inside the recorded OHLC range',()=>{
 for(const close of [98,102]){const bar={open:100,high:105,low:95,close,time:123};let prices=[];for(let i=0;i<=100;i++){const frame=formingCandle(bar,i/100);prices.push(frame.close);assert.ok(frame.close>=95&&frame.close<=105);assert.ok(frame.high>=Math.max(frame.open,frame.close)&&frame.high<=105);assert.ok(frame.low<=Math.min(frame.open,frame.close)&&frame.low>=95);assert.equal(frame.time,123)}assert.ok(Math.min(...prices)<100&&Math.max(...prices)>100);assert.deepEqual(formingCandle(bar,1),bar);assert.equal(formingCandle(bar,0).close,100)}
});
test('flat candles stay flat and animation never changes its source bar',()=>{const bar=Object.freeze({open:100,high:100,low:100,close:100});assert.deepEqual(formingCandle(bar,.4),bar)});
