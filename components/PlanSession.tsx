"use client";
import {useEffect,useMemo,useState} from 'react';
import PlayChart,{type Level} from './PlayChart';
import {type Bar,type Fill,series,clock,closedTrades} from './indicators';

// The plan a player makes before a session: which way they lean, the prices they care about,
// what would make them trade, and their own risk rules. It is a note to self, never an order.
export type Bias='up'|'down'|'wait'|'';
export const KINDS=['Resistance','Support','Entry','Target','Stop','Watch'] as const;
export type Kind=typeof KINDS[number];
export interface Plan {bias:Bias;levels:{price:number;kind:Kind}[];trigger:string;budget:number|null;exit:number|null}
export const EMPTY_PLAN:Plan={bias:'',levels:[],trigger:'',budget:null,exit:null};
const COLOR:Record<Kind,string>={Resistance:'#b4433c',Support:'#1f7a5c',Entry:'#2f62d6',Target:'#6a55d8',Stop:'#985708',Watch:'#535b6c'};
const HELP:Record<Kind,string>={Resistance:'a ceiling price has struggled to break',Support:'a floor price has bounced from',Entry:'where you’d get in',Target:'where you’d take profit',Stop:'where your idea is wrong',Watch:'a price to keep an eye on'};
const tone=(k:Kind)=>`var(--lv-${k.toLowerCase()})`;
export const levelLines=(p:Plan|null):Level[]=>(p?.levels??[]).map(l=>({price:l.price,label:l.kind,color:COLOR[l.kind],tone:tone(l.kind)}));
export const planParts=(p:Plan)=>[!!p.bias,p.levels.length>0,!!p.trigger.trim(),p.budget!==null||p.exit!==null];
const BIAS:Record<Exclude<Bias,''>,string>={up:'Up, so calls',down:'Down, so puts',wait:'Wait and see'};
const IDEAS:Record<string,string[]>={
 up:['Buy a call if price breaks above today’s high','Buy a call if price dips to VWAP and holds','Buy a call on a clean break of my resistance level'],
 down:['Buy a put if price breaks below today’s low','Buy a put if price loses VWAP and can’t get back','Buy a put if price fails at my resistance level'],
 wait:['Wait for the first 10 minutes, then decide','Only trade a clean break of a level I marked','Stay out unless the trend lines agree'],
 '':['Pick a direction above for ideas, or write your own'],
};
const USD0=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}),money0=(v:number)=>USD0.format(v);
const signedPct=(v:number)=>`${v>=0?'+':''}${v.toFixed(2)}%`;

function Choice<T extends string|number|null>({label,value,options,onChange}:{label:string;value:T;options:[T,string][];onChange:(v:T)=>void}){
 const id=`pp-${label.replace(/\W+/g,'-')}`;
 return <div className="pl-field"><span className="pl-label" id={id}>{label}</span><div className="pl-seg" role="radiogroup" aria-labelledby={id}>{options.map(([v,text])=><button key={String(v)} type="button" role="radio" aria-checked={v===value} onClick={()=>onChange(v)}>{text}</button>)}</div></div>;
}

