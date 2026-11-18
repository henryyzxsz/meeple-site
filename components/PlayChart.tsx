"use client";
import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState,type PointerEvent,type ReactNode} from 'react';
import {formingCandle} from './candle-motion';
import {type Bar,series,group,clock} from './indicators';

/** A buy or sell drawn on the chart. result is the closed trade's percent, for sells that closed something. */
export interface Mark {time:number;side:'buy'|'sell';who:'you'|'meeple';title:string;result?:number}
type Ind='vwap'|'trend'|'range'|'rsi';
const IND:{id:Ind;label:string;color:string;help:string}[]=[
 {id:'vwap',label:'VWAP',color:'#6f5fcf',help:'Today’s average price, weighted by volume. Above it, buyers have paid up today. Below it, sellers are in control.'},
 {id:'trend',label:'Trend lines',color:'#2f62d6',help:'A fast (9-minute) and a slow (21-minute) moving average. Fast above slow is a short-term uptrend. Fast below slow is a downtrend.'},
 {id:'range',label:'Opening range',color:'#985708',help:'The high and low of the first five minutes. A close outside it is a breakout that traders, Meeple included, watch for.'},
 {id:'rsi',label:'RSI',color:'#1f7a5c',help:'Momentum from 0 to 100. Above 70 is stretched up, below 30 is stretched down, and around 50 is undecided.'},
];
const UP='#1f8a68',DOWN='#d0574b',YOU='#2f62d6',MEEPLE='#a8620c',SLOW='#985708';
const KEY='meeple-play-indicators';
function saved():Set<Ind>{try{const v=JSON.parse(localStorage.getItem(KEY)||'null');if(Array.isArray(v))return new Set(v.filter((x:string):x is Ind=>IND.some(i=>i.id===x)))}catch{}return new Set<Ind>(['vwap','trend'])}
const short=(t:number)=>clock(t).replace(/ [AP]M/,'');

