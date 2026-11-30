const {test,beforeEach}=require("node:test");
const assert=require("node:assert/strict");
const handler=require("../api/paper-history.js");
beforeEach(()=>{handler.memo.clear();process.env.APCA_API_KEY_ID="test";process.env.APCA_API_SECRET_KEY="test-secret";});
async function call(query={},method="GET") { const res={headers:{},code:200,setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(data){this.data=data;return this}};await handler({query,method},res);return res; }
test("redacts contract, price, order IDs and precise timestamps",()=>{
 const row=handler.cleanTrade({symbol:"SPY261130C00600000",qty:"7",side:"buy",transaction_time:"2026-11-30T15:31:45Z",price:"3.21",order_id:"private"});
 assert.deepEqual(row,{symbol:"SPY",kind:"call",size:"3-9",side:"buy",date:"2026-11-30",hour:10});
});
test("paginates beyond first 100 fills with a private cursor",async()=>{
 let target;
 global.fetch=async url=>{target=url;return {ok:true,json:async()=>Array.from({length:100},(_,i)=>({activity_type:"FILL",id:"id-"+i,symbol:"QQQ261130P00600000",side:"sell",qty:"1",transaction_time:"2026-11-30T20:01:00Z"}))}};
 const first=await call();assert.equal(first.data.trades.length,100);
 assert.ok(first.data.next_cursor);assert.ok(!first.data.next_cursor.includes("id-99"));
 global.fetch=async url=>{target=url;return {ok:true,json:async()=>[]}};
 const next=await call({cursor:first.data.next_cursor});
 assert.match(target,/page_token=id-99/);assert.equal(next.data.next_cursor,null);
 assert.ok(target.startsWith("https://paper-api.alpaca.markets/"));
});
test("rejects tampered cursors and mutations without making requests",async()=>{
 global.fetch=()=>{throw Error("must not fetch")};
 assert.equal((await call({cursor:"invalid"})).code,400);
 assert.equal((await call({},"POST")).code,405);
});
test("returns unavailable instead of an empty trade history on auth failure",async()=>{
 global.fetch=async()=>({ok:false,status:401});
 const r=await call();assert.equal(r.code,503);assert.equal(r.data.error,"paper_history_not_connected");
});
test("equity points preserve missing data and round public totals",async()=>{
 global.fetch=async()=>({ok:true,json:async()=>({timestamp:[1796068800,1795982400,1795896000],equity:[123456,null,0],profit_loss:[3456,null,0]})});
 const r=await call({kind:"equity"});assert.equal(r.data.points.length,2);assert.equal(r.data.points[0].equity,123500);assert.equal(r.data.points[1].equity,0);
});