/** Step 2 of 3: the day so far, then the player's plan, then a countdown into the live session. */
export function PlanStep({symbol,dateText,start,duration,speed,preview,premarket,premarketSource,note,plan,onPlan,onBack,onStart,busy}:{symbol:string;dateText:string;start:number|null;duration:number;speed:number;preview:Bar[]|null;premarket:Bar[];premarketSource?:string;note:string;plan:Plan;onPlan:(p:Plan)=>void;onBack:()=>void;onStart:()=>void;busy:boolean}){
 const [count,setCount]=useState<number|null>(null),[typed,setTyped]=useState('');
 const s=useMemo(()=>preview&&preview.length?series(preview):null,[preview]);
 useEffect(()=>{if(count===null)return;if(count===0){setCount(null);onStart();return}const t=window.setTimeout(()=>setCount(c=>c===null?null:c-1),800);return()=>window.clearTimeout(t)},[count]);
 const go=()=>{if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)onStart();else setCount(3)};
 const day=preview&&preview.length?(()=>{const last=preview[preview.length-1],i=preview.length-1;return {open:preview[0].open,high:Math.max(...preview.map(b=>b.high)),low:Math.min(...preview.map(b=>b.low)),last:last.close,change:(last.close/preview[0].open-1)*100,vwap:s?.vwap[i]??null,range:s?.range??null}})():null;
 const pm=premarket.length?{high:Math.max(...premarket.map(b=>b.high)),low:Math.min(...premarket.map(b=>b.low))}:null;
 const charted=!!preview&&(preview.length>1||!!pm);
 const set=(p:Partial<Plan>)=>onPlan({...plan,...p});
 const add=(price:number,kind?:Kind)=>{if(!Number.isFinite(price)||price<=0||plan.levels.length>=6||plan.levels.some(l=>Math.abs(l.price-price)<.01))return;set({levels:[...plan.levels,{price:Math.round(price*100)/100,kind:kind??(day?(price>=day.last?'Resistance':'Support'):'Watch')}].sort((a,b)=>b.price-a.price)})};
 const parts=planParts(plan),done=parts.filter(Boolean).length;
 const quick:[string,number,Kind|undefined][]=[...(pm?[['Premarket high',pm.high,undefined],['Premarket low',pm.low,undefined]] as [string,number,undefined][]:[]),...(day?[['Today’s high',day.high,'Resistance'],['Today’s low',day.low,'Support']] as [string,number,Kind][]:[]),...(day?.vwap!=null?[['VWAP',day.vwap,'Watch'] as [string,number,Kind]]:[]),...(day?.range?[['Opening-range high',day.range.high,'Watch'] as [string,number,Kind],['Opening-range low',day.range.low,'Watch'] as [string,number,Kind]]:[])];
 const startText=start?clock(start):'';
 return <section className="pl-plan" aria-labelledby="pl-plan-title">
  <ol className="pl-stepper" aria-label="Steps"><li className="pl-done"><span>1</span>Choose</li><li className="pl-now" aria-current="step"><span>2</span>Plan</li><li><span>3</span>Play</li></ol>
  <header className="pl-plan-head"><div><p className="pl-eyebrow">Before you start</p><h1 id="pl-plan-title">Plan your session</h1><p>{symbol} · {dateText} · starts {startText} ET · {duration} minutes at {speed/60} candle{speed===60?'':'s'}/sec. Read the day so far, mark what matters, then press start.</p></div><button type="button" className="pl-link" onClick={onBack}>← Change session</button></header>
  <div className="pl-plan-grid">
   <div className="pl-plan-left">
    {day?<dl className="pl-daystats" aria-label="The day so far">
     <div><dt>Open</dt><dd>{day.open.toFixed(2)}</dd></div><div><dt>High</dt><dd>{day.high.toFixed(2)}</dd></div><div><dt>Low</dt><dd>{day.low.toFixed(2)}</dd></div><div><dt>At {startText}</dt><dd>{day.last.toFixed(2)}</dd></div><div><dt>Since the open</dt><dd className={day.change>=0?'pl-up':'pl-down'}>{signedPct(day.change)}</dd></div>{day.vwap!=null?<div><dt>VWAP</dt><dd>{day.vwap.toFixed(2)}</dd></div>:null}
     {pm?<><div className="pl-ds-pre"><dt>Premarket high</dt><dd>{pm.high.toFixed(2)}</dd></div><div className="pl-ds-pre"><dt>Premarket low</dt><dd>{pm.low.toFixed(2)}</dd></div></>:null}
    </dl>:null}
    {charted?<PlayChart bars={preview!} premarket={premarket} startIndex={preview!.length-1} endIndex={preview!.length-1} live={false} perSecond={1} whole ahead={duration} aheadLabel={`YOUR ${duration} MINUTES START HERE`} lookLabel="EARLIER TODAY" symbol={symbol} dateText={dateText} label={`${symbol} from ${pm?'premarket':'the open'} to ${startText} ET, with your marked levels`} marks={[]} levels={levelLines(plan)} onPick={p=>add(p)}/>
     :<div className="pl-card pl-nopreview"><h2>The day so far</h2><p>{note||(preview?'This session starts at the open, so there are no earlier candles today, and premarket isn’t recorded for this day. Plan from your bias and your rules.':'Loading the day so far…')}</p></div>}
    {charted&&!pm&&premarketSource!=='late'?<p className="pl-hint">Premarket candles aren’t recorded for this day.</p>:pm&&premarketSource==='yahoo'?<p className="pl-hint">Premarket candles are mostly from Yahoo Finance. The session uses the game’s recorded prices, so the two can differ by a few cents.</p>:null}
   </div>
   <div className="pl-card pl-planform">
    <div className="pl-plan-meter"><span>Your plan</span><div aria-hidden="true">{parts.map((p,i)=><i key={i} className={p?'on':''}/>)}</div><b>{done} of 4</b></div>
    <section><h2><span>1</span>Which way do you lean?</h2>
     <div className="pl-bias" role="radiogroup" aria-label="Which way do you lean?">{(['up','down','wait'] as const).map(b=><button key={b} type="button" role="radio" aria-checked={plan.bias===b} className={`pl-bias-${b}`} onClick={()=>set({bias:plan.bias===b?'':b})}><b aria-hidden="true">{b==='up'?'▲':b==='down'?'▼':'●'}</b>{BIAS[b]}</button>)}</div>
    </section>
    <section><h2><span>2</span>Mark your levels</h2>
     <p className="pl-note">{charted?'Click the chart to mark a price, or add one of these.':'Type a price to mark it.'} Your levels stay on the chart while you play.</p>
     {quick.length?<div className="pl-quick">{quick.map(([t,v,k])=><button key={t} type="button" disabled={plan.levels.some(l=>Math.abs(l.price-v)<.01)||plan.levels.length>=6} onClick={()=>add(v,k)}>+ {t} <small>{v.toFixed(2)}</small></button>)}</div>:null}
     <form className="pl-addlevel" onSubmit={e=>{e.preventDefault();add(Number(typed));setTyped('')}}><label htmlFor="pl-typed" className="pl-sr">Price to mark</label><input id="pl-typed" type="number" inputMode="decimal" step="0.01" min="0" placeholder="Type a price" value={typed} onChange={e=>setTyped(e.target.value)}/><button type="submit" className="pl-btn pl-btn-soft pl-btn-small" disabled={!typed||plan.levels.length>=6}>Add</button></form>
     {plan.levels.length?<ul className="pl-levels">{plan.levels.map((l,i)=><li key={l.price}><i style={{background:tone(l.kind)}} aria-hidden="true"/><b>{l.price.toFixed(2)}</b><select aria-label={`What ${l.price.toFixed(2)} means`} value={l.kind} onChange={e=>set({levels:plan.levels.map((x,k)=>k===i?{...x,kind:e.target.value as Kind}:x)})}>{KINDS.map(k=><option key={k} value={k}>{k}</option>)}</select><small>{day?`${Math.abs(l.price-day.last).toFixed(2)} ${l.price>=day.last?'above':'below'} the price now · `:''}{HELP[l.kind]}</small><button type="button" aria-label={`Remove ${l.price.toFixed(2)}`} onClick={()=>set({levels:plan.levels.filter((_,k)=>k!==i)})}>×</button></li>)}</ul>:null}
    </section>
    <section><h2><span>3</span>What would make you trade?</h2>
     <label htmlFor="pl-trigger" className="pl-sr">Your trigger</label>
     <textarea id="pl-trigger" className="pl-textarea" rows={2} maxLength={160} placeholder="For example: buy a call if price breaks above today’s high" value={plan.trigger} onChange={e=>set({trigger:e.target.value})}/>
     <div className="pl-ideas">{IDEAS[plan.bias].map(t=><button key={t} type="button" disabled={!plan.bias} onClick={()=>set({trigger:t})}>{t}</button>)}</div>
    </section>
    <section><h2><span>4</span>Your risk rules</h2>
     <Choice label="Most I’ll spend on one trade" value={plan.budget} options={[[500,'$500'],[1000,'$1,000'],[2500,'$2,500'],[null,'No limit']]} onChange={v=>set({budget:v})}/>
     <Choice label="I’ll get out if a trade is down" value={plan.exit} options={[[20,'20%'],[30,'30%'],[50,'50%'],[null,'No rule']]} onChange={v=>set({exit:v})}/>
     <p className="pl-hint">These are reminders for you, not automatic orders. Closing a trade is still up to you.</p>
    </section>
   </div>
  </div>
  <div className="pl-plan-go"><button type="button" className="pl-btn pl-btn-soft" onClick={onBack}>Back</button><button type="button" className="pl-btn pl-btn-go" disabled={busy||count!==null||!start} onClick={go}>{done?'Start session':'Start without a plan'} <span aria-hidden="true">→</span></button></div>
  {count!==null?<div className="pl-count" role="dialog" aria-modal="true" aria-label="Session starting"><div><p>{symbol} · {startText} ET · {duration} minutes</p><b key={count} aria-live="assertive">{count}</b><p>{plan.bias?`Your lean: ${BIAS[plan.bias]}.`:'Trade what you see.'}{plan.levels.length?` ${plan.levels.length} level${plan.levels.length===1?'':'s'} marked.`:''}</p><button type="button" className="pl-btn pl-btn-soft pl-btn-small" autoFocus onClick={()=>setCount(null)}>Cancel</button></div></div>:null}
 </section>;
}