/** A price the player marked in their plan, drawn across the chart. */
/** color is the line's hex. tone, when given, is a CSS color for the label, such as a variable the dark theme restyles. */
export interface Level {price:number;label:string;color:string;tone?:string}
const NONE:Bar[]=[];
type Lines={vwap:(number|null)[];ema9:(number|null)[];ema21:(number|null)[];rsi:(number|null)[];range:ReturnType<typeof series>['range']};
/** bars are the session's 1-minute candles. premarket candles (before 9:30) are drawn first, shaded, with no indicators. */
export default function PlayChart({bars:raw,premarket=NONE,startIndex:rawStart,endIndex:rawEnd,live,perSecond,marks,focus,symbol,dateText,label,pricingLabel='Historical prices · simulated fills',children,whole,ahead:aheadMinutes=0,aheadLabel,lookLabel='LOOK BACK',levels=[],onPick}:{bars:Bar[];premarket?:Bar[];startIndex:number;endIndex:number;live:boolean;perSecond:number;marks:Mark[];focus?:{from:number;to:number}|null;symbol:string;dateText:string;label:string;pricingLabel?:string;children?:ReactNode;whole?:boolean;ahead?:number;aheadLabel?:string;lookLabel?:string;levels?:Level[];onPick?:(price:number)=>void}){
 const [inds,setInds]=useState<Set<Ind>>(saved),[look,setLook]=useState(30),[hover,setHover]=useState<number|null>(null),[hoverY,setHoverY]=useState<number|null>(null),[progress,setProgress]=useState(1),[W,setW]=useState(940);
 // The whole-day view can switch to 5-minute candles so a long morning stays readable.
 const [size,setSize]=useState<1|5|null>(null),m=whole?size??(premarket.length?5:1):1;
 const wrap=useRef<HTMLDivElement>(null),uid=useId().replace(/[^a-zA-Z0-9]/g,'');
 // Indicators always come from the 1-minute session candles, then sit on the last minute of each drawn candle.
 const v=useMemo(()=>{
  const s1=series(raw);
  if(!premarket.length&&m===1)return {bars:raw,s:s1 as Lines,pre:0,map:(i:number)=>i};
  const P=m===1?premarket:group(premarket,m).map(g=>g.bar),R=m===1?raw.map((bar,last)=>({bar,last})):group(raw,m);
  const pick=(a:(number|null)[])=>[...P.map(()=>null),...R.map(g=>a[g.last])];
  const map=(i:number)=>i<raw.length?P.length+Math.max(0,R.findIndex(g=>g.last>=i)):P.length+R.length-1+Math.ceil((i-raw.length+1)/m);
  return {bars:[...P,...R.map(g=>g.bar)],s:{vwap:pick(s1.vwap),ema9:pick(s1.ema9),ema21:pick(s1.ema21),rsi:pick(s1.rsi),range:s1.range} as Lines,pre:P.length,map};
 },[raw,premarket,m]);
 const bars=v.bars,s=v.s,startIndex=v.map(rawStart),endIndex=v.map(rawEnd),ahead=Math.ceil(aheadMinutes/m);
 const upto=bars.length-1,latest=bars[upto];
 // The newest candle trades back and forth inside its recorded range before it settles.
 useLayoutEffect(()=>{if(!live||window.matchMedia('(prefers-reduced-motion: reduce)').matches){setProgress(1);return}let frame=0,last=0;const started=performance.now(),duration=Math.min(950,1000/perSecond);setProgress(0);const tick=(now:number)=>{if(now-last>=32){setProgress(Math.min(1,(now-started)/duration));last=now}if(now-started<duration)frame=requestAnimationFrame(tick);else setProgress(1)};frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame)},[latest?.time,live,perSecond]);
 // Draw at the size it's shown, so labels stay readable on phones.
 useEffect(()=>{const el=wrap.current;if(!el||typeof ResizeObserver==='undefined')return;const ro=new ResizeObserver(([e])=>setW(Math.round(Math.max(480,Math.min(1100,e.contentRect.width)))));ro.observe(el);return()=>ro.disconnect()},[]);
 if(!latest)return null;
 const toggle=(id:Ind)=>setInds(prev=>{const next=new Set(prev);if(next.has(id))next.delete(id);else next.add(id);try{localStorage.setItem(KEY,JSON.stringify([...next]))}catch{}return next});
 const start=Math.min(startIndex,upto),from=whole?0:Math.max(0,start-look),to=Math.max(upto,live?endIndex:upto)+ahead,n=to-from+1;
 const L=12,R=W-78,T=34,B=262,slot=(R-L)/n,x=(i:number)=>L+(i-from+.5)*slot,cw=Math.max(1.4,Math.min(12,slot*.62));
 const shown=bars.slice(from,upto+1).map((b,k)=>live&&from+k===upto?formingCandle(b,progress):b),now=shown[shown.length-1];
 const bar=(i:number)=>i===upto?now:bars[i];
 const rangeOn=inds.has('range')&&!!s.range&&latest.time>=s.range.readyAt;
 const vals:number[]=[];shown.forEach(b=>vals.push(b.high,b.low));
 for(let i=from;i<=upto;i++){if(inds.has('vwap')&&s.vwap[i]!=null)vals.push(s.vwap[i]!);if(inds.has('trend')&&s.ema9[i]!=null)vals.push(s.ema9[i]!,s.ema21[i]!)}
 levels.forEach(l=>vals.push(l.price));
 let lo=Math.min(...vals),hi=Math.max(...vals);const pad=Math.max((hi-lo)*.08,.05);lo-=pad;hi+=pad;
 const y=(v:number)=>B-(v-lo)/(hi-lo)*(B-T),inside=(v:number)=>v>lo&&v<hi;
 const timeAt=(i:number)=>i<=upto?bars[i].time:latest.time+(i-upto)*60000*m;
 // Shaded zones before the start: premarket, then the session so far. Labels only where they fit.
 const pre=v.pre>from?v.pre:0,openX=pre?x(Math.min(pre,start))-slot/2:L,preTag=pre?'PREMARKET':'',dayTag=pre?(whole?'FROM THE OPEN':'OPEN'):lookLabel;
 const step=[1,2,5,10,15,30,60].find(k=>n/k<=Math.max(4,Math.floor(W/110)))??60,ticks:number[]=[];for(let i=from;i<=to;i++)if((i-start)%step===0)ticks.push(i);
 const path=(get:(i:number)=>number|null|undefined)=>{let d='';for(let i=from;i<=upto;i++){const v=get(i);if(v==null)continue;d+=`${d?'L':'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`}return d};
 const at=(t:number)=>{let k=-1;for(let i=0;i<=upto;i++){if(bars[i].time<=t)k=i;else break}return k};
 const onMove=(e:PointerEvent<SVGSVGElement>)=>{const r=e.currentTarget.getBoundingClientRect(),px=(e.clientX-r.left)/r.width*W,py=(e.clientY-r.top)/r.height*296,i=from+Math.floor((px-L)/slot);setHover(i>=from&&i<=upto?i:null);setHoverY(onPick&&py>=T-8&&py<=B?py:null)};
 const priceAt=(py:number)=>lo+(B-py)/(B-T)*(hi-lo);
 const hi_=hover??upto,hb=bar(hi_),col=now.close>=now.open?UP:DOWN;
 const vw=s.vwap[upto],rs=s.rsi[upto];
 const reads:{text:string;tone:string}[]=[];
 if(inds.has('vwap')&&vw!=null)reads.push(latest.close>=vw?{text:'Above VWAP',tone:'up'}:{text:'Below VWAP',tone:'down'});
 if(inds.has('trend')&&s.ema9[upto]!=null)reads.push(s.ema9[upto]!>=s.ema21[upto]!?{text:'Uptrend: fast line above slow',tone:'up'}:{text:'Downtrend: fast line below slow',tone:'down'});
 if(inds.has('range')&&s.range)reads.push(!rangeOn?{text:'Opening range still forming',tone:'flat'}:latest.close>s.range.high?{text:'Above the opening range',tone:'up'}:latest.close<s.range.low?{text:'Below the opening range',tone:'down'}:{text:'Inside the opening range',tone:'flat'});
 if(inds.has('rsi')&&rs!=null){const r=Math.round(rs);reads.push(r>=70?{text:`RSI ${r}: stretched up`,tone:'flat'}:r<=30?{text:`RSI ${r}: stretched down`,tone:'flat'}:r>=55?{text:`RSI ${r}: buyers have momentum`,tone:'up'}:r<=45?{text:`RSI ${r}: sellers have momentum`,tone:'down'}:{text:`RSI ${r}: undecided`,tone:'flat'})}
 const available=IND.filter(i=>(i.id!=='vwap'||s.vwap.some(v=>v!=null))&&(i.id!=='range'||!!s.range));
 const ry=(v:number)=>82-v/100*70;
 return <section className="pl-card pl-chart" aria-label={`${symbol} chart`}>
  <div className="pl-chart-head"><div><b>{symbol}</b><span>{dateText} · {m}-minute candles{v.pre?' · premarket shaded':''}</span></div><div className={`pl-px pl-${now.close>=now.open?'up':'down'}`}><strong>{now.close.toFixed(2)}</strong><span>{live?<><i className="pl-live-dot" aria-hidden="true"/>Live · </>:null}{clock(latest.time)} ET</span></div></div>
  <div className="pl-tools">
   <div className="pl-inds" role="group" aria-label="Indicators">{available.map(i=><button key={i.id} type="button" aria-pressed={inds.has(i.id)} title={i.help} onClick={()=>toggle(i.id)}><i style={{background:`var(--ch-${i.id})`}} aria-hidden="true"/>{i.label}</button>)}</div>
   {start>0&&!whole?<div className="pl-look" role="radiogroup" aria-label="Look back">{[15,30,60].map((m,k)=><button key={m} type="button" role="radio" aria-checked={look===m} disabled={k>0&&start<=[15,30,60][k-1]} onClick={()=>setLook(m)}>{m}m</button>)}<span>look back</span></div>:null}
   {whole?<div className="pl-look" role="radiogroup" aria-label="Candle size">{([1,5] as const).map(k=><button key={k} type="button" role="radio" aria-checked={m===k} onClick={()=>setSize(k)}>{k} min</button>)}<span>candles</span></div>:null}
  </div>
  <p className="pl-ohlc" aria-live="off"><b>{clock(hb.time)}</b><span>O {hb.open.toFixed(2)}</span><span>H {hb.high.toFixed(2)}</span><span>L {hb.low.toFixed(2)}</span><span>C {hb.close.toFixed(2)}</span>{inds.has('vwap')&&s.vwap[hi_]!=null?<span style={{color:'var(--ch-vwap)'}}>VWAP {s.vwap[hi_]!.toFixed(2)}</span>:null}{inds.has('rsi')&&s.rsi[hi_]!=null?<span style={{color:'var(--ch-rsi)'}}>RSI {Math.round(s.rsi[hi_]!)}</span>:null}</p>
  <div ref={wrap} className="pl-plot">
   <svg className={`pl-svg${onPick?' pl-pickable':''}`} viewBox={`0 0 ${W} 296`} role="img" aria-label={label} onPointerMove={onMove} onPointerLeave={()=>{setHover(null);setHoverY(null)}} onClick={onPick?e=>{const r=e.currentTarget.getBoundingClientRect(),py=(e.clientY-r.top)/r.height*296;if(py>=T-8&&py<=B)onPick(Math.round(priceAt(py)*100)/100)}:undefined}>
    <defs><linearGradient id={`fut${uid}`} x1="0" x2="1"><stop offset="0" stopColor="#2f62d6" stopOpacity=".07"/><stop offset="1" stopColor="#2f62d6" stopOpacity="0"/></linearGradient></defs>
    {[0,1,2,3,4].map(k=>{const p=lo+(hi-lo)*(k+.5)/5;return <g key={k}><line x1={L} x2={R} y1={y(p)} y2={y(p)} stroke="#e4e8f0" strokeDasharray="2 5"/>{live&&Math.abs(y(p)-y(now.close))<16?null:<text x={R+10} y={y(p)+4} className="pl-ax">{p.toFixed(2)}</text>}</g>})}
    {pre?<g><rect x={L} y={T-8} width={Math.max(0,openX-L)} height={B-T+8} fill="#6f5fcf" fillOpacity=".07" rx="6"/>{openX-L>96?<text x={L+8} y={T-14} className="pl-ax pl-ax-tag pl-ax-pre">{preTag}</text>:null}{pre<start?<line x1={openX} x2={openX} y1={T-8} y2={B} stroke="#1b2030" strokeOpacity=".3"/>:null}</g>:null}
    {start>Math.max(from,pre)?<g><rect x={openX} y={T-8} width={Math.max(0,x(start)-slot/2-openX)} height={B-T+8} fill="#1b2030" fillOpacity=".035" rx="6"/>{x(start)-slot/2-openX>(pre?120:0)?<text x={openX+8} y={T-14} className="pl-ax pl-ax-tag">{dayTag}</text>:null}</g>:null}
    <line x1={x(start)-slot/2} x2={x(start)-slot/2} y1={T-8} y2={B} stroke={YOU} strokeOpacity=".55" strokeDasharray="3 4"/><text x={x(start)-slot/2+6} y={T-14} className="pl-ax pl-ax-start">START {short(bars[start].time)}</text>
    {focus?(()=>{const a=at(focus.from),b=at(focus.to);return a>=from?<rect x={x(a)-slot/2} y={T-8} width={Math.max(slot,x(Math.max(a,b))-x(a)+slot)} height={B-T+8} fill={MEEPLE} fillOpacity=".09" rx="4"/>:null})():null}
    {(live||ahead>0)&&upto<to?<g><rect x={x(upto)+slot/2+3} y={T-8} width={Math.max(0,R-x(upto)-slot/2-3)} height={B-T+8} fill={`url(#fut${uid})`} rx="6"/>{R-x(upto)>170?<text x={(x(upto)+R)/2} y={(T+B)/2} textAnchor="middle" className="pl-ax pl-ax-tag">{aheadLabel??'NEXT CANDLES HIDDEN'}</text>:null}</g>:null}
    {rangeOn&&s.range?[['high',s.range.high],['low',s.range.low]].filter(([,v])=>inside(v as number)).map(([k,v])=><g key={k as string}><line x1={L} x2={R} y1={y(v as number)} y2={y(v as number)} stroke={SLOW} strokeOpacity=".55" strokeDasharray="6 4"/><text x={R-6} y={y(v as number)-5} textAnchor="end" className="pl-ax pl-ax-halo" style={{fill:'var(--ch-range)'}}>Opening range {k}</text></g>):null}
    {inds.has('vwap')?<path d={path(i=>s.vwap[i])} fill="none" stroke="#6f5fcf" strokeWidth="1.6" className="pl-ind-line"/>:null}
    {inds.has('trend')?<><path d={path(i=>s.ema9[i])} fill="none" stroke={YOU} strokeWidth="1.3" className="pl-ind-line"/><path d={path(i=>s.ema21[i])} fill="none" stroke={SLOW} strokeWidth="1.3" className="pl-ind-line"/></>:null}
    {shown.map((c,k)=>{const i=from+k,color=c.close>=c.open?UP:DOWN,live_=live&&i===upto;return <g key={bars[i].time} className={live_?'pl-live-candle':i===upto?'':'pl-candle'}><line x1={x(i)} x2={x(i)} y1={y(c.high)} y2={y(c.low)} stroke={color} strokeWidth={live_?1.6:1}/><rect x={x(i)-cw/2} y={Math.min(y(c.open),y(c.close))} width={cw} height={Math.max(1.4,Math.abs(y(c.open)-y(c.close)))} rx={cw>5?1.5:0} fill={color}/></g>})}
    {levels.map((l,k)=><g key={k} className="pl-level"><line x1={L} x2={R} y1={y(l.price)} y2={y(l.price)} stroke={l.color} strokeWidth="1.4" strokeDasharray="7 4"/><text x={L+6} y={y(l.price)-5} className="pl-ax pl-ax-halo pl-level-text" style={{fill:l.tone??l.color}}>{l.label} {l.price.toFixed(2)}</text></g>)}
    {hover!==null?<line x1={x(hover)} x2={x(hover)} y1={T-8} y2={B} stroke="#1b2030" strokeOpacity=".28"/>:null}
    {onPick&&hoverY!==null?<g className="pl-pick" pointerEvents="none"><line x1={L} x2={R} y1={hoverY} y2={hoverY} stroke={YOU} strokeDasharray="3 3"/><rect x={R+3} y={hoverY-10} width="66" height="20" rx="6" fill={YOU}/><text x={R+36} y={hoverY+4} textAnchor="middle" className="pl-now-text">{priceAt(hoverY).toFixed(2)}</text><text x={R-6} y={hoverY-6} textAnchor="end" className="pl-ax pl-ax-halo" style={{fill:'var(--ch-trend)'}}>Click to mark this price</text></g>:null}
    {marks.map((m,k)=>{const i=at(m.time);if(i<from)return null;const b=bar(i),cx=x(i),z=Math.max(3.2,Math.min(4.6,slot*.42)),buy=m.side==='buy',off=m.who==='meeple'?z*3.2:0;
     const ty=Math.max(T-6,Math.min(B+12,buy?y(b.low)+5+off:y(b.high)-5-off));
     const fill=m.who==='meeple'?MEEPLE:buy?YOU:m.result==null?'#1b2030':m.result>=0?UP:DOWN;
     return <g key={k} className="pl-mark">{m.who==='meeple'?<rect x={cx-z*.8} y={ty-z*.8} width={z*1.6} height={z*1.6} transform={`rotate(45 ${cx} ${ty})`} fill={fill} stroke="#fff" strokeWidth="1"/>:<path d={buy?`M${cx} ${ty}l${-z} ${z*1.7}h${z*2}z`:`M${cx} ${ty}l${-z} ${-z*1.7}h${z*2}z`} fill={fill} stroke="#fff" strokeWidth=".8"/>}
      {m.result!=null&&!buy?<text x={cx} y={ty-z*1.7-4} textAnchor="middle" className="pl-mark-pnl" fill={fill}>{`${m.result>=0?'+':''}${m.result.toFixed(m.result>-10&&m.result<10?1:0)}%`}</text>:null}<title>{m.title}</title></g>})}
    {live?<g className="pl-now"><line x1={x(upto)+cw/2+2} x2={R} y1={y(now.close)} y2={y(now.close)} stroke={col} strokeOpacity=".7" strokeDasharray="2 3"/><rect x={R+3} y={y(now.close)-10} width="66" height="20" rx="6" fill={col}/><text x={R+36} y={y(now.close)+4} textAnchor="middle" className="pl-now-text">{now.close.toFixed(2)}</text></g>:null}
    {ticks.map(i=><text key={i} x={x(i)} y={286} textAnchor="middle" className="pl-ax">{short(timeAt(i))}</text>)}
   </svg>
   {inds.has('rsi')?<svg className="pl-svg pl-rsi" viewBox={`0 0 ${W} 92`} role="img" aria-label={`RSI ${rs==null?'not ready yet':Math.round(rs)}`}>
    <rect x={L} y={ry(70)} width={R-L} height={ry(30)-ry(70)} fill="#1f7a5c" fillOpacity=".05"/>
    {[70,50,30].map(v=><g key={v}><line x1={L} x2={R} y1={ry(v)} y2={ry(v)} stroke="#e4e8f0" strokeDasharray={v===50?'2 5':'0'}/><text x={R+10} y={ry(v)+4} className="pl-ax">{v}</text></g>)}
    <text x={L+6} y={10} className="pl-ax pl-ax-tag">RSI · MOMENTUM</text>
    <path d={(()=>{let d='';for(let i=from;i<=upto;i++){const v=s.rsi[i];if(v==null)continue;d+=`${d?'L':'M'}${x(i).toFixed(1)} ${ry(v).toFixed(1)}`}return d})()} fill="none" stroke="#1f7a5c" strokeWidth="1.5"/>
    {hover!==null?<line x1={x(hover)} x2={x(hover)} y1={4} y2={86} stroke="#1b2030" strokeOpacity=".28"/>:null}
   </svg>:null}
  </div>
  <div className="pl-read">{reads.length?<><span className="pl-read-label">Quick read</span>{reads.map(r=><span key={r.text} className={`pl-pill pl-pill-${r.tone}`}>{r.text}</span>)}</>:<span className="pl-read-label">Turn on an indicator above for a quick read.</span>}</div>
  <div className="pl-legend">{live||marks.length?<><span><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 1l4 7H1z" fill={YOU}/></svg>Your buy</span><span><svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 9L1 2h8z" fill={UP}/></svg>Your sell, with its result</span></>:null}{marks.some(m=>m.who==='meeple')?<span><i className="pl-dot-meeple"/>Meeple’s trades</span>:null}{children}<span className="pl-legend-note">{pricingLabel}</span></div>
  <details className="pl-ind-help"><summary>What do these indicators mean?</summary><ul>{available.map(i=><li key={i.id}><b style={{color:`var(--ch-${i.id})`}}>{i.label}</b> {i.help}</li>)}</ul><p>Indicators describe what already happened. Use them as clues, not predictions.</p></details>
 </section>;
}
