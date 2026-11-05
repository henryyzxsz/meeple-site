"use client";
import {useEffect,useRef,useState} from 'react';
import {type Session,type State,type Kind,type Trade,type Play,type Check,type Position,validateSession,initial,buy,close,step,equity,accountReturn,benchmark,outcomeOf,price,maxContracts,setBrackets,meepleReturn} from './replay-engine';
const money=(n:number)=>n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2});
const pct=(n:number)=>`${n>=0?'+':''}${n.toFixed(1)}%`;
const signed=(n:number)=>`${n>=0?'+':'−'}${money(Math.abs(n))}`;
const STOPS=[20,30,50],TARGETS=[20,50,100];
const pick=(v:string)=>v?Number(v):null;
const WHY:Record<string,string>={'session close':'Closed at the end','stop loss':'Stop loss hit','take profit':'Take profit hit'};
const EXIT:Record<string,string>={target:'Reached its profit target',stop:'Hit its stop loss',protect:'Price came back to where it entered, so Meeple stepped out at its break-even stop',time:'The move took too long, so Meeple stepped out',close:'Meeple closed the trade before the end of the day'};
const UP='#1f8a68',DOWN='#d0574b',YOU='#3a6ad8',MEEPLE='#a8620c';
const plural=(n:number,kind:Kind)=>`${n} ${kind==='CALL'?'call':'put'}${n===1?'':'s'}`;
function TradeRows({trades,session,open,now}:{trades:Trade[];session:Session;open?:Position|null;now?:number}) {
 const live=open&&now!==undefined?(price(session,now,open.kind)-open.entryPrice)*open.contracts*session.multiplier:0;
 return <div className="replay-table" role="region" aria-label="Trade list" tabIndex={0}><table><thead><tr><th>Option</th><th>Bought → sold</th><th>Prices</th><th>P&amp;L</th></tr></thead><tbody>{trades.map((t,i)=><tr key={i}><td>{t.contracts} × {t.kind}<small>{WHY[t.reason]||'You closed it'}</small></td><td>{session.candles[t.entryIndex].timeStr} → {session.candles[t.exitIndex].timeStr}</td><td>{money(t.entryPrice)} → {money(t.exitPrice)}</td><td className={t.pnl>=0?'positive':'negative'}>{signed(t.pnl)}</td></tr>)}{open&&now!==undefined?<tr className="open-row"><td>{open.contracts} × {open.kind}<small>Still open</small></td><td>{session.candles[open.entryIndex].timeStr} → now</td><td>{money(open.entryPrice)} → {money(price(session,now,open.kind))}</td><td className={live>=0?'positive':'negative'}>{signed(live)}</td></tr>:null}</tbody></table></div>;
}
/** Your buys and sells, labeled in a strip under the candles so the labels never cover the price. Buys sit on the top row, sells below, and labels in a row slide apart instead of overlapping. */
interface Label {x:number;at:number;row:0|1;text:string;color:string}
const LANES=[276,298];
function Labels({labels}:{labels:Label[]}) {
 const placed=[0,1].flatMap(row=>{let right=40;return labels.filter(l=>l.row===row).sort((a,b)=>a.x-b.x).map(l=>{const w=l.text.length*5.9+12,cx=Math.min(Math.max(l.x,right+w/2+4,44+w/2),874-w/2);right=cx+w/2;return {...l,w,cx}})});
 return <>{placed.map((l,i)=><g key={i} className="trade-tag"><line x1={l.x} x2={l.x} y1={l.at+7} y2={LANES[l.row]-10} stroke={l.color} strokeOpacity=".35" strokeDasharray="2 3"/><rect x={l.cx-l.w/2} y={LANES[l.row]-10} width={l.w} height={16} rx="4" fill="#ffffff" stroke={l.color} strokeOpacity=".7"/><text x={l.cx} y={LANES[l.row]+2} textAnchor="middle" fill={l.color} fontSize="10" fontWeight="600">{l.text}</text></g>)}</>;
}
const short=(s:Session,i:number)=>s.candles[i].timeStr.replace(/ [AP]M/,'');
const scale=(s:Session,upto:number)=>{const seen=s.candles.slice(0,upto+1),n=s.candles.length,lo=Math.min(...seen.map(c=>Math.min(c.low,c.vwap??c.low))),hi=Math.max(...seen.map(c=>Math.max(c.high,c.vwap??c.high))),pad=Math.max((hi-lo)*.08,.1),bottom=lo-pad,top=hi+pad;return {seen,bottom,top,y:(p:number)=>250-(p-bottom)/(top-bottom)*205,x:(i:number)=>48+i/Math.max(1,n-1)*815,w:Math.max(1.5,Math.min(16,560/n)),every:Math.max(1,Math.ceil(n/7))}};
export function Candles({s,upto,axis=294}:{s:Session;upto:number;axis?:number}) {
 const {seen,bottom,top,y,x,w,every}=scale(s,upto);
 return <>
  {[0,1,2,3,4].map(i=>{const p=bottom+(top-bottom)*i/4;return <g key={i}><line x1="42" x2="875" y1={y(p)} y2={y(p)} stroke="#e2e6ee" strokeDasharray="3 6"/><text x="888" y={y(p)+4} fill="#5f6776" fontSize="11">{p.toFixed(2)}</text></g>})}
  {s.startIndex>0?<g><rect x="42" y="24" width={Math.max(0,x(s.startIndex)-w-42)} height="236" fill="#1c2130" fillOpacity=".025"/><text x="50" y="20" fill="#6a7282" fontSize="10">LOOK BACK</text><line x1={x(s.startIndex)-w} x2={x(s.startIndex)-w} y1="24" y2="260" stroke="#6a7282" strokeDasharray="2 4"/></g>:null}
  {seen.map((c,i)=><g key={c.minute}><line x1={x(i)} x2={x(i)} y1={y(c.high)} y2={y(c.low)} stroke={c.close>=c.open?UP:DOWN} strokeWidth="1"/><rect x={x(i)-w/2} y={Math.min(y(c.open),y(c.close))} width={w} height={Math.max(1.5,Math.abs(y(c.open)-y(c.close)))} fill={c.close>=c.open?UP:DOWN}/></g>)}
  {s.candles.map((c,i)=>i%every===0&&i<=upto?<text key={i} x={x(i)} y={axis} textAnchor="middle" fill="#5f6776" fontSize="11">{c.timeStr.replace(/ [AP]M/,'')}</text>:null)}
 </>;
}
const line=(s:Session,upto:number,field:'vwap'|'ema9'|'ema21')=>{const {seen,x,y}=scale(s,upto);return seen.map((c,i)=>`${x(i).toFixed(1)},${y(c[field]??c.close).toFixed(1)}`).join(' ')};
function Chart({s,state}:{s:Session;state:State}) {
 const {y,x,w,bottom,top}=scale(s,state.index),levels=(s.levels||[]).filter(l=>l.price>bottom&&l.price<top),p=state.position,at=(i:number)=>y(s.candles[i].close);
 const labels:Label[]=[...state.trades.flatMap(t=>[{x:x(t.entryIndex),at:at(t.entryIndex),row:0 as const,text:`BUY ${t.kind} ${short(s,t.entryIndex)}`,color:YOU},{x:x(t.exitIndex),at:at(t.exitIndex),row:1 as const,text:`SOLD ${short(s,t.exitIndex)} ${signed(t.pnl)}`,color:t.pnl>=0?UP:DOWN}]),...(p?[{x:x(p.entryIndex),at:at(p.entryIndex),row:0 as const,text:`BUY ${p.kind} ${short(s,p.entryIndex)}`,color:YOU}]:[])];
 return <svg className="replay-chart" viewBox="0 0 940 336" role="img" aria-label={`${s.underlying} candles through ${s.candles[state.index].timeStr}`}>
  <Candles s={s} upto={state.index} axis={324}/>
  {labels.length?<Labels labels={labels}/>:<text x="458" y="290" textAnchor="middle" fill="#6a7282" fontSize="10">YOUR BUYS AND SELLS ARE LABELED HERE</text>}
  {levels.map(l=><g key={l.label}><line x1="42" x2="875" y1={y(l.price)} y2={y(l.price)} stroke={MEEPLE} strokeOpacity=".5"/><text x="46" y={y(l.price)-4} fill={MEEPLE} fontSize="10">{l.label} {l.price.toFixed(2)}</text></g>)}
  {s.candles[0].vwap?<polyline points={line(s,state.index,'vwap')} fill="none" stroke="#6f5fcf" strokeWidth="1.5"/>:null}
  {!state.done?<><line x1={x(state.index)+w} x2={x(state.index)+w} y1="30" y2="260" stroke="#2f62d6" strokeDasharray="4 5"/><text x={Math.min(x(state.index)+w+14,720)} y="32" fill="#6a7282" fontSize="10">NEXT CANDLES HIDDEN</text></>:null}
  {state.trades.map((t,i)=>{const a=y(s.candles[t.entryIndex].close),b=y(s.candles[t.exitIndex].close),won=t.pnl>=0?UP:DOWN;return <g key={i} className="trade-mark"><line x1={x(t.entryIndex)} x2={x(t.exitIndex)} y1={a} y2={b} stroke={YOU} strokeWidth="1.5" strokeDasharray="4 3"/><circle cx={x(t.entryIndex)} cy={a} r="5.5" fill={YOU} stroke="#ffffff"/><rect x={x(t.exitIndex)-5} y={b-5} width="10" height="10" fill={won} stroke="#ffffff"/></g>})}
  {state.position?(()=>{const p=state.position,a=y(s.candles[p.entryIndex].close),b=y(s.candles[state.index].close);return <g className="trade-mark"><line x1={x(p.entryIndex)} x2={x(state.index)} y1={a} y2={b} stroke={YOU} strokeWidth="1.5" strokeDasharray="4 3" strokeOpacity=".7"/><circle className="live-dot" cx={x(p.entryIndex)} cy={a} r="5.5" fill={YOU} stroke="#ffffff"/></g>})():null}
 </svg>;
}
/** The reveal chart: the same candles with the indicators Meeple used and every trade it made. */
type Pane='rsi'|'macd'|'adx';
const PANES:{id:Pane;label:string;help:string}[]=[{id:'rsi',label:'RSI',help:'RSI measures momentum from 0 to 100. Above 70 is stretched up, below 30 is stretched down.'},{id:'macd',label:'MACD',help:'The MACD histogram is above zero when short-term momentum is up and below zero when it is down. Growing bars mean momentum is building.'},{id:'adx',label:'ADX',help:'ADX measures how strong the trend is, whichever way it points. Under 20 usually means a choppy market, so Meeple skips VWAP Reclaim trades there.'}];
/** The lower chart: one momentum or trend indicator, on the same time axis as the candles. */
function Lower({s,pane,focus}:{s:Session;pane:Pane;focus:number|null}) {
 const end=s.candles.length-1,{x}=scale(s,end),grid=(v:number,label:string,yy:(n:number)=>number)=><g key={label}><line x1="42" x2="875" y1={yy(v)} y2={yy(v)} stroke="#e2e6ee" strokeDasharray="3 6"/><text x="888" y={yy(v)+4} fill="#5f6776" fontSize="10">{label}</text></g>;
 const title=pane==='rsi'?'RSI (MOMENTUM)':pane==='macd'?'MACD HISTOGRAM (MOMENTUM)':'ADX (TREND STRENGTH)';
 let body;
 if(pane==='macd'){const top=Math.max(...s.candles.map(c=>Math.abs(c.macd??0)),.01),yy=(v:number)=>46-(v/top)*34,w=Math.max(1,Math.min(10,520/s.candles.length));body=<>{grid(0,'0',yy)}{s.candles.map((c,i)=><rect key={i} x={x(i)-w/2} y={Math.min(yy(c.macd??0),46)} width={w} height={Math.max(.5,Math.abs(yy(c.macd??0)-46))} fill={(c.macd??0)>=0?UP:DOWN} fillOpacity=".8"/>)}</>}
 else{const hi=pane==='adx'?Math.max(50,...s.candles.map(c=>c.adx??0)):100,yy=(v:number)=>78-(v/hi)*70,field=(c:Session['candles'][number])=>pane==='adx'?c.adx??0:c.rsi??50;body=<>{pane==='rsi'?[grid(70,'70',yy),grid(30,'30',yy)]:[grid(20,'20',yy),grid(40,'40',yy)]}<polyline points={s.candles.map((c,i)=>`${x(i).toFixed(1)},${yy(field(c)).toFixed(1)}`).join(' ')} fill="none" stroke={pane==='adx'?MEEPLE:'#2f62d6'} strokeWidth="1.5"/></>}
 return <svg className="rsi-chart" viewBox="0 0 940 86" role="img" aria-label={title}><text x="46" y="12" fill="#6a7282" fontSize="10">{title}</text>{body}{focus!==null?<line x1={x(focus)} x2={x(focus)} y1="4" y2="84" stroke="#1c2130" strokeOpacity=".5"/>:null}</svg>;
}
function MindChart({s,focus}:{s:Session;focus:number|null}) {
 const end=s.candles.length-1,{y,x}=scale(s,end),[pane,setPane]=useState<Pane>('rsi'),has=(f:'macd'|'adx')=>s.candles.some(c=>c[f]!==undefined),panes=PANES.filter(p=>p.id==='rsi'||has(p.id as 'macd'|'adx'));
 return <div className="mind-chart"><svg className="replay-chart" viewBox="0 0 940 310" role="img" aria-label={`${s.underlying} with Meeple's indicators and trades`}>
  <Candles s={s} upto={end}/>
  <polyline points={line(s,end,'vwap')} fill="none" stroke="#6f5fcf" strokeWidth="1.5"/><polyline points={line(s,end,'ema9')} fill="none" stroke="#2f62d6" strokeWidth="1.2"/><polyline points={line(s,end,'ema21')} fill="none" stroke={MEEPLE} strokeWidth="1.2"/>
  {focus!==null?<line x1={x(focus)} x2={x(focus)} y1="24" y2="260" stroke="#1c2130" strokeOpacity=".5"/>:null}
  {(s.plays||[]).map((p,i)=>{const c=p.kind==='CALL'?UP:DOWN,a=y(s.candles[p.entryIndex].close),b=y(s.candles[p.exitIndex].close);return <g key={i}><line x1={x(p.entryIndex)} x2={x(p.exitIndex)} y1={a} y2={b} stroke="#1c2130" strokeWidth="1.5" strokeDasharray="4 3"/><path d={p.kind==='CALL'?`M${x(p.entryIndex)} ${a+8}l-7 12h14z`:`M${x(p.entryIndex)} ${a-8}l-7 -12h14z`} fill={c}/><rect x={x(p.exitIndex)-5} y={b-5} width="10" height="10" fill={p.pnl>=0?UP:DOWN} stroke="#ffffff"/><text x={x(p.entryIndex)} y={p.kind==='CALL'?a+32:a-24} textAnchor="middle" fill="#1c2130" fontSize="10">BUY {p.kind}</text><text x={x(p.exitIndex)} y={b-10} textAnchor="middle" fill="#1c2130" fontSize="10">SELL</text></g>})}
 </svg>
 <Lower s={s} pane={pane} focus={focus}/>
 {panes.length>1?<div className="pane-tabs" role="group" aria-label="Indicator under the chart">{panes.map(p=><button type="button" key={p.id} aria-pressed={p.id===pane} onClick={()=>setPane(p.id)}>{p.label}</button>)}<span>{PANES.find(p=>p.id===pane)!.help}</span></div>:null}
 <div className="chart-legend"><span style={{color:'#6f5fcf'}}>● VWAP</span><span style={{color:'#2f62d6'}}>● 9 EMA (5-min)</span><span style={{color:MEEPLE}}>● 21 EMA (5-min)</span><span>▲ Buy call</span><span>▼ Buy put</span><span>■ Sell</span></div></div>;
}
function CheckList({checks}:{checks:Check[]}) {
 return <div className="check-list">{checks.map(c=><div className={c.ok?'yes':'no'} key={c.voice}><span className="check-mark">{c.ok?'✓':'✕'}</span><div><b>{c.voice} · {c.job}</b><p>{c.text}</p><small>{c.detail}</small></div></div>)}</div>;
}
function Mind({s,you}:{s:Session;you:number}) {
 const plays=s.plays||[],[open,setOpen]=useState(0),total=plays.reduce((a,p)=>a+p.pnl,0),wins=plays.filter(p=>p.pnl>0).length,p:Play|undefined=plays[open];
 return <section className="mind" id="mind" aria-label="How Meeple played it"><div className="eyebrow">THE REVEAL</div><h2>How Meeple played it</h2><p className="mind-intro">Meeple runs four tested playbooks. It only trades when the other indexes agree and the trend is strong enough, and it checks every trade from six angles before it buys. It decides on closed 5-minute candles and can’t see what comes next.</p>
  <div className="mind-score"><div><span>You</span><b className={you>=0?'positive':'negative'}>{pct(you)}</b></div><div><span>Meeple</span><b className={total>=0?'positive':'negative'}>{pct(total/s.initialCapital*100)}</b></div><div><span>Meeple’s trades</span><b>{plays.length}</b></div><div><span>Won</span><b>{wins} of {plays.length}</b></div></div>
  <MindChart s={s} focus={p?p.entryIndex:null}/>
  {plays.length>1?<div className="mind-tabs" role="group" aria-label="Choose a trade">{plays.map((x,i)=><button type="button" key={i} aria-pressed={i===open} onClick={()=>setOpen(i)}>Trade {i+1} · {s.candles[x.entryIndex].timeStr}</button>)}</div>:null}
  {p?<div className="mind-trade" key={open}><div className="mind-step"><span className="step-time">{s.candles[p.entryIndex].timeStr}</span><div><span className="setup-tag">{p.setup}</span><h3>Bought {p.contracts} ${p.strike} {p.kind==='CALL'?'calls':'puts'} at {money(p.entryPrice)}</h3><p>It planned to sell at {p.targetLevel.toFixed(2)} for profit, or at {p.stopLevel.toFixed(2)} if it was wrong.</p></div></div>
   {p.thesis?<div className="thesis"><div className={`conviction level-${p.thesis.conviction.level.toLowerCase()}`}><span>Conviction</span><b>{p.thesis.conviction.level}</b><div className="meter" aria-hidden="true">{p.checks.map(c=><i key={c.voice} className={c.ok?'on':''}/>)}</div><small>{p.thesis.conviction.agree} of {p.thesis.conviction.of} views agree</small></div><div><h4>Meeple’s thesis</h4><p>{p.thesis.summary}</p><p className="invalid"><b>What would prove it wrong:</b> {p.thesis.invalidation}</p></div></div>:null}
   {p.thesis?<dl className="plan-grid"><div><dt>Entry</dt><dd>{(p.entryLevel??s.candles[p.entryIndex].close).toFixed(2)}</dd></div><div><dt>Target</dt><dd className="positive">{p.targetLevel.toFixed(2)}</dd></div><div><dt>Stop</dt><dd className="negative">{p.stopLevel.toFixed(2)}</dd></div><div><dt>Reward to risk</dt><dd>{p.thesis.plan.rr.toFixed(1)} to 1</dd></div><div><dt>Spent</dt><dd>{money(p.thesis.plan.cost)}</dd></div><div><dt>If the stop hits</dt><dd className="negative">about −{money(p.thesis.plan.risk)}</dd></div><div><dt>If the target hits</dt><dd className="positive">about +{money(p.thesis.plan.reward)}</dd></div></dl>:null}
   <CheckList checks={p.checks}/>
   {p.story?.length?<ol className="mind-story">{p.story.map((e,i)=><li key={i}><span>{s.candles[e.index]?.timeStr}</span>{e.text}</li>)}</ol>:null}
   <div className="mind-step"><span className="step-time">{s.candles[p.exitIndex].timeStr}</span><div><h3>Sold at {money(p.exitPrice)} · <span className={p.pnl>=0?'positive':'negative'}>{signed(p.pnl)}</span></h3><p>{p.review||`${EXIT[p.reason]}.`}</p></div></div></div>:null}
  {s.passes?.length?<details className="mind-passes"><summary>Trades Meeple saw but skipped ({s.passes.length})</summary>{s.passes.map(x=><div key={x.index+x.setup+x.kind} className="pass"><h4>{s.candles[x.index].timeStr} · {x.setup} {x.kind==='CALL'?'call':'put'}</h4><p>Meeple skipped it because {(x.reasons||[]).join(', and ')}.</p><small>{x.checks.filter(c=>c.ok).length} of {x.checks.length} views agreed.</small></div>)}</details>:null}
 </section>;
}
interface Scene {id:string;label:string}
interface Last {date:string;trades:number;wins:number;meeple:number;market:number;beat:boolean}
function LastSession({last}:{last:Last}) {
 return <section className="last-session" aria-label="Meeple against the market last session"><div><span className="eyebrow">LAST SESSION · {last.date}</span><h2>{!last.trades?'Meeple stayed out of the market.':last.beat?'Meeple beat the market.':'The market beat Meeple.'}</h2><p>{last.trades?`Every trade counted: ${last.trades} ${last.trades===1?'trade':'trades'}, ${last.wins} won.`:'None of its setups appeared, so it made no trades.'}</p></div><div className="last-score"><div><span>Meeple</span><b className={last.meeple>=0?'positive':'negative'}>{pct(last.meeple)}</b></div><div><span>Market (SPY)</span><b className={last.market>=0?'positive':'negative'}>{pct(last.market)}</b></div></div></section>;
}
function Game({session:s,scenes,scene,bestOnly,last,onScene}:{session:Session;scenes:Scene[];scene:string;bestOnly:boolean;last:Last|null;onScene:(id:string)=>void}) {
 const [state,setState]=useState<State>(()=>initial(s)),[playing,setPlaying]=useState(false),[speed,setSpeed]=useState(1),[shared,setShared]=useState(''),[showResult,setShowResult]=useState(true);
 const [size,setSize]=useState(1),[stop,setStop]=useState(''),[target,setTarget]=useState('');
 const dialog=useRef<HTMLDialogElement>(null),mind=useRef<HTMLDivElement>(null);
 // A fill notice each time you buy or sell, including when a stop or target sells for you.
 const [notice,setNotice]=useState<{id:number;text:string;tone:string}|null>(null),seen=useRef({trades:0,open:false});
 useEffect(()=>{const was=seen.current,t=state.trades[state.trades.length-1],p=state.position;
  if(state.trades.length>was.trades&&t)setNotice({id:Date.now(),tone:t.pnl>=0?'up':'down',text:`Sold ${plural(t.contracts,t.kind)} at ${money(t.exitPrice)} at ${s.candles[t.exitIndex].timeStr} · ${signed(t.pnl)}${t.reason==='manual'?'':` · ${WHY[t.reason]}`}`});
  else if(p&&!was.open)setNotice({id:Date.now(),tone:'you',text:`Bought ${plural(p.contracts,p.kind)} at ${money(p.entryPrice)} at ${s.candles[p.entryIndex].timeStr}`});
  seen.current={trades:state.trades.length,open:!!p};
 },[state.trades,state.position,s]);
 const result=accountReturn(s,state),bot=benchmark(s),botReturn=meepleReturn(s),outcome=outcomeOf(state,result,botReturn),c=s.candles[state.index],sim=s.dataSource==='simulated',mock=s.dataSource==='mock',hasMind=!!s.plays?.length;
 const headline=outcome==='win'?'You beat Meeple.':outcome==='tie'?'A perfect tie.':outcome==='sat out'?'You sat this one out.':'Meeple takes this one.';
 const budget=s.maxBudget??s.initialCapital,best=Math.max(maxContracts(s,state,'CALL'),maxContracts(s,state,'PUT'),1),p=state.position;
 useEffect(()=>{if(!playing||state.done)return;const id=window.setInterval(()=>setState(x=>step(s,x)),1000/speed);return()=>window.clearInterval(id)},[playing,state.done,speed,s]);
 useEffect(()=>{const pause=()=>{if(document.hidden)setPlaying(false)};document.addEventListener('visibilitychange',pause);return()=>document.removeEventListener('visibilitychange',pause)},[]);
 useEffect(()=>{if(state.done&&showResult){dialog.current?.showModal()}else dialog.current?.close()},[state.done,showResult]);
 function reset(){setPlaying(false);setState(initial(s));setShowResult(true);setShared('');setNotice(null);seen.current={trades:0,open:false}}
 function reveal(){setShowResult(false);setTimeout(()=>mind.current?.scrollIntoView({behavior:'smooth',block:'start'}),60)}
 function share(){return `Meeple ${s.name}, ${s.dateLabel}\nYou: ${pct(result)} · Meeple: ${pct(botReturn)}\n${outcome==='win'?'I beat Meeple!':outcome==='tie'?'A tie.':'Next time, Meeple.'}\nPractice money\nhttps://themeeple.vercel.app/challenge`}
 async function copy(){try{await navigator.clipboard.writeText(share());setShared('Result copied')}catch{setShared('Copy unavailable.')}}
 const unrealized=p?(price(s,state.index,p.kind)-p.entryPrice)*p.contracts*s.multiplier:0;
 return <div className="arena">
  <header className="arena-heading"><div><h1>{scene==='demo'?'Guest demo':'Can you beat Meeple?'}</h1><p>{scene==='demo'?'One fixed practice session with sample prices. Play it, then see how Meeple played it. Nothing is saved.':bestOnly?(last&&scenes.some(x=>x.label.includes(last.date))?'Trade Meeple’s last session or its best trades from the last 7 days. Then see how it played them.':'These are Meeple’s best trades from the last 7 days. Trade the same hour, then see how it played it.'):'Trade this hour first. Then see how Meeple played it.'}</p></div><span className="sample-badge">{mock?'SAMPLE SESSION':sim?'REAL CANDLES · SIMULATED OPTIONS':'RECORDED SESSION'}</span></header>
  {last?<LastSession last={last}/>:null}
  {scenes.length>1?<div className="scene-picker" role="group" aria-label="Choose a scene">{scenes.map(x=><button type="button" key={x.id} aria-pressed={x.id===scene} onClick={()=>onScene(x.id)}>{x.label}</button>)}</div>:null}
  <div className="arena-workspace"><div className="arena-left"><section className="chart-panel"><div className="chart-heading"><div><b>{s.underlying}</b><span>{s.dateLabel} · 1-minute candles</span></div><div><strong>{money(c.close)}</strong><span>{c.timeStr}{mock?'':' ET'}</span></div></div><Chart s={s} state={state}/><div className="chart-legend"><span><i className="up-dot"/> Rising</span><span><i className="down-dot"/> Falling</span>{c.vwap?<span style={{color:'#6f5fcf'}}>● VWAP</span>:null}{state.trades.length||p?<span style={{color:YOU}}>● You bought ■ You sold</span>:null}</div></section>
  <section className="playback"><div className="playback-buttons"><button className="btn primary" disabled={state.done} onClick={()=>setPlaying(x=>!x)}>{playing&&!state.done?'Ⅱ Pause':'▶ Play'}</button><button className="btn" disabled={playing||state.done} onClick={()=>setState(x=>step(s,x))}>+1 min</button><select aria-label="Playback speed" value={speed} onChange={e=>setSpeed(Number(e.target.value))}><option value={1}>Normal</option><option value={5}>Fast</option><option value={10}>Fastest</option></select></div><div className="replay-progress"><progress aria-label="Replay progress" value={state.index-s.startIndex+1} max={s.candles.length-s.startIndex}/><span>{state.index-s.startIndex+1} / {s.candles.length-s.startIndex}</span></div><button className="text-button" onClick={reset}>Restart</button></section></div>
  <aside className="order-panel"><div className="desk-stats"><div><span>Account</span><b>{money(equity(s,state))}</b></div><div><span>Your return</span><b className={result>=0?'positive':'negative'}>{pct(result)}</b></div></div>
  <p className="fill-notice" role="status" aria-live="polite">{notice?<span key={notice.id} className={`fill-${notice.tone}`}>{notice.text}</span>:null}</p>
  {!p?<><div className="desk-size"><label htmlFor="desk-contracts">Contracts <small>up to {money(budget).replace('.00','')}</small></label><div><button type="button" aria-label="One fewer contract" disabled={size<=1} onClick={()=>setSize(n=>Math.max(1,n-1))}>−</button><input id="desk-contracts" type="number" inputMode="numeric" min={1} max={best} value={size} onChange={e=>setSize(Math.max(1,Math.floor(Number(e.target.value)||1)))}/><button type="button" aria-label="One more contract" disabled={size>=best} onClick={()=>setSize(n=>Math.min(best,n+1))}>+</button><button type="button" className="desk-max" onClick={()=>setSize(best)}>Max</button></div></div>
  
  <div className="desk-buy">{(['CALL','PUT'] as Kind[]).map(kind=>{const each=price(s,state.index,kind,'buy'),max=maxContracts(s,state,kind),qty=Math.min(size,max);return <button type="button" className={`btn buy-${kind.toLowerCase()}`} key={kind} disabled={state.done||qty<1} onClick={()=>setState(x=>buy(s,x,kind,qty,{stopPct:null,targetPct:null}))}><span>{kind==='CALL'?'▲ Buy Call':'▼ Buy Put'}</span><small>{qty} × {money(each)} = {money(each*qty*s.multiplier)}</small></button>})}</div><p className="desk-hint">Call if you think {s.underlying} goes up. Put if you think it goes down.</p></>
  :<div className="position"><div><span>Holding</span><b>{p.contracts} × {p.kind}</b></div><div><span>Bought</span><b>{s.candles[p.entryIndex].timeStr} at {money(p.entryPrice)}</b></div><div><span>Profit / loss</span><b className={unrealized>=0?'positive':'negative'}>{signed(unrealized)}</b></div><button className="btn close-trade" disabled={state.done} onClick={()=>setState(x=>close(s,x))}>Close Position</button></div>}
  </aside></div>
  <section className="trade-log"><h2>Your trades</h2>{state.trades.length||p?<TradeRows trades={state.trades} session={s} open={p} now={state.index}/>:<p className="muted">No trades yet. Each time you buy and sell, the times and prices show up here and on the chart.</p>}</section>
  {!state.done?<section className="bot-sealed" id="mind"><span>◇</span><div><h2>Meeple’s plan is sealed.</h2><p>Finish the scene to see what Meeple bought, when it sold, and why.</p></div></section>:<div ref={mind}>{hasMind?<Mind s={s} you={result}/>:<section className="trade-log"><h3>Meeple’s trade</h3><TradeRows trades={[bot]} session={s}/></section>}</div>}
  <details className="arena-notes"><summary>About this game</summary><p>{sim?'The candles are real market data. Option prices are simulated from those candles and that day’s VIX, with a small spread when you buy and sell. Your trades fill at the next candle’s price.':'This is a fixed sample with made-up prices.'}</p>{bestOnly?<p>Apart from the last session, these scenes are hand-picked because Meeple made money in them. It also has plenty of losing hours that aren’t shown here, so they don’t reflect its overall record.</p>:null}{last?<p>The last session score counts every Meeple trade that day against simply holding SPY. It’s hypothetical, based on simulated option prices and a $5,000 practice account, and one day says little about future results.</p>:null}{hasMind?<p>Meeple here is a rule-based replay strategy built for this game. It decides on closed 5-minute candles with no knowledge of what comes next. It often loses, its results here are hypothetical, and they are separate from the paper bot’s record on the Dashboard.</p>:null}<p>Nothing here submits a real order. Educational simulation only, not investment advice.</p></details>
  <dialog ref={dialog} className="result-dialog" aria-labelledby="replay-result-title" onCancel={()=>setShowResult(false)} onClose={()=>{if(state.done)setShowResult(false)}}><div className="result-symbol">{outcome==='win'?'↗':outcome==='tie'?'＝':'◇'}</div><h2 id="replay-result-title">{headline}</h2>{outcome==='sat out'?<p>You have to make a trade to beat Meeple.</p>:null}<div className="head-to-head"><div><span>YOU</span><strong>{pct(result)}</strong></div><span>VS</span><div><span>MEEPLE</span><strong>{pct(botReturn)}</strong></div></div><div className="result-actions"><button className="btn primary" onClick={reveal}>See how Meeple played it →</button><button className="btn" onClick={copy}>Copy result</button><button className="text-button" onClick={reset}>Play again</button></div><p role="status">{shared}</p><small>Practice money only</small></dialog>
 </div>;
}
export default function MeepleDemo(){
 const [session,setSession]=useState<Session|null>(null),[error,setError]=useState(false);
 useEffect(()=>{const controller=new AbortController();fetch('/sessions/sample-001.json',{signal:controller.signal}).then(r=>{if(!r.ok)throw Error('Demo unavailable');return r.json()}).then(data=>setSession(validateSession({...data,initialCapital:10000}))).catch(e=>{if(e.name!=='AbortError')setError(true)});return()=>controller.abort()},[]);
 return session?<Game session={session} scenes={[]} scene="demo" bestOnly={false} last={null} onScene={()=>{}}/>:<div className="arena loading" role="status">{error?'Demo unavailable. Please reload.':'Loading the demo…'}</div>;
}
