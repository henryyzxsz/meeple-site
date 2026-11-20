"use client";
import {useEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import type {Session as AuthSession} from '../ui-build/node_modules/@supabase/supabase-js';
import MeepleDemo from './MeepleChallenge';
import {OwnerPanel,SavedHistory} from './AccountControls';
import PlayChart,{type Mark} from './PlayChart';
import {closedTrades,openBook,series,viewsAt,leanOf,remember,type Bar,type Closed,type View} from './indicators';
import {PlanStep,PlanCard,PlanReview,levelLines,EMPTY_PLAN,type Plan} from './PlanSession';
import {supabase,gameRequest,command,timeET,type Run,type Setup,type Review,type Summary,type Fill,type Contract} from './meeple-client';
const USD=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}),money=(v:number)=>USD.format(v);
const signed=(v:number)=>`${v>=0?'+':'−'}${money(Math.abs(v))}`;
const pct=(v:number)=>`${v>=0?'+':''}${v.toFixed(2)}%`;
const tone=(v:number)=>v>0?'up':v<0?'down':'flat';
const errorText=(e:unknown)=>e instanceof Error?e.message:'Something went wrong. Please try again.';
const INDEXES:[string,string][]=[['SPY','S&P 500 fund'],['QQQ','Nasdaq-100 fund'],['IWM','Russell 2000 fund']];
const SHORT_DATE=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}),LONG_DATE=new Intl.DateTimeFormat('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const shortDate=remember((d:string)=>{const t=new Date(d+'T12:00:00Z');return isNaN(+t)?d:SHORT_DATE.format(t)});
const longDate=remember((d:string)=>{const t=new Date(d+'T12:00:00Z');return isNaN(+t)?d:LONG_DATE.format(t)});
// Option symbols look like SPY261103C00753000: underlying, expiry, C or P, strike × 1000.
function describe(symbol:string,contracts:Contract[]){
 const c=contracts.find(x=>x.symbol===symbol);
 if(c)return `${c.type==='call'?'Call':'Put'} $${c.strike} · ${shortDate(c.expiry)}`;
 const m=symbol.match(/^[A-Z]+(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/);
 return m?`${m[4]==='C'?'Call':'Put'} $${+m[5]/1000} · ${shortDate(`20${m[1]}-${m[2]}-${m[3]}`)}`:symbol;
}
const quoteNote=(c:Contract,minimumPremium=0)=>!c.quote?'No quote':c.quote.tradable===false?'Stale':c.quote.ask<minimumPremium?'Below $0.50 minimum':'';
const NO_BARS:Bar[]=[];
const parts=(symbol:string)=>{const m=symbol.match(/^([A-Z]+)(\d{6})([CP])(\d{8})$/);return m?{root:m[1],expiry:m[2],kind:m[3],strike:+m[4]/1000}:null};
type Leg={contract:string;side:'buy'|'sell';quantity:number};

// The server's collateral rule: a short needs cash behind it unless a long of the same index, expiry and type covers it.
function collateral(positions:Record<string,number>){
 let total=0;const longs=new Map(Object.entries(positions).filter(([,q])=>q>0));
 for(const [symbol,q] of Object.entries(positions)){if(q>=0)continue;const s=parts(symbol);if(!s)continue;let open=-q;
  for(const [l,lq] of longs){if(!open)break;const p=parts(l);if(!p||lq<=0||p.root!==s.root||p.expiry!==s.expiry||p.kind!==s.kind)continue;const c=Math.min(open,lq);total+=Math.abs(s.strike-p.strike)*100*c;longs.set(l,lq-c);open-=c}
  if(open){if(s.kind==='C')return Infinity;total+=s.strike*100*open}}
 return total;
}
/** The most contracts the cash covers under the server's rules. Prices carry a 2% cushion, since the quote can move before the order fills. */
function maxQuantity(cash:number,positions:Record<string,number>,legs:{contract:string;side:'buy'|'sell';price:number}[]){
 const fits=(q:number)=>{const next={...positions};let left=cash;for(const l of legs){const d=l.side==='buy'?q:-q;next[l.contract]=(next[l.contract]??0)+d;left-=d*l.price*(l.side==='buy'?1.02:.98)*100}return left>=collateral(next)};
 if(!legs.length||!fits(1))return 0;let lo=1,hi=2;while(hi<100000&&fits(hi)){lo=hi;hi*=2}
 while(hi-lo>1){const mid=Math.floor((lo+hi)/2);if(fits(mid))lo=mid;else hi=mid}
 return lo;
}

interface Holding {key:string;title:string;detail:string;legs:Leg[];pnl:number|null;pct:number|null;ready:boolean}
/** Open positions as the player closes them: a short paired with a long of the same type and expiry is a spread, closed in one order.
 * Profit is from the average fill price to the current bid (longs) or ask (shorts). Spreads and shorts come first, so Close all never leaves a short uncovered. */
function holdings(run:Run):Holding[]{
 const pos=Object.entries(run.player.positions).filter(([,q])=>q!==0),book=openBook(run.player.trades),used=new Set<string>(),out:Holding[]=[];
 const quote=(s:string)=>run.contracts.find(c=>c.symbol===s)?.quote??null;
 const leg=(s:string,q:number)=>{const k=quote(s),b=book[s];return {ready:!!k&&k.tradable!==false,price:k?(q>0?k.bid:k.ask):null,pnl:k&&b?(q>0?k.bid-b.avg:b.avg-k.ask)*Math.abs(q)*100:null,cost:b?b.avg*q*100:0}};
 const add=(key:string,title:string,detail:string,list:[string,number][])=>{const ls=list.map(([s,q])=>leg(s,q)),pnl=ls.every(l=>l.pnl!=null)?ls.reduce((a,l)=>a+l.pnl!,0):null,cost=Math.abs(ls.reduce((a,l)=>a+l.cost,0));
  out.push({key,title,detail,legs:list.map(([s,q])=>({contract:s,side:q>0?'sell':'buy',quantity:Math.abs(q)})),pnl,pct:pnl!=null&&cost>=1?pnl/cost*100:null,ready:ls.every(l=>l.ready)})};
 for(const [s,q] of pos){if(q>=0)continue;const a=parts(s),pair=pos.find(([x,lq])=>{const b=parts(x);return lq===-q&&!used.has(x)&&!!a&&!!b&&b.kind===a.kind&&b.expiry===a.expiry&&b.strike!==a.strike});
  if(!pair||!a)continue;used.add(s);used.add(pair[0]);const b=parts(pair[0])!,kind=a.kind==='C'?'Call':'Put';
  add(s+pair[0],`${pair[1]} × ${kind} spread $${b.strike} / $${a.strike}`,`Long $${b.strike}, short $${a.strike} · ${shortDate(`20${a.expiry.slice(0,2)}-${a.expiry.slice(2,4)}-${a.expiry.slice(4)}`)}`,[[pair[0],pair[1]],[s,q]])}
 for(const [s,q] of [...pos].sort((a,b)=>a[1]-b[1])){if(used.has(s))continue;const l=leg(s,q);add(s,`${q>0?'Long':'Short'} ${Math.abs(q)} × ${describe(s,run.contracts)}`,l.price==null?'No current quote':`${q>0?'Bid':'Ask'} ${money(l.price)}${l.ready?'':' · stale'}`,[[s,q]])}
 return out;
}
function OpenPositions({run,blocked,onClose}:{run:Run;blocked:boolean;onClose:(list:Holding[])=>void}){
 const list=holdings(run),total=list.reduce((a,h)=>a+(h.pnl??0),0);
 return <section className="pl-card pl-open" aria-labelledby="pl-open-title"><div className="pl-open-head"><h2 id="pl-open-title">Open positions</h2>{list.length?<span className={`pl-open-total pl-${tone(total)}`}>{signed(total)} <small>if closed now</small></span>:null}{list.length>1?<button type="button" className="pl-btn pl-btn-soft pl-btn-small" disabled={blocked||list.some(h=>!h.ready)} onClick={()=>onClose(list)}>Close all</button>:null}</div>
  {list.length?<ul className="pl-open-list">{list.map(h=><li key={h.key}><div><b>{h.title}</b><small>{h.detail}</small></div><div className="pl-pnl">{h.pnl!=null?<><b className={`pl-${tone(h.pnl)}`}>{signed(h.pnl)}</b>{h.pct!=null?<span className={`pl-pct pl-pct-${tone(h.pnl)}`}>{pct(h.pct)}</span>:null}</>:null}</div><button type="button" className="pl-btn pl-btn-close" disabled={blocked||!h.ready} title={h.ready?'Close at the current price':'This contract has no fresh price right now'} onClick={()=>onClose([h])}>Close</button></li>)}</ul>
  :<p className="pl-empty">No open positions. When you buy, it shows up here with a Close button.</p>}
 </section>;
}

function TradeTable({trades,contracts,label}:{trades:Fill[];contracts:Contract[];label:string}){
 if(!trades.length)return <p className="pl-empty">No trades in this session.</p>;
 return <div className="pl-table" role="region" aria-label={label} tabIndex={0}><table><thead><tr><th>Time (ET)</th><th>Contract</th><th>Action</th><th>Fill</th></tr></thead><tbody>{trades.map((t,i)=><tr key={i}><td>{timeET(t.time)}</td><td>{describe(t.contract,contracts)}</td><td><span className={`pl-side pl-${t.side}`}>{t.side==='buy'?'Buy':'Sell'} {t.quantity}</span>{t.automatic?<small> · {t.exitReason||'closed at session end'}</small>:null}</td><td>{money(t.price)}</td></tr>)}</tbody></table></div>;
}
/** Chart markers for one side's fills. A sell that closed something carries its percent result. */
function marksFor(fills:Fill[],who:'you'|'meeple',contracts:Contract[]):Mark[]{
 const closed=closedTrades(fills),name=who==='you'?'You':'Meeple';
 return fills.map(f=>{const c=closed.filter(x=>x.contract===f.contract&&x.closed===f.time),cost=c.reduce((a,x)=>a+x.entry*x.quantity*100,0),pnl=c.reduce((a,x)=>a+x.pnl,0),result=c.length&&cost?pnl/cost*100:undefined;
  return {time:f.time,side:f.side,who,result,title:`${name}: ${f.side==='buy'?'bought':'sold'} ${f.quantity} × ${describe(f.contract,contracts)} at ${money(f.price)}, ${timeET(f.time)} ET${result!==undefined?` · ${signed(pnl)} (${pct(result)})`:''}`}});
}
const held=(c:Closed)=>{const m=Math.round((c.closed-c.opened)/60000);return m<1?'under a minute':`${m} minute${m===1?'':'s'}`};
/** Finished round trips with money and percent made, worked out from the server's fill prices. */
function ClosedList({fills,contracts,empty}:{fills:Fill[];contracts:Contract[];empty:string}){
 const closed=closedTrades(fills);
 if(!closed.length)return <p className="pl-empty">{empty}</p>;
 const total=closed.reduce((a,c)=>a+c.pnl,0);
 return <div className="pl-closed"><div className="pl-closed-total"><span>Realized profit / loss</span><b className={`pl-${tone(total)}`}>{signed(total)}</b></div>
  <ul>{closed.map((c,i)=><li key={i}><div><b>{c.long?'':'Short '}{c.quantity} × {describe(c.contract,contracts)}</b><small>{c.long?'Bought':'Sold'} {timeET(c.opened)} at {money(c.entry)} → {c.long?'sold':'bought back'} {timeET(c.closed)} at {money(c.exit)}{c.automatic?' · automatic close':''}</small></div><div className="pl-pnl"><b className={`pl-${tone(c.pnl)}`}>{signed(c.pnl)}</b><span className={`pl-pct pl-pct-${tone(c.pnl)}`}>{pct(c.pct)}</span></div></li>)}</ul></div>;
}
const LEAN_ICON={up:'▲',down:'▼',neutral:'●',off:'–'},LEAN_WORD={up:'leans up',down:'leans down',neutral:'no lean',off:'sitting out'};
/** Meeple's six angles on the chart, one line each, with an at-a-glance meter. */
function SixViews({views,title,note}:{views:View[];title:string;note?:string}){
 const l=leanOf(views);
 return <div className="pl-six"><div className="pl-six-head"><h3>{title}</h3><span className={`pl-lean pl-lean-${l.lean}`}>{l.lean==='up'?'Leaning up':l.lean==='down'?'Leaning down':'No clear lean'} · {l.up} up, {l.down} down</span></div>
  <div className="pl-meter" aria-hidden="true">{views.map(v=><i key={v.name} className={`pl-m-${v.lean}`}/>)}</div>
  {note?<p className="pl-note pl-six-note">{note}</p>:null}
  <ul className="pl-views">{views.map(v=><li key={v.name} className={`pl-view pl-vw-${v.lean}`}><span className="pl-view-icon" aria-hidden="true">{LEAN_ICON[v.lean]}</span><div><b>{v.name} <small>{v.job}</small><span className="pl-sr"> {LEAN_WORD[v.lean]}</span></b><p>{v.text}</p></div></li>)}</ul></div>;
}
// Brain lines usually start with what kind of moment they are ("Entry: …", "Skipped: …").
function thought(text:string){const m=text.match(/^([A-Za-z][A-Za-z ]{0,18}):\s*([\s\S]*)$/),head=m?m[1]:'',kind=/^entr/i.test(head)?'entry':/^exit/i.test(head)?'exit':/^skip/i.test(head)?'skip':/^(wait|hold|watch)/i.test(head)?'wait':'';const body=kind&&m?m[2]:text;return {kind:kind||'note',tag:kind?{entry:'Entry',exit:'Exit',skip:'Skipped',wait:'Watching'}[kind]:'Note',body:body.charAt(0).toUpperCase()+body.slice(1)}}
function Thoughts({items,label}:{items:{time:number;text:string}[];label:string}){
 return <ol className="pl-tlist" aria-label={label}>{items.map((t,i)=>{const x=thought(t.text);return <li key={i} className={`pl-t-${x.kind}`}><time>{timeET(t.time)}</time><span className="pl-ttag">{x.tag}</span><p>{x.body}</p></li>})}</ol>;
}
/** The reveal: each Meeple trade with why it bought, what its six views saw, what it thought while holding, and how it ended. */
function MeepleStory({run,review,pick,onPick}:{run:Run;review:Review;pick:number;onPick:(i:number)=>void}){
 const trips=useMemo(()=>closedTrades(review.meepleTrades),[review]),s=useMemo(()=>series(run.candles),[run.candles]);
 const thoughts=run.brain.thoughts;
 if(!trips.length)return <div className="pl-story"><h3>How Meeple traded</h3><p className="pl-story-lead">Meeple stayed in cash. No entry passed all of its checks during this window. Here is what it was thinking as the minutes went by.</p>{thoughts.length?<Thoughts items={thoughts} label="Meeple’s thoughts during the session"/>:null}</div>;
 const t=trips[Math.min(pick,trips.length-1)],nth=trips.slice(0,pick).filter(x=>x.contract===t.contract).length,reasons=review.meepleReview.filter(r=>r.contract===t.contract),why=reasons.find(r=>r.entryTime===t.opened)?.entryReason??thoughts.find(x=>x.time===t.opened&&/^Entry:/.test(x.text))?.text;
 let at=0;run.candles.forEach((b,i)=>{if(b.time<=t.opened)at=i});
 const during=thoughts.filter(x=>x.time>=t.opened-5*60000&&x.time<=t.closed);
 return <div className="pl-story"><h3>How Meeple traded</h3><p className="pl-story-lead">Pick a trade to see why Meeple took it, what it watched while holding, and how it ended. The chart highlights the trade.</p>
  {trips.length>1?<div className="pl-trips" role="group" aria-label="Choose a Meeple trade">{trips.map((x,i)=><button key={i} type="button" aria-pressed={i===pick} onClick={()=>onPick(i)}><span>Trade {i+1} · {timeET(x.opened)}</span><b className={`pl-${tone(x.pnl)}`}>{signed(x.pnl)}</b></button>)}</div>:null}
  <div className="pl-steps" key={pick}>
   <section className="pl-step"><time>{timeET(t.opened)}</time><div><span className="pl-ttag pl-t-entry">{t.long?'Bought':'Sold to open'}</span><h4>{t.long?'Bought':'Sold'} {t.quantity} × {describe(t.contract,run.contracts)} at {money(t.entry)}</h4>{why?<p><b>Why:</b> {why}</p>:null}</div></section>
   <SixViews views={viewsAt(run.candles,s,at,run.index)} title="What its six views saw at entry" note="Chart context at entry. Meeple’s own notes explain the setup it actually used."/>
   {during.length?<div className="pl-during"><h4>What it was thinking</h4><Thoughts items={during} label="Meeple’s thoughts around this trade"/></div>:null}
   <section className="pl-step pl-step-end"><time>{timeET(t.closed)}</time><div><span className={`pl-ttag pl-t-${t.pnl>=0?'win':'loss'}`}>{t.long?'Sold':'Bought back'}</span><h4>{t.long?'Sold':'Bought back'} at {money(t.exit)} · <span className={`pl-${tone(t.pnl)}`}>{signed(t.pnl)} ({pct(t.pct)})</span></h4><p>Held for {held(t)}.{t.automatic?' It was still open when the window ended, so it closed automatically.':''}</p></div></section>
  </div>
 </div>;
}

function DailyResults({summary}:{summary:Summary|null}){
 if(!summary)return <section className="pl-card pl-daily" aria-busy="true"><p className="pl-eyebrow">Today</p><h2>Your daily results</h2><p className="pl-empty">Loading your results…</p></section>;
 const unlocked=new Set(summary.unlockedIndexes),life=summary.lifetime;
 return <section className="pl-card pl-daily" aria-labelledby="pl-daily-title"><p className="pl-eyebrow">Today · {longDate(summary.day)} · Eastern</p><h2 id="pl-daily-title">Your daily results</h2>
  <div className="pl-daycards">{INDEXES.map(([sym,name])=>{const r=summary.today.find(t=>t.index_symbol===sym);const won=r?r.player_return>r.meeple_return:false,tie=r?r.player_return===r.meeple_return:false;return <article key={sym} className={`pl-daycard${r?' pl-played':''}`}><header><b>{sym}</b><small>{name}</small></header>{r?<><div className="pl-dayvs"><span>You <b className={`pl-${tone(r.player_return)}`}>{pct(r.player_return)}</b></span><span>Meeple <b className={`pl-${tone(r.meeple_return)}`}>{pct(r.meeple_return)}</b></span></div><p className="pl-dayline">{won?'You beat Meeple':tie?'A tie':'Meeple won'}</p></>:<p className="pl-dayline pl-muted">Not played yet</p>}{unlocked.has(sym)?<span className="pl-unlock">Unlocked until midnight ET</span>:null}</article>})}</div>
  <p className="pl-note">Your first completed session for each index is saved here. Later runs are practice and never replace it, and finishing early doesn’t use it up. Beat Meeple to unlock that index until midnight Eastern.</p>
  <details className="pl-life"><summary>Lifetime tracker</summary><dl><div><dt>Saved sessions</dt><dd>{life.games}</dd></div><div><dt>Wins</dt><dd>{life.wins}</dd></div><div><dt>Losses</dt><dd>{life.losses}</dd></div><div><dt>Ties</dt><dd>{life.ties}</dd></div><div><dt>Average return</dt><dd>{pct(life.meanReturn)}</dd></div></dl></details>
 </section>;
}

function Seg<T extends string|number>({label,value,options,onChange,disabled}:{label:string;value:T;options:[T,string][];onChange:(v:T)=>void;disabled?:boolean}){
 return <div className="pl-field"><span className="pl-label" id={`pl-${label.replace(/\W+/g,'-')}`}>{label}</span><div className="pl-seg" role="radiogroup" aria-labelledby={`pl-${label.replace(/\W+/g,'-')}`}>{options.map(([v,text])=><button key={String(v)} type="button" role="radio" aria-checked={v===value} disabled={disabled} onClick={()=>onChange(v)}>{text}</button>)}</div></div>;
}

/** How far a strike sits from the index price, in plain words. */
const away=(strike:number,spot:number)=>{const d=strike-spot;return Math.abs(d)<.5?'at the price':`${Math.abs(d).toFixed(2)} ${d>0?'above':'below'}`};
/** Small line icons, drawn here so the page loads nothing extra. */
const ICONS={up:'M7 17 17 7M8 7h9v9',down:'M7 7l10 10M17 8v9H8',bulb:'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V16h8v-1.3A7 7 0 0 0 12 2z',clock:'M12 7v5l3 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',wallet:'M3 7h15a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 7l12-4v4M16 14h1',shield:'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'} as const;
function Icon({name}:{name:keyof typeof ICONS}){return <svg className="pl-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]}/></svg>}

function ContractRows({name,legend,contracts,value,onPick,price,minimumPremium=0,spot,nearest}:{name:string;legend:string;contracts:Contract[];value:string;onPick:(s:string)=>void;price:'ask'|'bid';minimumPremium?:number;spot?:number;nearest?:string}){
 return <fieldset className="pl-contracts"><legend>{legend}</legend><div className="pl-rowhead" aria-hidden="true"><span>Strike</span><span>Expiry</span><span>Bid</span><span>Ask</span></div>
  {contracts.length?contracts.map(c=>{const note=quoteNote(c,minimumPremium);return <label key={c.symbol} className={`pl-row${note?' pl-off':''}${c.symbol===value?' pl-on':''}`}><input type="radio" name={name} value={c.symbol} checked={c.symbol===value} disabled={!!note} onChange={()=>onPick(c.symbol)}/><span className="pl-strike">${c.strike}{c.symbol===nearest?<em className="pl-near">nearest</em>:null}{spot!=null?<small>{away(c.strike,spot)}</small>:null}</span><span>{shortDate(c.expiry)}{c.quote?.estimated?<small> · estimated</small>:null}</span>{note?<em className="pl-flag" title="Can’t be traded right now">{note==='Stale'?'Stale quote':note==='No quote'?'No quote':note}</em>:<><span className={price==='bid'?'pl-use':''}>{money(c.quote!.bid)}</span><span className={price==='ask'?'pl-use':''}>{money(c.quote!.ask)}</span></>}</label>}):<p className="pl-empty">No contracts available right now.</p>}
 </fieldset>;
}

function AccountGame({session}:{session:AuthSession}){
 const [pricingMode,setPricingMode]=useState('historical'),[stopLoss,setStopLoss]=useState(''),[takeProfit,setTakeProfit]=useState('');
 const [index,setIndex]=useState('SPY'),[setup,setSetup]=useState<Setup|null>(null),[startIndex,setStartIndex]=useState(0),[duration,setDuration]=useState(60),[speed,setSpeed]=useState(60);
 const [run,setRun]=useState<Run|null>(null),[review,setReview]=useState<Review|null>(null),[summary,setSummary]=useState<Summary|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [kind,setKind]=useState('call'),[contract,setContract]=useState(''),[short,setShort]=useState(''),[spread,setSpread]=useState(false),[quantity,setQuantity]=useState(1),[showBrain,setShowBrain]=useState(true);
 // Step 2 of 3: the day so far and the player's plan, before the server clock starts.
 const [phase,setPhase]=useState<'choose'|'plan'>('choose'),[plan,setPlan]=useState<Plan>(EMPTY_PLAN),[played,setPlayed]=useState<Plan|null>(null),[preview,setPreview]=useState<Bar[]|null>(null),[previewNote,setPreviewNote]=useState(''),[early,setEarly]=useState<{key:string;bars:Bar[];source:string}>({key:'',bars:NO_BARS,source:''}),planFor=useRef('');
 const [toast,setToast]=useState<{id:number;text:string;tone:string}|null>(null),[pick,setPick]=useState(0),[show,setShow]=useState<'both'|'meeple'|'you'>('both');
 const actionBusy=useRef(false),lock=useRef(false),runRef=useRef<Run|null>(null),mounted=useRef(true),pending=useRef<Record<string,unknown>|null>(null),setupRef=useRef<HTMLElement>(null),compareRef=useRef<HTMLElement>(null),brainRef=useRef<HTMLDivElement>(null),seenFills=useRef({id:'',count:0});
 // A short notice for every new fill. Sells that close something show the money and percent made.
 useEffect(()=>{if(!run)return;const fills=run.player.trades,was=seenFills.current;seenFills.current={id:run.id,count:fills.length};if(was.id!==run.id||fills.length<=was.count)return;
  const fresh=fills.slice(was.count),closed=closedTrades(fills).filter(c=>fresh.some(f=>f.contract===c.contract&&f.time===c.closed));
  if(closed.length){const pnl=closed.reduce((a,c)=>a+c.pnl,0),cost=closed.reduce((a,c)=>a+c.entry*c.quantity*100,0),c=closed[0];setToast({id:Date.now(),tone:tone(pnl),text:`${c.automatic?'Closed':c.long?'Sold':'Bought back'} ${closed.length>1?`${closed.length} legs`:`${c.quantity} × ${describe(c.contract,run.contracts)}`}${c.automatic?' automatically':''} · ${signed(pnl)} (${pct(cost?pnl/cost*100:0)})`})}
  else setToast({id:Date.now(),tone:'you',text:fresh.map(f=>`${f.side==='buy'?'Bought':'Sold'} ${f.quantity} × ${describe(f.contract,run.contracts)} at ${money(f.price)}`).join(' · ')});
 },[run]);
 // The page asks the server once a second, so new candles land in uneven bursts. The live chart takes them one at a time at
 // the session's own pace instead. At 2 and 5 a second it keeps a small buffer (under half a second) so a slow reply doesn't
 // stall it: it eases off a little when the buffer runs low and speeds up a little when it grows. If it falls a few seconds behind (say the tab was hidden), it catches up at once.
 const [paced,setPaced]=useState({id:'',count:0}),released=useRef(0);
 useEffect(()=>{
  if(!run)return;const total=run.candles.length,perSec=run.speed/60,queue=total-paced.count,hold=perSec>1?Math.floor(perSec/2):0;
  if(paced.id!==run.id||run.status!=='active'||queue<0||queue>Math.max(4,perSec*3)){if(paced.id!==run.id||paced.count!==total)setPaced({id:run.id,count:total});return}
  if(queue<=hold)return;
  const step=1000/perSec*(perSec===1?.9:queue>hold+perSec?.8:queue<=hold+1?1.2:1);
  const t=window.setTimeout(()=>{released.current=performance.now();setPaced(p=>({id:p.id,count:p.count+1}))},Math.max(0,released.current+step-performance.now()));
  return()=>window.clearTimeout(t);
 },[run,paced]);
 const liveBars=useMemo(()=>!run?NO_BARS:paced.id===run.id&&paced.count<run.candles.length?run.candles.slice(0,Math.max(run.startIndex+1,paced.count)):run.candles,[run,paced]);
 useEffect(()=>{if(!toast)return;const t=window.setTimeout(()=>setToast(null),5000);return()=>window.clearTimeout(t)},[toast]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 async function refreshSummary(){const {data,error}=await supabase.rpc('meeple_my_summary');if(!error&&mounted.current)setSummary(data as Summary)}
 useEffect(()=>{void refreshSummary()},[]);
 useEffect(()=>{let active=true;setSetup(null);gameRequest<Setup>({action:'setup',index}).then(s=>{if(active){setSetup(s);setStartIndex(s.startTimes[0]?.index??0);setError('')}}).catch(e=>{if(active)setError(errorText(e))});return()=>{active=false}},[index]);
 function accept(next:Run){if(!mounted.current)return;if(next.redirect){window.location.assign('/404');return}const ended=runRef.current?.status==='active'&&next.status==='finished';runRef.current=next;setRun(next);if(ended)setError('');if(next.status==='finished')void refreshSummary()}
 useEffect(()=>{
  if(!run||run.status!=='active')return;
  let stopped=false;
  async function poll(){if(stopped||lock.current||actionBusy.current)return;lock.current=true;try{const next=await gameRequest<Run>({action:'state',gameId:run!.id});if(!stopped)accept(next)}catch(e){if(!stopped)setError(errorText(e))}finally{lock.current=false}}
  const timer=window.setInterval(poll,1000);
  const focus=()=>{if(!document.hidden)void poll()};document.addEventListener('visibilitychange',focus);
  return()=>{stopped=true;clearInterval(timer);document.removeEventListener('visibilitychange',focus)};
 },[run?.id,run?.status]);
 // A refresh or navigation leaves no resumable progress. This best-effort request
 // only abandons; server time/idle expiry still applies if the browser drops it.
 useEffect(()=>{const leave=()=>{const r=runRef.current;if(r?.status==='active')void fetch('https://eiakzdguykdioacednlz.supabase.co/functions/v1/game',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json',apikey:'sb_publishable_PVohzqW-EsUDI-kZv9DcPQ_J1_vE5Id',Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action:'abandon',gameId:r.id,requestId:command()})}).catch(()=>{})};window.addEventListener('pagehide',leave);return()=>{window.removeEventListener('pagehide',leave);leave()}},[session.user.id]);
 // While a run is live, the browser asks before leaving, because leaving resets it.
 useEffect(()=>{if(run?.status!=='active')return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[run?.status]);
 useEffect(()=>{const el=brainRef.current;if(el)el.scrollTop=el.scrollHeight},[run?.brain.thoughts.length,showBrain]);
 async function claimAction(){if(actionBusy.current)return false;actionBusy.current=true;setBusy(true);while(lock.current)await new Promise(resolve=>window.setTimeout(resolve,20));if(!mounted.current){actionBusy.current=false;return false}lock.current=true;return true}
 async function mutate(payload:Record<string,unknown>){
  if(!await claimAction())return false;setError('');
  const request=pending.current??{...payload,requestId:command()};pending.current=request;let ok=false;
  try{const next=await gameRequest<Run>(request);pending.current=null;accept(next);setReview(null);ok=true}catch(e){setError(errorText(e));if(!errorText(e).startsWith('Connection interrupted'))pending.current=null}finally{lock.current=false;actionBusy.current=false;setBusy(false)}
  return ok;
 }
 // One order per position, spreads as both legs together. Stops at the first refusal.
 async function closePositions(list:Holding[]){if(!run)return;for(const h of list){if(runRef.current?.status!=='active'||!await mutate({action:'order',gameId:run.id,legs:h.legs}))break}}
 async function compare(){if(!run||!await claimAction())return;setError('');try{setReview(await gameRequest<Review>({action:'comparison',gameId:run.id}));setPick(0);setShow('both');window.setTimeout(()=>compareRef.current?.scrollIntoView({behavior:'smooth',block:'start'}),60)}catch(e){setError(errorText(e))}finally{lock.current=false;actionBusy.current=false;setBusy(false)}}
 const available=run?.contracts.filter(c=>c.type===kind)??[];
 const usable=available.filter(c=>!quoteNote(c,spread?0:0.5));
 // The contract nearest the index price is marked, and picked first, since it's the plainest place to start.
 const spot=liveBars.at(-1)?.close,nearest=spot==null?undefined:[...usable].sort((a,b)=>Math.abs(a.strike-spot)-Math.abs(b.strike-spot))[0]?.symbol;
 useEffect(()=>{if(run?.status==='active'&&!contract&&nearest)setContract(nearest)},[run?.status,contract,nearest]);
 const chosen=usable.find(c=>c.symbol===contract)??usable[0];
 const shortChoices=usable.filter(c=>c.symbol!==chosen?.symbol&&(!chosen?.quote||!c.quote||chosen.quote.ask-c.quote.bid<=0||chosen.quote.ask-c.quote.bid>=0.5));
 const shortChosen=shortChoices.find(c=>c.symbol===short)??shortChoices[0];
 const running=run?.status==='active',finished=run?.status==='finished';
 const times=setup?.startTimes.filter(t=>t.time+duration*60000<=(setup.startTimes.at(-1)?.time??0)+60*60000)??[];
 const selectedTime=times.find(t=>t.index===startIndex)??times[0];
 const blocked=busy||!!pending.current;
 const canOrder=!!chosen&&(!spread||!!shortChosen);
 // A rough guide from the quotes on screen. The server prices every fill, and only its numbers move your account.
 const estimate=chosen?.quote?(chosen.quote.ask-(spread&&shortChosen?.quote?shortChosen.quote.bid:0))*quantity*100:null;
 const most=run&&canOrder&&chosen?.quote?maxQuantity(run.player.cash,run.player.positions,[{contract:chosen.symbol,side:'buy',price:chosen.quote.ask},...(spread&&shortChosen?.quote?[{contract:shortChosen.symbol,side:'sell' as const,price:shortChosen.quote.bid}]:[])]):0;
 const elapsed=run?Math.min(run.durationMinutes,Math.max(0,Math.round((run.candles.at(-1)!.time-run.candles[run.startIndex].time)/60000))):0;
 const playerReturn=run?(run.player.equity/10000-1)*100:0;
 const verdict=review?(review.result.playerReturn>review.result.meepleReturn?'win':review.result.playerReturn===review.result.meepleReturn?'tie':'lose'):'';
 const playAgain=()=>setupRef.current?.scrollIntoView({behavior:'smooth',block:'start'});
 // Starting brings the account strip up under the site menu, so the chart, the ticket and its Buy button share one screen.
 const scoreRef=useRef<HTMLElement>(null),stageRef=useRef<HTMLDivElement>(null),[scoreH,setScoreH]=useState(0);
 // Measured from the chart area, since the strip itself is sticky and may already be stuck where the page was scrolled.
 useEffect(()=>{if(!running)return;setPhase('choose');
  const id=window.requestAnimationFrame(()=>{const s=scoreRef.current,st=stageRef.current;if(!s||!st)return;const nav=document.querySelector('.site-nav,body>header,.x-top,body>.top')?.getBoundingClientRect().height??0;
   window.scrollTo({top:Math.max(0,st.getBoundingClientRect().top+window.scrollY-nav-6-s.offsetHeight-(parseFloat(getComputedStyle(s).marginBottom)||0)),behavior:'smooth'})});
  return()=>window.cancelAnimationFrame(id)},[running]);
 // The trade panel sticks just below the account strip, so it needs the strip's height.
 useEffect(()=>{const el=scoreRef.current;if(!running||!el||typeof ResizeObserver==='undefined')return;const ro=new ResizeObserver(()=>setScoreH(Math.round(el.getBoundingClientRect().height)));ro.observe(el);return()=>ro.disconnect()},[running]);
 // While a game is live, the floating background pieces slow to a stop and dim, so nothing competes with the chart.
 useEffect(()=>{if(!running)return;const r=document.documentElement;r.setAttribute('data-live','');return()=>r.removeAttribute('data-live')},[running]);
 async function openPlan(){
  if(!selectedTime)return;const key=`${index}|${selectedTime.index}`;
  if(planFor.current!==key){setPlan(EMPTY_PLAN);planFor.current=key}
  setPhase('plan');setPreview(null);setPreviewNote('');setError('');window.scrollTo({top:0,behavior:'smooth'});
  try{const r=await gameRequest<{date:string;candles:Bar[];premarket?:Bar[]}>({action:'preview',index,startIndex:selectedTime.index});if(!mounted.current||planFor.current!==key)return;
   // Keep premarket available at every start time, preserving the restored live behavior.
   // The server's premarket comes from IEX, which often has only a few scattered trades. Yahoo Finance usually has every
   // minute from 4:00, so the chart uses whichever has more candles. Either way it's for the chart only.
   const own=r.premarket??[],open=r.candles?.[0]?.time;
   const y=own.length<200&&open?await fetch(`/api/premarket?symbol=${index}&date=${r.date}`).then(x=>x.ok?x.json():null).catch(()=>null) as {bars:Bar[]}|null:null;
   // Kept only if it meets the session where it opens (within 2%), so a mismatched feed can't distort the chart.
   const first=r.candles[0],near=(y?.bars?.length??0)>0&&Math.abs(y!.bars[y!.bars.length-1].close/first.open-1)<=.02;
   const borrowed=near?y!.bars.filter(b=>open&&b.time<=open-60000):[];
   // Yahoo tends to skip 9:15 to 9:30, so any server candles after Yahoo's last one fill that stretch.
   const after=borrowed.length?own.filter(b=>b.time>borrowed[borrowed.length-1].time):[];
   const use=borrowed.length>own.length?{bars:[...borrowed,...after],source:'yahoo'}:{bars:own.length?own:NO_BARS,source:''};
   // The day and its premarket appear together, so the chart never flashes a thinner version first.
   if(mounted.current&&planFor.current===key){setPreview(r.candles??[]);setEarly({key,...use})}}
  catch(e){const m=errorText(e);if(mounted.current&&planFor.current===key)setPreviewNote(/unknown action/i.test(m)?'The day preview needs a small update on the game server, so it isn’t available yet. You can still plan your lean, your levels and your rules.':`Couldn’t load the day so far. ${m}`)}
 }
 const budgetHit=!!played?.budget&&estimate!==null&&canOrder&&Math.abs(estimate)>played.budget;
 // The order in plain numbers: what it costs, the most it can lose, and what cash is left.
 const width=spread&&chosen&&shortChosen?Math.abs(chosen.strike-shortChosen.strike)*100*quantity:0;
 const order=estimate===null||!canOrder?null:estimate>=0?{pay:estimate,lose:estimate,credit:false}:{pay:-estimate,lose:Math.max(0,width+estimate),credit:true};
 const holding=!!run&&Object.values(run.player.positions).some(q=>q!==0);
 const coach=!run?'':run.player.trades.length===0?`Watch a few candles first. When you have a hunch about where ${run.index} is heading, pick Up or Down under Place a trade.`:holding?'Your position is open. Close it under Open positions, next to the chart, whenever you like. Anything still open closes on its own when time runs out.':'No open positions. Wait for your next idea, or try the other direction.';
 const ticketRef=useRef<HTMLElement>(null),[ticketSeen,setTicketSeen]=useState(true);
 // On phones the ticket sits below the chart, so a small button jumps to it while it's out of view.
 useEffect(()=>{const el=ticketRef.current;if(!running||!el||typeof IntersectionObserver==='undefined')return;const io=new IntersectionObserver(([e])=>setTicketSeen(e.isIntersecting),{threshold:.15});io.observe(el);return()=>io.disconnect()},[running]);
 // The recorded data sometimes has no price for a contract at a given minute, and those can't be bought.
 // When none of the chosen side has one, the ticket says so and offers a way to keep playing.
 const pricedOf=(k:string)=>run?.contracts.filter(c=>c.type===k&&!quoteNote(c,spread?0:0.5)).length??0;
 const other=kind==='call'?'put':'call';
 const stuck=running&&available.length>0&&usable.length===0;
 const gap=stuck&&available.every(c=>['No quote','Stale'].includes(quoteNote(c,spread?0:0.5)));
 const otherOk=stuck&&pricedOf(other)>0;
 const estimatedRun=run?.pricingMode==='estimated-practice-v1';
 const nowText=run?timeET(run.candles.at(-1)!.time):'';
 // A fresh practice round from this minute (or, late in the day, from the same start) where missing prices are estimated.
 const estFrom=(()=>{if(!stuck||!run)return null;const here=run.candles.length-1,close=(setup?.startTimes.at(-1)?.time??0)+60*60000;
  const at=setup?.index===run.index?setup.startTimes.find(t=>t.index===here):undefined,minutes=at?[run.durationMinutes,90,60].find(m=>at.time+m*60000<=close):undefined;
  return at&&minutes?{startIndex:here,durationMinutes:minutes,time:at.time}:{startIndex:run.startIndex,durationMinutes:run.durationMinutes,time:run.candles[run.startIndex].time}})();
 function keepPlayingEstimated(){
  if(!run||!estFrom)return;setPricingMode('estimated-practice-v1');
  void mutate({action:'start',index:run.index,startIndex:estFrom.startIndex,durationMinutes:estFrom.durationMinutes,speed:run.speed,pricingMode:'estimated-practice-v1'});
 }
 // Why the Buy button can't be pressed yet, in a few words beside it.
 const warn=!canOrder||blocked?'':quantity>most?`That’s more than your cash covers right now (max ${most}).`:budgetHit?`That’s above your ${money(played!.budget!).replace('.00','')} plan limit.`:'';
 const why=blocked||canOrder?'':stuck?'Nothing can be bought until a contract has a price.':spread&&chosen&&!shortChosen?'Pick a contract to sell as well.':'Pick a contract first.';

 const setupPanel=<section className="pl-card pl-setup" ref={setupRef} aria-labelledby="pl-setup-title"><p className="pl-eyebrow">{finished?'Play again':'New session'}</p><h2 id="pl-setup-title">{finished?'Play another session':'Choose your session'}</h2>
  <div className="pl-field"><span className="pl-label" id="pl-index-label">Index</span><div className="pl-indexes" role="radiogroup" aria-labelledby="pl-index-label">{INDEXES.map(([sym,name])=>{const saved=summary?.today.some(t=>t.index_symbol===sym),open=summary?.unlockedIndexes.includes(sym);return <button key={sym} type="button" role="radio" aria-checked={index===sym} onClick={()=>setIndex(sym)}><b>{sym}</b><small>{name}</small>{saved?<em>Saved today</em>:null}{open?<em className="pl-em-unlock">Unlocked</em>:null}</button>})}</div></div>
  <div className="pl-field-row"><div className="pl-field"><label className="pl-label" htmlFor="pl-start">Start time (ET)</label><select id="pl-start" className="pl-select" disabled={!setup} value={selectedTime?.index??''} onChange={e=>setStartIndex(Number(e.target.value))}>{times.map(t=><option key={t.index} value={t.index}>{timeET(t.time)}</option>)}</select></div>
  <Seg label="Length" value={duration} options={[[60,'60 min'],[90,'90 min'],[120,'120 min']]} onChange={setDuration}/></div>
  <Seg label="Speed" value={speed} options={[[60,'1 candle/sec'],[120,'2 / sec'],[300,'5 / sec']]} onChange={setSpeed}/>
  <Seg label="Prices" value={pricingMode} options={[['historical','Recorded prices'],['estimated-practice-v1','Allow estimates · practice']]} onChange={setPricingMode}/>
  {pricingMode!=='historical'?<p className="pl-note">Missing option prices will be estimated. These rounds do not save daily results or unlock statistics.</p>:null}
  <p className="pl-recorded">{setup?<>Recorded market day: <b>{longDate(setup.date)}</b></>:'Loading the recorded market day…'}</p>
  <button type="button" className="pl-btn pl-btn-go" disabled={blocked||!setup||!selectedTime} onClick={()=>void openPlan()}>Next: plan your session <span aria-hidden="true">→</span></button>
  <ul className="pl-rules"><li>You start with <b>$10,000</b>. Every new session resets it.</li><li>Each candle is one market minute. The session runs on its own and can’t be paused.</li><li>When your window ends, open positions close automatically.</li><li>Leaving the page resets the run. Saved results stay.</li></ul>
 </section>;

 const alertBox=error||pending.current?<div className="pl-alert" role="alert"><span>{error||'An action didn’t finish.'}</span>{pending.current&&!busy?<button type="button" className="pl-btn pl-btn-soft" onClick={()=>void mutate(pending.current!)}>Retry that action</button>:null}</div>:null;
 if(!running&&phase==='plan'&&selectedTime)return <div className="pl">{alertBox}
  <PlanStep symbol={index} dateText={setup?longDate(setup.date):''} start={selectedTime.time} duration={duration} speed={speed} preview={preview} premarket={early.key===`${index}|${selectedTime.index}`?early.bars:NO_BARS} premarketSource={early.source} note={previewNote} plan={plan} onPlan={setPlan} busy={blocked} onBack={()=>{setPhase('choose');window.setTimeout(()=>setupRef.current?.scrollIntoView({behavior:'smooth',block:'start'}),60)}} onStart={()=>{setPlayed(plan);void mutate({action:'start',index,startIndex:selectedTime.index,durationMinutes:duration,speed,pricingMode})}}/>
 </div>;

 return <div className={`pl${running?' pl-live':''}`} style={running&&scoreH?{'--pl-score-h':`${scoreH}px`} as CSSProperties:undefined}>
  <header className="pl-head"><div><p className="pl-eyebrow">Play</p><h1>Can you beat Meeple?</h1><p>Same recorded market. Same $10,000. Your decisions.</p></div><span className="pl-badge">{run?.pricing.label||'Historical prices · simulated fills'}</span></header>
  {alertBox}

  {run&&running?<section className="pl-score" ref={scoreRef} aria-label="Your account">
   <div className="pl-score-main"><span>Account value</span><b>{money(run.player.equity)}</b></div>
   <div><span>Return</span><b className={`pl-${tone(playerReturn)}`}>{pct(playerReturn)}</b></div>
   <div><span>Cash</span><b>{money(run.player.cash)}</b></div>
   <div><span>Started with</span><b>$10,000.00</b></div>
   <div className="pl-progress"><div className="pl-progress-top"><span>{run.index} · {elapsed} / {run.durationMinutes} market minutes</span><span><Icon name="clock"/>{run.durationMinutes-elapsed} min left · {run.speed/60} candle{run.speed===60?'':'s'}/sec · no pause</span></div><div className="pl-bar"><i style={{width:`${elapsed/run.durationMinutes*100}%`}}/></div></div>
   <button type="button" className="pl-btn pl-btn-soft pl-end" disabled={blocked} onClick={()=>void mutate({action:'finish',gameId:run.id})} title="Ends now and closes your positions. Early finishes aren’t saved as today’s result.">End early</button>
  </section>:null}

  {run&&finished?<section className="pl-card pl-result" aria-labelledby="pl-result-title">
   <p className="pl-eyebrow">Session complete · {run.index} · {longDate(run.date)}</p>
   <h2 id="pl-result-title">Your result</h2>
   <div className={`pl-bignum pl-${tone(run.result?.playerReturn??0)}`}>{pct(run.result?.playerReturn??0)}</div>
   <p className="pl-sub">Final account {money(run.player.equity)}, from $10,000.</p>
   <p className={`pl-saved${run.savedResult?.saved?' pl-saved-yes':''}`}>{run.competitiveEligible===false?'Estimated-price practice. This round does not save a daily result or unlock statistics.':run.savedResult?.saved?`Saved as today’s ${run.index} result.`:'Practice run, not saved. Your first full session per index each Eastern day is saved, and finishing early doesn’t use it up.'}</p>
   <PlanReview plan={played} bars={run.candles} startIndex={run.startIndex} symbol={run.index} fills={run.player.trades}/>
   <div className="pl-actions">{!review?<button type="button" className="pl-btn pl-btn-go" disabled={busy} onClick={()=>void compare()}>See how you did against Meeple <span aria-hidden="true">→</span></button>:null}<button type="button" className="pl-btn pl-btn-soft" onClick={playAgain}>Play another session</button></div>
  </section>:null}

  {run&&finished&&review?<section className="pl-card pl-compare" ref={compareRef} aria-labelledby="pl-verdict">
   <h2 id="pl-verdict" className={`pl-verdict pl-v-${verdict}`}>{verdict==='win'?'You beat Meeple.':verdict==='tie'?'A tie.':'Meeple takes this one.'}</h2>
   <div className="pl-vs"><div className="pl-vs-you"><span>You</span><b>{pct(review.result.playerReturn)}</b></div><span className="pl-vs-mid">vs</span><div className="pl-vs-meeple"><span>Meeple</span><b>{pct(review.result.meepleReturn)}</b></div></div>
   <div className="pl-show" role="radiogroup" aria-label="Trades on the chart">{([['both','Both'],['meeple','Meeple'],['you','You']] as const).map(([v,t])=><button key={v} type="button" role="radio" aria-checked={show===v} onClick={()=>setShow(v)}>{t}</button>)}</div>
   <PlayChart pricingLabel={run.pricing.label} bars={run.candles} startIndex={run.startIndex} endIndex={run.endIndex} live={false} perSecond={1} symbol={run.index} dateText={longDate(run.date)} label={`${run.index} candles with ${show==='both'?'your trades and Meeple’s':show==='you'?'your trades':'Meeple’s trades'}`}
    marks={[...(show!=='meeple'?marksFor(review.playerTrades,'you',run.contracts):[]),...(show!=='you'?marksFor(review.meepleTrades,'meeple',run.contracts):[])]}
    levels={show!=='meeple'?levelLines(played):[]} focus={show!=='you'?(()=>{const t=closedTrades(review.meepleTrades)[pick];return t?{from:t.opened,to:t.closed}:null})():null}/>
   <MeepleStory run={run} review={review} pick={pick} onPick={i=>{setPick(i);setShow(v=>v==='you'?'both':v)}}/>
   <div className="pl-two"><div><h3><i className="pl-dot-you"/>Your trades</h3><ClosedList fills={review.playerTrades} contracts={run.contracts} empty="You didn’t close any trades in this session."/></div><div><h3><i className="pl-dot-meeple"/>Meeple’s trades</h3><ClosedList fills={review.meepleTrades} contracts={run.contracts} empty="Meeple stayed in cash: no entry passed its checks during this window."/></div></div>
   <details className="pl-fills"><summary>Every fill, both sides</summary><div className="pl-two"><div><h3>You</h3><TradeTable trades={review.playerTrades} contracts={run.contracts} label="Your fills"/></div><div><h3>Meeple</h3><TradeTable trades={review.meepleTrades} contracts={run.contracts} label="Meeple’s fills"/></div></div></details>
   {run.brain.thoughts.length?<details className="pl-fills"><summary>Everything Meeple thought this session ({run.brain.thoughts.length})</summary><Thoughts items={run.brain.thoughts} label="All of Meeple’s thoughts"/></details>:null}
  </section>:null}

  {run&&running?<div className="pl-stage" ref={stageRef}>
   <div className="pl-stage-left"><p className="pl-coach"><Icon name="bulb"/><span>{coach}</span></p>
    <PlayChart pricingLabel={run.pricing.label} bars={liveBars} startIndex={run.startIndex} endIndex={run.endIndex} live perSecond={run.speed/60} symbol={run.index} dateText={longDate(run.date)} label={`${run.index} candles through ${timeET(liveBars.at(-1)!.time)} ET, with your trades`} marks={marksFor(run.player.trades,'you',run.contracts)} levels={levelLines(played)} premarket={early.key===`${run.index}|${run.startIndex}`?early.bars:NO_BARS}/>
    {run.automaticExits?.length?<section className="pl-card"><h3>Active automatic exits</h3><ul>{run.automaticExits.map(p=><li key={p.id}>{p.legs.map(l=>describe(l.contract,run.contracts)).join(' / ')} · Stop {p.stopLossPercent==null?'off':`${p.stopLossPercent}%`} · Target {p.takeProfitPercent==null?'off':`${p.takeProfitPercent}%`} <button className="pl-btn pl-btn-soft pl-btn-small" disabled={blocked} onClick={()=>void mutate({action:'cancel-exit',gameId:run.id,exitId:p.id})}>Cancel exits</button></li>)}</ul></section>:null}
    <PlanCard plan={played} budgetHit={budgetHit}/></div>
   <div className="pl-desk">
   <OpenPositions run={run} blocked={blocked} onClose={list=>void closePositions(list)}/>
   <section className="pl-card pl-ticket" ref={ticketRef} aria-labelledby="pl-ticket-title"><div className="pl-ticket-head"><h2 id="pl-ticket-title">Place a trade</h2><span className="pl-ticket-cash"><Icon name="wallet"/>{money(run.player.cash)} cash</span></div>
    <div className="pl-ticket-body">
    <p className="pl-ticket-intro">Three choices. Nothing is bought until you press the button at the bottom.</p>
    <div className="pl-tstep"><p className="pl-tstep-head"><span className="pl-tnum" aria-hidden="true">1</span><span className="pl-label" id="pl-Option">Which way do you think {run.index} will go?</span></p>
     <div className="pl-dir" role="radiogroup" aria-labelledby="pl-Option">{([['call','up','Up','Buy a call',spread?'Two calls, one bought and one sold':'Gains if the price rises'],['put','down','Down','Buy a put',spread?'Two puts, one bought and one sold':'Gains if the price falls']] as const).map(([v,icon,big,small,line])=><button key={v} type="button" role="radio" aria-checked={kind===v} aria-label={`${big}: ${spread?(v==='call'?'call spread':'put spread'):small.toLowerCase()}`} className={`pl-dir-${icon}`} onClick={()=>{setKind(v);setContract('');setShort('')}}><Icon name={icon}/><b>{big}</b><span>{spread?(v==='call'?'Call spread':'Put spread'):small}</span><small>{pricedOf(v)?line:'No prices this minute'}</small></button>)}</div>
    </div>
    <div className="pl-tstep"><p className="pl-tstep-head"><span className="pl-tnum" aria-hidden="true">2</span><span className="pl-label">Pick a contract</span></p>
     <p className="pl-why">The strike is the price this option is tied to. {spot!=null?<>{run.index} is at <b>{spot.toFixed(2)}</b> now. </>:null}Closer strikes cost more and move more. Ask is the price per share, and one contract covers 100 shares.</p>
     <Seg label="Trade type" value={spread?'spread':'single'} options={[['single','Single option'],['spread','Spread · advanced']]} onChange={v=>setSpread(v==='spread')}/>
     <ContractRows name="pl-buy" legend={spread?'Buy this contract':'Contract'} contracts={available} value={chosen?.symbol??''} onPick={setContract} price="ask" minimumPremium={spread?0:0.5} spot={spot} nearest={nearest}/>
     {spread?<ContractRows name="pl-sell" legend="Sell this contract" contracts={shortChoices} value={shortChosen?.symbol??''} onPick={setShort} price="bid" spot={spot}/>:null}
    </div>
    <div className="pl-tstep pl-tstep-end"><p className="pl-tstep-head"><span className="pl-tnum" aria-hidden="true">3</span><span className="pl-label">How many?</span></p>
     <div className="pl-qty"><label htmlFor="pl-qty">Quantity</label><div><button type="button" aria-label="One fewer" disabled={quantity<=1} onClick={()=>setQuantity(q=>Math.max(1,q-1))}>−</button><input id="pl-qty" type="number" inputMode="numeric" min={1} step={1} value={quantity} onChange={e=>setQuantity(Math.max(1,Math.floor(Number(e.target.value)||1)))}/><button type="button" aria-label="One more" onClick={()=>setQuantity(q=>q+1)}>+</button><button type="button" className="pl-max" disabled={most<1} aria-label={`Max: ${most} contract${most===1?'':'s'}`} title="As many as your cash covers at the current price, with a small cushion in case it moves" onClick={()=>setQuantity(most)}>Max <small>{most}</small></button></div></div>
    </div>
    {order&&!spread?<p className="pl-plain">{kind==='call'?`If ${run.index} rises, this call usually gains value. If it falls or stalls, the call loses value.`:`If ${run.index} falls, this put usually gains value. If it rises or stalls, the put loses value.`} You can sell it any time before the session ends.</p>:order?<p className="pl-plain">A spread pairs a bought option with a sold one, which caps both what you can make and what you can lose.</p>:null}
    {estimate!==null&&canOrder?<p className="pl-est">The amounts by the button are estimated from the quotes on screen{spread?' (net)':''}. The server sets the actual fill.</p>:null}
    <details className="pl-notes"><summary>Optional automatic exits <em className="pl-adv">advanced</em></summary><div className="pl-field-row"><div className="pl-field"><label htmlFor="pl-stop">Stop-loss %</label><input className="pl-select" id="pl-stop" type="number" min="0.1" max="99" step="0.1" placeholder="Off" value={stopLoss} onChange={e=>setStopLoss(e.target.value)}/></div><div className="pl-field"><label htmlFor="pl-target">Profit target %</label><input className="pl-select" id="pl-target" type="number" min="0.1" max="1000" step="0.1" placeholder="Off" value={takeProfit} onChange={e=>setTakeProfit(e.target.value)}/></div></div><p>For a new position. Exits fill at the next available simulated quote after the trigger. For credit spreads, percentages use the maximum potential loss. Manually changing either contract cancels its linked exit.</p></details>
    <p className="pl-hint">Buys fill at the simulated ask, sells at the simulated bid. Recorded-price mode blocks stale or missing quotes. Practice mode labels estimated quotes.</p>
    </div>
    <div className="pl-ticket-foot">
    {order?<div className="pl-sum"><div><span>{order.credit?'You receive about':'You pay about'}</span><b>{money(order.pay)}</b>{!spread&&chosen?.quote?<small>{quantity} × 100 × {money(chosen.quote.ask)}</small>:<small>net of both legs</small>}</div><div><span><Icon name="shield"/>Most you can lose</span><b className="pl-down">{money(order.lose)}</b><small>{spread?'capped by the spread':'if it drops to $0'}</small></div>{!order.credit?<div><span>Cash left after</span><b>{money(Math.max(0,run.player.cash-order.pay))}</b><small>of {money(run.player.cash)}</small></div>:null}</div>:null}
    {stuck?<div className="pl-noquote" role="status"><p><b>{gap?(otherOk?`No recorded prices for these ${kind}s at ${nowText} ET.`:`No recorded option prices at ${nowText} ET.`):`These ${kind}s are under the $0.50 minimum at ${nowText} ET.`}</b> {gap?'The recorded market data has gaps, so they can’t be bought this minute. Prices usually come back within a few candles.':'They’re too cheap to trade here.'}</p>
     <div className="pl-noquote-do">{otherOk?<button type="button" className="pl-btn pl-btn-soft pl-btn-small" onClick={()=>{setKind(other);setContract('');setShort('')}}>Try {other==='put'?'Down · puts':'Up · calls'} instead</button>:null}
     {!otherOk&&gap&&!estimatedRun?<button type="button" className="pl-btn pl-btn-go pl-btn-small" disabled={blocked} onClick={keepPlayingEstimated}>Keep playing with estimated prices</button>:null}</div>
     {!otherOk&&gap&&!estimatedRun?<small>Starts a fresh $10,000 practice round from {estFrom?timeET(estFrom.time):nowText} where missing prices are estimated. Practice rounds aren’t saved as today’s result.</small>:null}
    </div>:warn?<p className="pl-foot-note pl-over" role="status">{warn}</p>:why?<p className="pl-foot-note">{why}</p>:null}
    <button type="button" className={`pl-btn pl-btn-trade pl-${kind}`} disabled={blocked||!canOrder||quantity>most} onClick={()=>void mutate({action:'order',gameId:run.id,automaticExit:stopLoss||takeProfit?{stopLossPercent:stopLoss?Number(stopLoss):null,takeProfitPercent:takeProfit?Number(takeProfit):null}:null,legs:[{contract:chosen!.symbol,side:'buy',quantity},...(spread?[{contract:shortChosen!.symbol,side:'sell',quantity}]:[])]})}>{spread?'Open spread':kind==='call'?'Buy call':'Buy put'}{order&&chosen?<small>{quantity} × ${chosen.strike}{spread&&shortChosen?`/${shortChosen.strike}`:''} {kind}{order.credit?'':` · about ${money(order.pay)}`}</small>:null}</button>
    </div>
   </section>
   </div>
   {!ticketSeen?<button type="button" className="pl-jump" onClick={()=>ticketRef.current?.scrollIntoView({behavior:'smooth',block:'start'})}>Place a trade <span aria-hidden="true">↓</span></button>:null}
  </div>:null}

  {run?<div className="pl-lower">
   <section className="pl-card pl-book" aria-labelledby="pl-book-title"><h2 id="pl-book-title">Your trades</h2>
    {running?<p className="pl-note">Open positions sit next to the chart, above Place a trade, with their Close buttons.</p>:null}
    <h3>Closed trades</h3><ClosedList fills={run.player.trades} contracts={run.contracts} empty={running?'When you sell, each trade shows up here with the money and percent you made.':'No closed trades.'}/>
    {run.player.trades.length?<details className="pl-fills"><summary>Every fill ({run.player.trades.length})</summary><TradeTable trades={run.player.trades} contracts={run.contracts} label="Your fills this session"/></details>:null}
   </section>
   <section className="pl-card pl-brain" aria-labelledby="pl-brain-title"><div className="pl-brain-head"><div><p className="pl-eyebrow">Live</p><h2 id="pl-brain-title">Meeple’s Brain</h2></div><button type="button" className="pl-link" aria-expanded={showBrain} onClick={()=>setShowBrain(v=>!v)}>{showBrain?'Hide':'Show'}</button></div>
    <p className="pl-note">Meeple decides on completed candles{run.strategyVersion==='meeple-game-responsive-v3'?' each market minute':run.strategyVersion==='meeple-game-active-v2'?' in five-minute groups':''}. The six views below are chart context; Meeple’s own notes explain its actual decisions. Its actual trades stay hidden until the comparison.</p>
    {showBrain?<>
     <SixViews views={viewsAt(run.candles,series(run.candles),run.candles.length-1,run.index)} title="The six views right now"/>
     <h3>What Meeple is thinking</h3>
     {run.brain.thoughts.length?<div className="pl-thoughts" ref={brainRef} role="log" aria-label="Meeple’s explanations" tabIndex={0}><Thoughts items={run.brain.thoughts} label="Meeple’s notes so far"/></div>:<p className="pl-empty pl-wait"><i aria-hidden="true"/>Meeple is waiting for a setup that passes its checks.</p>}
    </>:null}
   </section>
  </div>:null}

  {!running?<div className="pl-home">{setupPanel}<DailyResults summary={summary}/></div>:null}
  {!running?<><SavedHistory/><OwnerPanel/></>:null}
  <p className="pl-toast" role="status" aria-live="polite">{toast?<span key={toast.id} className={`pl-toast-${toast.tone}`}>{toast.text}</span>:null}</p>
  <details className="pl-notes"><summary>About this game</summary><p>Historical stock and option bars from Alpaca. Bid/ask fills are modeled with a half-spread of the larger of $0.01 or 2.5% of the observed option price. These are simulated fills, not recorded exchange quotes. Meeple is a rule-based prototype running independently against the same revealed data. The newest candle moves through an animated reconstruction of its recorded open, high, low and close; this is not recorded tick movement and does not set fill prices. This game sends no brokerage orders.</p><p>The first completed session for each index per Eastern day is saved; later runs are practice. Winning unlocks that index until midnight Eastern. An hour without a trade resets the run. Leaving resets your current run; saved results remain. Educational simulation only, not investment advice.</p></details>
 </div>;
}

function Gate({onDemo,onSignIn,signing}:{onDemo:()=>void;onSignIn:()=>void;signing:boolean}){
 // A drawing, not market data: candles that climb, with one buy and one Meeple marker.
 const art=[[50,58,44,56],[56,60,50,52],[52,57,47,55],[55,66,54,64],[64,67,58,60],[60,63,55,62],[62,74,61,72],[72,75,66,68],[68,72,64,71],[71,82,70,80],[80,83,74,77],[77,88,76,86]];
 return <section className="pl pl-gate" aria-labelledby="pl-gate-title">
  <div className="pl-gate-card">
   <div className="pl-gate-art" aria-hidden="true">
    <span className="pl-gate-brand"><svg className="mlogo" viewBox="0 0 24 24"><path d="M12 2a4 4 0 0 1 4 4c0 1.3-.6 2.4-1.5 3.1L21 11c1.4.4 1.6 2.3.3 3l-3.8 1.9 1.7 5.4c.2.8-.4 1.7-1.3 1.7h-3.4L12 18.5 9.5 23H6.1c-.9 0-1.5-.9-1.3-1.7l1.7-5.4L2.7 14c-1.3-.7-1.1-2.6.3-3l6.5-1.9A4 4 0 0 1 12 2z"/></svg>meeple <em>Play</em></span>
    <svg className="pl-gate-chart" viewBox="0 0 320 170">{[40,80,120].map(g=><line key={g} x1="0" x2="320" y1={g} y2={g} stroke="#2f62d6" strokeOpacity=".08"/>)}{art.map(([o,h,l,c],i)=>{const y=(v:number)=>170-v*1.7,up=c>=o,cx=22+i*25;return <g key={i} style={{animationDelay:`${.15+i*.12}s`}}><line x1={cx} x2={cx} y1={y(h)} y2={y(l)} stroke={up?'#1f8a68':'#d0574b'} strokeWidth="1.5"/><rect x={cx-6} y={y(Math.max(o,c))} width="12" height={Math.max(2,Math.abs(o-c)*1.7)} rx="2" fill={up?'#1f8a68':'#d0574b'}/></g>})}<path className="pl-gate-buy" d="M97 107l-6 10h12z" fill="#2f62d6"/><rect className="pl-gate-meeple" x="168" y="60" width="9" height="9" transform="rotate(45 172.5 64.5)" fill="#a8620c"/></svg>
    <ul className="pl-gate-points"><li><b>Real recorded minutes</b><span>SPY, QQQ or IWM, 60 to 120 minutes</span></li><li><b>$10,000 of practice money</b><span>Calls, puts and spreads</span></li><li><b>Then meet Meeple</b><span>See how it played the same minutes, and why</span></li></ul>
   </div>
   <div className="pl-gate-form">
    <p className="pl-eyebrow">Play</p>
    <h1 id="pl-gate-title">Can you beat Meeple?</h1>
    <p className="pl-gate-sub">Sign in to play the full game and keep your daily results.</p>
    <button type="button" className="pl-gbtn" disabled={signing} onClick={onSignIn}><svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg><span>{signing?'Opening Google…':'Continue with Google'}</span></button>
    <a className="pl-gate-learn" href="/learn"><span><b>New to options?</b> Take the two-minute guided trade first.</span><i aria-hidden="true">→</i></a>
    <div className="pl-or"><span>or</span></div>
    <button type="button" className="pl-btn pl-btn-soft pl-demo-btn" onClick={onDemo}>Try the guest demo <span aria-hidden="true">→</span></button>
    <p className="pl-gate-fine">The demo is one fixed practice session. Nothing is saved.</p>
    <p className="pl-gate-legal">We use your Google account only to sign you in and save your results. Practice money only, not investment advice. <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a></p>
   </div>
  </div>
 </section>;
}

export default function ConnectedChallenge(){
 const [session,setSession]=useState<AuthSession|null>(null),[ready,setReady]=useState(false),[demo,setDemo]=useState(false),[demoKey,setDemoKey]=useState(0),[error,setError]=useState(''),[signing,setSigning]=useState(false);
 useEffect(()=>{let alive=true;supabase.auth.getSession().then(({data,error})=>{if(alive){setSession(data.session);setReady(true);if(error)setError(error.message)}});const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{if(alive){setSession(next);setReady(true)}});const params=new URLSearchParams(window.location.search);if(params.has('error_description'))setError(params.get('error_description')!);return()=>{alive=false;subscription.unsubscribe()}},[]);
 async function signIn(){setSigning(true);setError('');const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:`${window.location.origin}/challenge`}});if(error){setError(error.message);setSigning(false)}}
 async function signOut(){const {error}=await supabase.auth.signOut({scope:'local'});if(error)setError(error.message)}
 if(!ready)return <div className="pl pl-loading" role="status"><i aria-hidden="true"/>Checking sign-in…</div>;
 const who=session?.user.email||'your Google account';
 return <>
  {session||demo?<div className="pl-strip"><span>{session?<>Signed in as <b>{who}</b> · results save to your account</>:<>Guest demo · <b>nothing is saved</b></>}</span><span className="pl-strip-actions">{session?<button type="button" className="pl-link" onClick={()=>void signOut()}>Sign out</button>:<><button type="button" className="pl-link" onClick={()=>setDemoKey(k=>k+1)}>Reset demo</button><button type="button" className="pl-btn pl-btn-go pl-btn-small" disabled={signing} onClick={()=>void signIn()}>Continue with Google</button><button type="button" className="pl-link" onClick={()=>setDemo(false)}>Close demo</button></>}</span></div>:null}
  {error?<p className="pl-alert pl-alert-top" role="alert">{error}</p>:null}
  {session?<AccountGame key={session.user.id} session={session}/>:demo?<MeepleDemo key={demoKey}/>:<Gate signing={signing} onSignIn={()=>void signIn()} onDemo={()=>setDemo(true)}/>}
 </>;
}
