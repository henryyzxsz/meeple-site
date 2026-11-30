const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const script = fs.readFileSync(path.join(__dirname, '../dist/shared/paper-dashboard.js'), 'utf8');
const fixture = () => ({schema:1, paper:true, updated_at:new Date().toISOString(), session_date:'2026-11-30', account:{equity:123500, change_today:100}, realized_pnl_today:100, open_positions:[], closed_today:[]});
async function page(payload, options = {}) {
  const nodes = Object.fromEntries(['dashboard','dashcards','curvenote','curve','posnote','postable','description','heading'].map(id => [id, {innerHTML:'',textContent:''}]));
  nodes.dashboard.querySelector = selector => nodes[selector === '.sechead p' ? 'description' : 'heading'];
  const handlers = {}, timers = [];
  let calls = 0;
  const document = {hidden:false, readyState:'complete', getElementById:id=>nodes[id], addEventListener:(name, fn)=>handlers[name]=fn};
  const location = {hash:options.hash || '#scoreboard'};
  const window = {addEventListener:(name,fn)=>handlers[name]=fn};
  vm.runInNewContext(script, {document,location,window,Date,Intl,AbortController,
    setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length;},clearTimeout:()=>{},
    fetch:async()=>{calls++; if(options.error) throw Error('offline');return {ok:true,json:async()=>payload};}});
  await new Promise(resolve=>setImmediate(resolve));
  return {nodes,handlers,timers,window,document,location,calls:()=>calls};
}
test('shows real snapshot totals and empty positions, without invented trades', async()=>{
  const p=await page(fixture());
  assert.match(p.nodes.dashcards.innerHTML,/123,500/);
  assert.match(p.nodes.description.textContent,/session 2026-11-30/);
  assert.match(p.nodes.curve.innerHTML,/No closed paper trades/);
  assert.match(p.nodes.postable.innerHTML,/No open positions/);
  assert.equal(p.window.MEEPLE_PAPER_DASHBOARD,true);
  assert.ok(p.timers.some(t=>t.ms===60000));
});
test('daily results exclude other dates and trims; table values are escaped', async()=>{
  const f=fixture();
  f.open_positions=[{symbol:'<script>',kind:'call',size:'1-2',status:'up'}];
  f.closed_today=[{date:f.session_date,result:'gain',exit_reason:'target'},{date:f.session_date,result:'loss',exit_reason:'stop'},{date:f.session_date,result:'gain',exit_reason:'trim'},{date:'2026-11-29',result:'gain',exit_reason:'target'}];
  const p=await page(f);
  assert.match(p.nodes.dashcards.innerHTML,/50%/);
  assert.match(p.nodes.postable.innerHTML,/&lt;script&gt;/);
  assert.doesNotMatch(p.nodes.postable.innerHTML,/<script>/);
});
test('old snapshots are labeled and missing balances are not zero', async()=>{
  const f=fixture();f.updated_at='2026-01-01T15:00:00Z';f.account={};delete f.realized_pnl_today;
  const p=await page(f);
  assert.match(p.nodes.description.textContent,/last published snapshot/);
  assert.doesNotMatch(p.nodes.dashcards.innerHTML,/≈\\$0/);
});
test('rejects non-paper snapshots and missing feed honestly', async()=>{
  for(const options of [{error:true},{}]) {
    const p=await page({...fixture(),paper:false},options);
    assert.match(p.nodes.dashcards.innerHTML,/Unavailable/);
    assert.doesNotMatch(p.nodes.postable.textContent,/No open positions/);
  }
});
test('does not request paper data on the cinematic home page', async()=>{
  const p=await page(fixture(),{hash:'#home'});
  assert.equal(p.calls(),0);
  p.location.hash='#scoreboard';await p.handlers.hashchange();
  assert.equal(p.calls(),1);
  p.document.hidden=true;await p.handlers.visibilitychange();
  assert.equal(p.calls(),1);
});

