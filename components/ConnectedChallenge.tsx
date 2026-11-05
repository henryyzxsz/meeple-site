"use client";
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {Session as AuthSession} from '../ui-build/node_modules/@supabase/supabase-js';
import {formingCandle} from './candle-motion';
import MeepleDemo,{Candles} from './MeepleChallenge';
import type {Session,Candle} from './replay-engine';
import {supabase,gameRequest,command,timeET,type Run,type Setup,type Review,type Summary,type Fill,type Contract} from './meeple-client';
const money=(v:number)=>v.toLocaleString('en-US',{style:'currency',currency:'USD'});
const pct=(v:number)=>`${v>=0?'+':''}${v.toFixed(2)}%`;
const tone=(v:number)=>v>0?'up':v<0?'down':'flat';
const errorText=(e:unknown)=>e instanceof Error?e.message:'Something went wrong. Please try again.';
const INDEXES:[string,string][]=[['SPY','S&P 500 fund'],['QQQ','Nasdaq-100 fund'],['IWM','Russell 2000 fund']];
const YOU='#2f62d6',MEEPLE='#a8620c';
const shortDate=(d:string)=>{const t=new Date(d+'T12:00:00Z');return isNaN(+t)?d:t.toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'})};
const longDate=(d:string)=>{const t=new Date(d+'T12:00:00Z');return isNaN(+t)?d:t.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})};
// Option symbols look like SPY261103C00753000: underlying, expiry, C or P, strike × 1000.
function describe(symbol:string,contracts:Contract[]){
 const c=contracts.find(x=>x.symbol===symbol);
 if(c)return `${c.type==='call'?'Call':'Put'} $${c.strike} · ${shortDate(c.expiry)}`;
 const m=symbol.match(/^[A-Z]+(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/);
 return m?`${m[4]==='C'?'Call':'Put'} $${+m[5]/1000} · ${shortDate(`20${m[1]}-${m[2]}-${m[3]}`)}`:symbol;
}
const quoteNote=(c:Contract)=>!c.quote?'No quote':c.quote.tradable===false?'Stale':'';

function TradeTable({trades,contracts,label}:{trades:Fill[];contracts:Contract[];label:string}){
 if(!trades.length)return <p className="pl-empty">No trades in this session.</p>;
 return <div className="pl-table" role="region" aria-label={label} tabIndex={0}><table><thead><tr><th>Time (ET)</th><th>Contract</th><th>Action</th><th>Fill</th></tr></thead><tbody>{trades.map((t,i)=><tr key={i}><td>{timeET(t.time)}</td><td>{describe(t.contract,contracts)}</td><td><span className={`pl-side pl-${t.side}`}>{t.side==='buy'?'Buy':'Sell'} {t.quantity}</span>{t.automatic?<small> · closed at session end</small>:null}</td><td>{money(t.price)}</td></tr>)}</tbody></table></div>;
}
function LiveChart({run,review}:{run:Run;review:Review|null}){
 const [progress,setProgress]=useState(1);
 const latest=run.candles.at(-1)!;
 useLayoutEffect(()=>{if(run.status!=='active'||window.matchMedia('(prefers-reduced-motion: reduce)').matches){setProgress(1);return}let frame=0;const started=performance.now(),duration=Math.min(950,60000/run.speed);setProgress(0);let last=0;const tick=(now:number)=>{if(now-last>=32){setProgress(Math.min(1,(now-started)/duration));last=now}if(now-started<duration)frame=requestAnimationFrame(tick);else setProgress(1)};frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame)},[latest.time,run.status,run.speed]);
 const windowStart=Math.max(0,run.startIndex-10);
 const shown=run.candles.slice(windowStart);
 const candles=shown.map((b,i)=>({...b,minute:i,timeStr:timeET(b.time),callPrice:1,putPrice:1})) as Candle[];
 if(candles.length) candles[candles.length-1]=formingCandle(candles.at(-1)!,progress);
 const session={candles,startIndex:0} as Session;
 const lo=Math.min(...candles.map(c=>c.low)),hi=Math.max(...candles.map(c=>c.high)),pad=Math.max((hi-lo)*.08,.1),y=(v:number)=>250-(v-lo+pad)/(hi-lo+pad*2)*205,x=(i:number)=>48+i/Math.max(1,candles.length-1)*815;
 // Your fills are blue circles; Meeple's, shown only in the comparison, are amber diamonds.
 const marks=(trades:Fill[],who:'you'|'meeple')=>trades.map((t,i)=>{const at=candles.findIndex(c=>c.time===t.time);if(at<0)return null;const cx=x(at),cy=y(candles[at].close),r=t.side==='buy'?6:4.5;return <g key={who+i} className="trade-mark">{who==='you'?<circle cx={cx} cy={cy} r={r} fill={YOU} stroke="#fff" strokeWidth="1.5"/>:<rect x={cx-r} y={cy-r} width={r*2} height={r*2} transform={`rotate(45 ${cx} ${cy})`} fill={MEEPLE} stroke="#fff" strokeWidth="1.5"/>}<title>{`${who==='you'?'You':'Meeple'}: ${t.side} ${t.quantity} ${t.contract} at ${money(t.price)}, ${timeET(t.time)} ET`}</title></g>});
 return <svg className="replay-chart" viewBox="0 0 940 310" role="img" aria-label={`${run.index} candles${review?' with your trades and Meeple’s':' with your trades'}`}><Candles s={session} upto={candles.length-1}/>{marks(run.player.trades,'you')}{review?marks(review.meepleTrades,'meeple'):null}</svg>;
}
function ChartCard({run,review}:{run:Run;review:Review|null}){
 const last=run.candles.at(-1)!;
 return <section className="pl-card pl-chart"><div className="pl-chart-head"><div><b>{run.index}</b><span>{longDate(run.date)} · 1-minute candles</span></div><div><strong>{money(last.close)}</strong><span>{timeET(last.time)} ET</span></div></div><LiveChart run={run} review={review}/><div className="pl-legend"><span><i className="pl-dot-you"/>Your trades</span>{review?<span><i className="pl-dot-meeple"/>Meeple’s trades</span>:null}<span className="pl-legend-note">Historical prices · simulated fills</span></div></section>;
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

function ContractRows({name,legend,contracts,value,onPick,price}:{name:string;legend:string;contracts:Contract[];value:string;onPick:(s:string)=>void;price:'ask'|'bid'}){
 return <fieldset className="pl-contracts"><legend>{legend}</legend><div className="pl-rowhead" aria-hidden="true"><span>Strike</span><span>Expiry</span><span>Bid</span><span>Ask</span></div>
  {contracts.length?contracts.map(c=>{const note=quoteNote(c);return <label key={c.symbol} className={`pl-row${note?' pl-off':''}${c.symbol===value?' pl-on':''}`}><input type="radio" name={name} value={c.symbol} checked={c.symbol===value} disabled={!!note} onChange={()=>onPick(c.symbol)}/><span className="pl-strike">${c.strike}</span><span>{shortDate(c.expiry)}</span>{note?<em className="pl-flag" title="Can’t be traded right now">{note==='Stale'?'Stale quote':'No quote'}</em>:<><span className={price==='bid'?'pl-use':''}>{money(c.quote!.bid)}</span><span className={price==='ask'?'pl-use':''}>{money(c.quote!.ask)}</span></>}</label>}):<p className="pl-empty">No contracts available right now.</p>}
 </fieldset>;
}

function AccountGame({session}:{session:AuthSession}){
 const [index,setIndex]=useState('SPY'),[setup,setSetup]=useState<Setup|null>(null),[startIndex,setStartIndex]=useState(0),[duration,setDuration]=useState(60),[speed,setSpeed]=useState(60);
 const [run,setRun]=useState<Run|null>(null),[review,setReview]=useState<Review|null>(null),[summary,setSummary]=useState<Summary|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [kind,setKind]=useState('call'),[contract,setContract]=useState(''),[short,setShort]=useState(''),[spread,setSpread]=useState(false),[quantity,setQuantity]=useState(1),[showBrain,setShowBrain]=useState(true);
 const actionBusy=useRef(false),lock=useRef(false),runRef=useRef<Run|null>(null),mounted=useRef(true),pending=useRef<Record<string,unknown>|null>(null),setupRef=useRef<HTMLElement>(null),compareRef=useRef<HTMLElement>(null),brainRef=useRef<HTMLDivElement>(null);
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
  if(!await claimAction())return;setError('');
  const request=pending.current??{...payload,requestId:command()};pending.current=request;
  try{const next=await gameRequest<Run>(request);pending.current=null;accept(next);setReview(null)}catch(e){setError(errorText(e));if(!errorText(e).startsWith('Connection interrupted'))pending.current=null}finally{lock.current=false;actionBusy.current=false;setBusy(false)}
 }
 async function compare(){if(!run||!await claimAction())return;setError('');try{setReview(await gameRequest<Review>({action:'comparison',gameId:run.id}));window.setTimeout(()=>compareRef.current?.scrollIntoView({behavior:'smooth',block:'start'}),60)}catch(e){setError(errorText(e))}finally{lock.current=false;actionBusy.current=false;setBusy(false)}}
 const available=run?.contracts.filter(c=>c.type===kind)??[];
 const usable=available.filter(c=>!quoteNote(c));
 const chosen=usable.find(c=>c.symbol===contract)??usable[0];
 const shortChoices=usable.filter(c=>c.symbol!==chosen?.symbol);
 const shortChosen=shortChoices.find(c=>c.symbol===short)??shortChoices[0];
 const running=run?.status==='active',finished=run?.status==='finished';
 const times=setup?.startTimes.filter(t=>t.time+duration*60000<=(setup.startTimes.at(-1)?.time??0)+60*60000)??[];
 const selectedTime=times.find(t=>t.index===startIndex)??times[0];
 const blocked=busy||!!pending.current;
 const canOrder=!!chosen&&(!spread||!!shortChosen);
 // A rough guide from the quotes on screen. The server prices every fill, and only its numbers move your account.
 const estimate=chosen?.quote?(chosen.quote.ask-(spread&&shortChosen?.quote?shortChosen.quote.bid:0))*quantity*100:null;
 const elapsed=run?Math.min(run.durationMinutes,Math.max(0,Math.round((run.candles.at(-1)!.time-run.candles[run.startIndex].time)/60000))):0;
 const playerReturn=run?(run.player.equity/10000-1)*100:0;
 const positions=run?Object.entries(run.player.positions).filter(([,q])=>q!==0):[];
 const verdict=review?(review.result.playerReturn>review.result.meepleReturn?'win':review.result.playerReturn===review.result.meepleReturn?'tie':'lose'):'';
 const playAgain=()=>setupRef.current?.scrollIntoView({behavior:'smooth',block:'start'});

 const setupPanel=<section className="pl-card pl-setup" ref={setupRef} aria-labelledby="pl-setup-title"><p className="pl-eyebrow">{finished?'Play again':'New session'}</p><h2 id="pl-setup-title">{finished?'Play another session':'Choose your session'}</h2>
  <div className="pl-field"><span className="pl-label" id="pl-index-label">Index</span><div className="pl-indexes" role="radiogroup" aria-labelledby="pl-index-label">{INDEXES.map(([sym,name])=>{const saved=summary?.today.some(t=>t.index_symbol===sym),open=summary?.unlockedIndexes.includes(sym);return <button key={sym} type="button" role="radio" aria-checked={index===sym} onClick={()=>setIndex(sym)}><b>{sym}</b><small>{name}</small>{saved?<em>Saved today</em>:null}{open?<em className="pl-em-unlock">Unlocked</em>:null}</button>})}</div></div>
  <div className="pl-field-row"><div className="pl-field"><label className="pl-label" htmlFor="pl-start">Start time (ET)</label><select id="pl-start" className="pl-select" disabled={!setup} value={selectedTime?.index??''} onChange={e=>setStartIndex(Number(e.target.value))}>{times.map(t=><option key={t.index} value={t.index}>{timeET(t.time)}</option>)}</select></div>
  <Seg label="Length" value={duration} options={[[60,'60 min'],[90,'90 min'],[120,'120 min']]} onChange={setDuration}/></div>
  <Seg label="Speed" value={speed} options={[[60,'1 candle/sec'],[120,'2 / sec'],[300,'5 / sec']]} onChange={setSpeed}/>
  <p className="pl-recorded">{setup?<>Recorded market day: <b>{longDate(setup.date)}</b></>:'Loading the recorded market day…'}</p>
  <button type="button" className="pl-btn pl-btn-go" disabled={blocked||!setup||!selectedTime} onClick={()=>void mutate({action:'start',index,startIndex:selectedTime.index,durationMinutes:duration,speed})}>Start <span aria-hidden="true">→</span></button>
  <ul className="pl-rules"><li>You start with <b>$10,000</b>. Every new session resets it.</li><li>Each candle is one market minute. The session runs on its own and can’t be paused.</li><li>When your window ends, open positions close automatically.</li><li>Leaving the page resets the run. Saved results stay.</li></ul>
 </section>;

 return <div className="pl">
  <header className="pl-head"><div><p className="pl-eyebrow">Play</p><h1>Can you beat Meeple?</h1><p>Same recorded market. Same $10,000. Your decisions.</p></div><span className="pl-badge">Historical prices · simulated fills</span></header>
  {error||pending.current?<div className="pl-alert" role="alert"><span>{error||'An action didn’t finish.'}</span>{pending.current&&!busy?<button type="button" className="pl-btn pl-btn-soft" onClick={()=>void mutate(pending.current!)}>Retry that action</button>:null}</div>:null}

  {run&&running?<section className="pl-score" aria-label="Your account">
   <div className="pl-score-main"><span>Account value</span><b>{money(run.player.equity)}</b></div>
   <div><span>Return</span><b className={`pl-${tone(playerReturn)}`}>{pct(playerReturn)}</b></div>
   <div><span>Cash</span><b>{money(run.player.cash)}</b></div>
   <div><span>Started with</span><b>$10,000.00</b></div>
   <div className="pl-progress"><div className="pl-progress-top"><span>{run.index} · {elapsed} / {run.durationMinutes} market minutes</span><span>{run.speed/60} candle{run.speed===60?'':'s'}/sec · no pause</span></div><div className="pl-bar"><i style={{width:`${elapsed/run.durationMinutes*100}%`}}/></div></div>
   <button type="button" className="pl-btn pl-btn-soft pl-end" disabled={blocked} onClick={()=>void mutate({action:'finish',gameId:run.id})} title="Ends now and closes your positions. Early finishes aren’t saved as today’s result.">End early</button>
  </section>:null}

  {run&&finished?<section className="pl-card pl-result" aria-labelledby="pl-result-title">
   <p className="pl-eyebrow">Session complete · {run.index} · {longDate(run.date)}</p>
   <h2 id="pl-result-title">Your result</h2>
   <div className={`pl-bignum pl-${tone(run.result?.playerReturn??0)}`}>{pct(run.result?.playerReturn??0)}</div>
   <p className="pl-sub">Final account {money(run.player.equity)}, from $10,000.</p>
   <p className={`pl-saved${run.savedResult?.saved?' pl-saved-yes':''}`}>{run.savedResult?.saved?`Saved as today’s ${run.index} result.`:'Practice run, not saved. Your first full session per index each Eastern day is saved, and finishing early doesn’t use it up.'}</p>
   <div className="pl-actions">{!review?<button type="button" className="pl-btn pl-btn-go" disabled={busy} onClick={()=>void compare()}>See how you did against Meeple <span aria-hidden="true">→</span></button>:null}<button type="button" className="pl-btn pl-btn-soft" onClick={playAgain}>Play another session</button></div>
  </section>:null}

  {run&&finished&&review?<section className="pl-card pl-compare" ref={compareRef} aria-labelledby="pl-verdict">
   <h2 id="pl-verdict" className={`pl-verdict pl-v-${verdict}`}>{verdict==='win'?'You beat Meeple.':verdict==='tie'?'A tie.':'Meeple takes this one.'}</h2>
   <div className="pl-vs"><div className="pl-vs-you"><span>You</span><b>{pct(review.result.playerReturn)}</b></div><span className="pl-vs-mid">vs</span><div className="pl-vs-meeple"><span>Meeple</span><b>{pct(review.result.meepleReturn)}</b></div></div>
   <ChartCard run={run} review={review}/>
   <div className="pl-two"><div><h3><i className="pl-dot-you"/>Your trades</h3><TradeTable trades={review.playerTrades} contracts={run.contracts} label="Your trades"/></div><div><h3><i className="pl-dot-meeple"/>Meeple’s trades</h3>{review.meepleTrades.length?<TradeTable trades={review.meepleTrades} contracts={run.contracts} label="Meeple’s trades"/>:<p className="pl-empty">Meeple stayed in cash: no entry passed its checks during this window.</p>}</div></div>
   {review.meepleReview.length?<div className="pl-why"><h3>Why Meeple traded</h3><ul>{review.meepleReview.map((r,i)=><li key={i}><b>{describe(r.contract,run.contracts)}</b><span className={`pl-${tone(r.profit)}`}>{r.profit>=0?'+':'−'}{money(Math.abs(r.profit))}</span><p>{r.reason}</p></li>)}</ul></div>:null}
  </section>:null}

  {run&&running?<div className="pl-stage">
   <ChartCard run={run} review={null}/>
   <section className="pl-card pl-ticket" aria-labelledby="pl-ticket-title"><h2 id="pl-ticket-title">Place a trade</h2>
    <Seg label="Option" value={kind} options={[['call','Call · expects up'],['put','Put · expects down']]} onChange={v=>{setKind(v);setContract('');setShort('')}}/>
    <Seg label="Trade type" value={spread?'spread':'single'} options={[['single','Single option'],['spread','Vertical spread']]} onChange={v=>setSpread(v==='spread')}/>
    <ContractRows name="pl-buy" legend={spread?'Buy this contract':'Contract'} contracts={available} value={chosen?.symbol??''} onPick={setContract} price="ask"/>
    {spread?<ContractRows name="pl-sell" legend="Sell this contract" contracts={available.filter(c=>c.symbol!==chosen?.symbol)} value={shortChosen?.symbol??''} onPick={setShort} price="bid"/>:null}
    <div className="pl-qty"><label htmlFor="pl-qty">Quantity</label><div><button type="button" aria-label="One fewer" disabled={quantity<=1} onClick={()=>setQuantity(q=>Math.max(1,q-1))}>−</button><input id="pl-qty" type="number" inputMode="numeric" min={1} step={1} value={quantity} onChange={e=>setQuantity(Math.max(1,Math.floor(Number(e.target.value)||1)))}/><button type="button" aria-label="One more" onClick={()=>setQuantity(q=>q+1)}>+</button></div></div>
    {estimate!==null&&canOrder?<p className="pl-est">About {money(Math.abs(estimate))} at current quotes{spread?' (net)':''}. The server sets the actual fill.</p>:null}
    <button type="button" className={`pl-btn pl-btn-trade pl-${kind}`} disabled={blocked||!canOrder} onClick={()=>void mutate({action:'order',gameId:run.id,legs:[{contract:chosen!.symbol,side:'buy',quantity},...(spread?[{contract:shortChosen!.symbol,side:'sell',quantity}]:[])]})}>{spread?'Open spread':kind==='call'?'Buy call':'Buy put'}</button>
    <p className="pl-hint">Buys fill at the simulated ask, sells at the simulated bid. Stale or missing quotes can’t be traded.</p>
   </section>
  </div>:null}

  {run?<div className="pl-lower">
   <section className="pl-card pl-book" aria-labelledby="pl-book-title"><h2 id="pl-book-title">Your positions</h2>
    {positions.length?<ul className="pl-positions">{positions.map(([symbol,qty])=>{const c=run.contracts.find(x=>x.symbol===symbol);return <li key={symbol}><div><b>{qty>0?'Long':'Short'} {Math.abs(qty)} × {describe(symbol,run.contracts)}</b><small>{c?.quote?`Bid ${money(c.quote.bid)} · Ask ${money(c.quote.ask)}`:'No current quote'}</small></div>{running?<button type="button" className="pl-btn pl-btn-soft" disabled={blocked} onClick={()=>void mutate({action:'order',gameId:run.id,legs:[{contract:symbol,side:qty>0?'sell':'buy',quantity:Math.abs(qty)}]})}>Close</button>:null}</li>})}</ul>:<p className="pl-empty">{running?'No open positions. Pick a contract to start.':'No open positions.'}</p>}
    <h3>Your trades</h3><TradeTable trades={run.player.trades} contracts={run.contracts} label="Your trades this session"/>
   </section>
   <section className="pl-card pl-brain" aria-labelledby="pl-brain-title"><div className="pl-brain-head"><h2 id="pl-brain-title">Meeple’s Brain</h2><button type="button" className="pl-link" aria-expanded={showBrain} onClick={()=>setShowBrain(v=>!v)}>{showBrain?'Hide':'Show'}</button></div>
    <p className="pl-note">{run.strategyVersion==='meeple-game-active-v2'?'Active game strategy: it checks completed five-minute candles.':'Earlier game strategy.'} You’ll see what it’s thinking as the session runs. Its actual trades stay hidden until the comparison.</p>
    {showBrain?run.brain.thoughts.length?<div className="pl-thoughts" ref={brainRef} role="log" aria-label="Meeple’s explanations" tabIndex={0}><ol>{run.brain.thoughts.map((t,i)=><li key={i}><time>{timeET(t.time)}</time><p>{t.text}</p></li>)}</ol></div>:<p className="pl-empty pl-wait"><i aria-hidden="true"/>Meeple is waiting for a setup that passes its checks.</p>:null}
   </section>
  </div>:null}

  {!running?<div className="pl-home">{setupPanel}<DailyResults summary={summary}/></div>:null}
  <details className="pl-notes"><summary>About this game</summary><p>Historical stock and option bars from Alpaca. Bid/ask fills are modeled with a half-spread of the larger of $0.01 or 2.5% of the observed option price. These are simulated fills, not recorded exchange quotes. Meeple is a rule-based prototype running independently against the same revealed data. The newest candle moves through an animated reconstruction of its recorded open, high, low and close; this is not recorded tick movement and does not set fill prices. This game sends no brokerage orders.</p><p>The first completed session for each index per Eastern day is saved; later runs are practice. Winning unlocks that index until midnight Eastern. An hour without a trade resets the run. Leaving resets your current run; saved results remain. Educational simulation only, not investment advice.</p></details>
 </div>;
}

