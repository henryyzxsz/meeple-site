// Read-only public history for the PAPER account. Never uses the live trading host.
const crypto = require("node:crypto");
const PAPER = "https://paper-api.alpaca.markets";
const PAGE_SIZE = 100;
const memo = new Map();
const round = n => n != null && Number.isFinite(Number(n)) ? Math.round(Number(n) / 100) * 100 : null;
const dateParts = value => {
  const d = new Date(value);
  if (!value || !Number.isFinite(d.getTime())) return {date:null, hour:null};
  const parts = new Intl.DateTimeFormat("en-CA", {timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"}).formatToParts(d);
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return {date:p.year+"-"+p.month+"-"+p.day, hour:Number(p.hour)};
};
function cleanTrade(row) {
  const raw = typeof row.symbol === "string" ? row.symbol : "";
  const occ = /^([A-Z]{1,6})\d{6}([CP])\d{8}$/.exec(raw);
  const symbol = occ ? occ[1] : /^[A-Z0-9./-]{1,15}$/.test(raw) ? raw : null;
  const qty = Number(row.qty);
  return { ...dateParts(row.transaction_time), symbol,
    kind:occ ? (occ[2] === "C" ? "call" : "put") : "other",
    side:["buy","sell","sell_short","buy_to_cover"].includes(row.side) ? row.side : null,
    size:Number.isFinite(qty) && qty > 0 ? qty <= 2 ? "1-2" : qty <= 9 ? "3-9" : "10+" : null
  };
}
// The browser's pagination token is authenticated and encrypted; brokerage IDs never leave this route.
function tokenKey(secret) { return crypto.createHash("sha256").update("meeple-paper-history:"+secret).digest(); }
function seal(value, secret) {
  const iv=crypto.randomBytes(12), cipher=crypto.createCipheriv("aes-256-gcm", tokenKey(secret), iv);
  const payload=Buffer.concat([cipher.update(JSON.stringify({value,expires:Date.now()+86400000})),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),payload]).toString("base64url");
}
function unseal(token, secret) {
  if (!/^[A-Za-z0-9_-]{1,2048}$/.test(token)) throw Error("cursor");
  const b=Buffer.from(token,"base64url"), cipher=crypto.createDecipheriv("aes-256-gcm",tokenKey(secret),b.subarray(0,12));
  cipher.setAuthTag(b.subarray(12,28));
  const data=JSON.parse(Buffer.concat([cipher.update(b.subarray(28)),cipher.final()]).toString());
  if (data.expires<Date.now() || typeof data.value!=="string" || data.value.length>500) throw Error("cursor");
  return data.value;
}
async function upstream(path, key, secret) {
  const r=await fetch(PAPER+path, {headers:{"APCA-API-KEY-ID":key,"APCA-API-SECRET-KEY":secret,accept:"application/json"},signal:AbortSignal.timeout(10000)});
  if (!r.ok) { const e=Error("upstream"); e.status=r.status; throw e; }
  return r.json();
}
async function handler(req,res) {
  res.setHeader("Content-Type","application/json; charset=utf-8");
  res.setHeader("Cache-Control","no-store");
  if (!["GET","HEAD"].includes(req.method)) { res.setHeader("Allow","GET, HEAD"); return res.status(405).json({error:"GET only"}); }
  const key=process.env.APCA_API_KEY_ID,secret=process.env.APCA_API_SECRET_KEY;
  if (!key||!secret) return res.status(503).json({error:"paper_history_not_connected"});
  const q=req.query||{},kind=q.kind||"trades",period=q.period||"1M";
  if (!["trades","equity"].includes(kind) || !["1W","1M","3M","1A"].includes(period) || (q.cursor && typeof q.cursor!=="string")) return res.status(400).json({error:"invalid_query"});
  let cursor="";
  try { if(q.cursor) cursor=unseal(q.cursor,secret); } catch { return res.status(400).json({error:"invalid_cursor"}); }
  const cacheKey=kind+":"+period+":"+cursor+":"+crypto.createHash("sha256").update(key).digest("hex");
  const cached=memo.get(cacheKey);
  if(cached && Date.now()-cached.at<60000) return res.status(200).json(cached.data);
  try {
    let data;
    if(kind==="trades") {
      const params=new URLSearchParams({direction:"desc",page_size:String(PAGE_SIZE)});
      if(cursor) params.set("page_token",cursor);
      const rows=await upstream("/v2/account/activities/FILL?"+params,key,secret);
      if(!Array.isArray(rows)) throw Error("invalid_history");
      data={paper:true,source:"alpaca-paper",generated_at:new Date().toISOString(),
        trades:rows.filter(r=>r && r.activity_type==="FILL").map(cleanTrade),
        next_cursor:rows.length===PAGE_SIZE && typeof rows.at(-1)?.id==="string" ? seal(rows.at(-1).id,secret) : null};
    } else {
      const raw=await upstream("/v2/account/portfolio/history?"+new URLSearchParams({period,timeframe:"1D"}),key,secret);
      if(!Array.isArray(raw.timestamp)||!Array.isArray(raw.equity)) throw Error("invalid_history");
      const points=raw.timestamp.flatMap((time,i)=>{
        const equity=round(raw.equity[i]), pnl=round(raw.profit_loss?.[i]);
        return Number.isFinite(time) && equity!==null ? [{date:dateParts(time*1000).date,equity,pnl}] : [];
      });
      data={paper:true,source:"alpaca-paper",generated_at:new Date().toISOString(),period,points};
    }
    if(memo.size>=100) memo.delete(memo.keys().next().value);
    memo.set(cacheKey,{at:Date.now(),data});
    return res.status(200).json(data);
  } catch(e) {
    return res.status(503).json({error:[401,403].includes(e.status)?"paper_history_not_connected":"paper_history_unavailable"});
  }
}
module.exports=handler;
module.exports.cleanTrade=cleanTrade;
module.exports.seal=seal;
module.exports.unseal=unseal;
module.exports.memo=memo;