/** The plan beside the live chart, so the player can check themselves while the candles run. */
export function PlanCard({plan,budgetHit}:{plan:Plan|null;budgetHit?:boolean}){
 if(!plan||!planParts(plan).some(Boolean))return null;
 return <section className="pl-card pl-plancard" aria-labelledby="pl-plancard-title"><h2 id="pl-plancard-title">Your plan</h2>
  <div className="pl-planpills">{plan.bias?<span className={`pl-pill pl-pill-${plan.bias==='up'?'up':plan.bias==='down'?'down':'flat'}`}>{BIAS[plan.bias]}</span>:null}{plan.budget!==null?<span className={`pl-pill ${budgetHit?'pl-pill-down':'pl-pill-flat'}`}>Max {money0(plan.budget)} a trade</span>:null}{plan.exit!==null?<span className="pl-pill pl-pill-flat">Out at −{plan.exit}%</span>:null}{plan.levels.map(l=><span key={l.price} className="pl-pill pl-pill-level" style={{borderColor:tone(l.kind),color:tone(l.kind)}}>{l.kind} {l.price.toFixed(2)}</span>)}</div>
  {plan.trigger.trim()?<blockquote>{plan.trigger}</blockquote>:null}
 </section>;
}

/** After the session: what the market did against what the player planned. */
export function PlanReview({plan,bars,startIndex,symbol,fills}:{plan:Plan|null;bars:Bar[];startIndex:number;symbol:string;fills:Fill[]}){
 if(!plan||!planParts(plan).some(Boolean)||bars.length<=startIndex)return null;
 const session=bars.slice(startIndex),first=session[0],last=session[session.length-1],move=(last.close/first.close-1)*100,items:{tone:'yes'|'no'|'info';text:string}[]=[];
 if(plan.bias){const went=move>=.05?'up':move<=-.05?'down':'flat';items.push(plan.bias==='wait'?{tone:'info',text:`You planned to wait and see. ${symbol} went ${signedPct(move)} during your session.`}:{tone:went===plan.bias?'yes':'no',text:`You leaned ${plan.bias}. ${symbol} went ${signedPct(move)} during your session, so your read was ${went===plan.bias?'right':went==='flat'?'not tested: it barely moved':'wrong this time'}.`})}
 for(const l of plan.levels){const hit=session.find(b=>b.low<=l.price&&b.high>=l.price);items.push(hit?{tone:'yes',text:`${l.kind} ${l.price.toFixed(2)} was reached at ${clock(hit.time)}.`}:{tone:'info',text:`${l.kind} ${l.price.toFixed(2)} wasn’t reached. The closest price was ${Math.min(...session.map(b=>Math.min(Math.abs(b.high-l.price),Math.abs(b.low-l.price)))).toFixed(2)} away.`})}
 if(plan.exit!==null){const over=closedTrades(fills).filter(c=>c.pct<=-plan.exit!);items.push(over.length?{tone:'no',text:`${over.length} trade${over.length===1?'':'s'} closed past your −${plan.exit}% rule (worst ${Math.min(...over.map(c=>c.pct)).toFixed(0)}%).`}:{tone:'yes',text:`Every closed trade stayed inside your −${plan.exit}% rule.`})}
 if(plan.budget!==null){const orders=new Map<number,number>();fills.filter(f=>f.side==='buy'&&!f.automatic).forEach(f=>orders.set(f.time,(orders.get(f.time)??0)+f.price*f.quantity*100));const big=[...orders.values()].filter(v=>v>plan.budget!).length;items.push(big?{tone:'no',text:`${big} order${big===1?' was':'s were'} bigger than your ${money0(plan.budget)} limit.`}:{tone:'yes',text:`You kept every order under your ${money0(plan.budget)} limit.`})}
 return <div className="pl-planreview"><h3>How your plan went</h3><ul>{items.map((x,i)=><li key={i} className={`pl-pr-${x.tone}`}><span aria-hidden="true">{x.tone==='yes'?'✓':x.tone==='no'?'✕':'•'}</span>{x.text}</li>)}</ul>{plan.trigger.trim()?<p>Your trigger was: “{plan.trigger.trim()}”</p>:null}</div>;
}