function Gate({onDemo,onSignIn,signing}:{onDemo:()=>void;onSignIn:()=>void;signing:boolean}){
 return <section className="pl pl-gate" aria-labelledby="pl-gate-title">
  <div className="pl-gate-copy"><p className="pl-eyebrow">Play</p><h1 id="pl-gate-title">Can you beat Meeple?</h1><p>Pick an index and a recorded market window. Trade calls, puts and spreads with $10,000 of practice money, then see how Meeple played the same minutes.</p></div>
  <div className="pl-choices">
   <article className="pl-card pl-choice pl-choice-main"><span className="pl-tag">Full game</span><h2>Sign in and challenge Meeple</h2><ul><li>Choose SPY, QQQ or IWM, a start time, and 60, 90 or 120 market minutes</li><li>Your first finished session per index each day is saved</li><li>Beat Meeple to unlock that index until midnight Eastern</li></ul><button type="button" className="pl-btn pl-btn-go pl-google" disabled={signing} onClick={onSignIn}><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#fff" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z"/><path fill="#fff" opacity=".85" d="M12 22c2.7 0 5-.9 6.6-2.5l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z"/><path fill="#fff" opacity=".7" d="M6.4 13.9a6 6 0 0 1 0-3.8V7.5H3.1a10 10 0 0 0 0 9z"/><path fill="#fff" opacity=".55" d="M12 6c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.5l3.3 2.6C7.2 7.8 9.4 6 12 6z"/></svg>{signing?'Opening Google…':'Continue with Google'}</button><small>We use your Google account only to sign you in and save your results.</small></article>
   <article className="pl-card pl-choice"><span className="pl-tag pl-tag-soft">Guest</span><h2>Try the demo</h2><ul><li>One fixed practice session</li><li>Reset it as often as you like</li><li>Nothing is saved</li></ul><button type="button" className="pl-btn pl-btn-soft" onClick={onDemo}>Try the guest demo</button></article>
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
