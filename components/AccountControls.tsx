import {useEffect,useState} from 'react';
import {gameRequest,supabase,type Fill} from './meeple-client';
type Strategy={id:string;code_digest:string;active:boolean;approved_at:string|null;configuration:Record<string,unknown>};
type Status={isOwner:boolean;retentionDays:number;databaseBytes:number;marketDays:{index_symbol:string;latest:string}[];imports:{index_symbol:string;requested_at:string;http_status:number|null;published_date:string|null}[];schedules:{jobname:string;schedule:string;active:boolean}[];strategies:Strategy[]};
type History={index_symbol:string;market_date:string;played_on:string;completed_at:string;player_return:number;meeple_return:number;details_available:boolean;player_trades:Fill[]|null;meeple_trades:Fill[]|null};
const errorText=(e:unknown)=>e instanceof Error?e.message:'Could not load this information.';
const pct=(v:number)=>`${v>=0?'+':''}${v.toFixed(2)}%`;
export function OwnerPanel(){
 const [status,setStatus]=useState<Status|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{let alive=true;gameRequest<Status>({action:'admin-status'}).then(s=>{if(alive)setStatus(s)}).catch(()=>{});return()=>{alive=false}},[]);
 if(!status?.isOwner)return null;
 async function refresh(){setBusy(true);setError('');try{setStatus(await gameRequest<Status>({action:'admin-status'}))}catch(e){setError(errorText(e))}finally{setBusy(false)}}
 async function approve(s:Strategy){setBusy(true);setError('');try{await gameRequest({action:'approve-strategy',version:s.id,digest:s.code_digest});setStatus(await gameRequest<Status>({action:'admin-status'}))}catch(e){setError(errorText(e))}finally{setBusy(false)}}
 return <details className="pl-card pl-notes"><summary>Your private backend controls</summary>
  <p>Only your account can see these controls. Detailed trade history lasts {status.retentionDays} days. Lifetime result summaries remain.</p>
  <h3>Available market dates</h3><ul>{status.marketDays.map(d=><li key={d.index_symbol}>{d.index_symbol} · {d.latest}</li>)}</ul>
  <h3>Recent imports</h3><ul>{status.imports.slice(0,6).map(r=><li key={r.requested_at+r.index_symbol}>{r.index_symbol} · {new Date(r.requested_at).toLocaleString()} · {r.http_status===200?`Published ${r.published_date}`:r.http_status?`Failed (${r.http_status})`:'Waiting for status'}</li>)}</ul>
  <p>{status.schedules.filter(s=>s.active).length} automatic schedules enabled. Database uses approximately {(status.databaseBytes/1024/1024).toFixed(1)} MB. The project remains on its existing free plan.</p>
  <h3>Meeple’s game strategy</h3>{status.strategies.map(s=><div key={s.id}><p><b>{s.id}</b> · {s.active?'Active for new games':s.approved_at?'Previously approved':'Awaiting approval'}</p>
   {s.id==='meeple-game-responsive-v3'?<p>Checks completed minutes. Normally needs two directional candles, or one strong breakout with elevated volume. Uses a 10% position budget, reduced to 5% for conflicting news. Exits at a 25% option loss trigger, 30% gain trigger, a confirmed opposing setup, or after 15 market minutes. Stops entering after a $1,000 session loss. Simulated executions may pass a trigger price.</p>:null}
   {!s.active&&!s.approved_at&&s.id==='meeple-game-responsive-v3'?<button className="pl-btn pl-btn-soft" disabled={busy} onClick={()=>void approve(s)}>Approve this strategy for new games</button>:null}</div>)}
  {error?<p role="alert">{error}</p>:null}<button className="pl-btn pl-btn-soft" disabled={busy} onClick={()=>void refresh()}>Refresh status</button>
 </details>;
}
export function SavedHistory(){
 const [rows,setRows]=useState<History[]>([]),[loaded,setLoaded]=useState(false),[more,setMore]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function load(older=false){if(busy)return;setBusy(true);setError('');try{const {data,error}=await supabase.rpc('meeple_my_history',{p_before:older?rows.at(-1)?.completed_at:null});if(error)throw error;const next=(data||[]) as History[];setRows(r=>older?[...r,...next]:next);setLoaded(true);setMore(next.length===30)}catch(e){setError(errorText(e))}finally{setBusy(false)}}
 return <details className="pl-card pl-notes" onToggle={e=>{if(e.currentTarget.open&&!loaded&&!busy)void load()}}><summary>Saved daily results and trade history</summary>
  <p>Daily results stay in your lifetime tracker. Trade-by-trade details remain available for 90 days.</p>
  {error?<p role="alert">{error}</p>:null}{loaded&&!rows.length?<p>No saved daily results yet.</p>:null}
  <ul>{rows.map(r=><li key={r.completed_at+r.index_symbol}><b>{r.played_on} · {r.index_symbol}</b> · You {pct(r.player_return)} / Meeple {pct(r.meeple_return)} · market date {r.market_date}
   {r.details_available?<details><summary>Trade details</summary>{([['You',r.player_trades],['Meeple',r.meeple_trades]] as const).map(([name,fills])=><div key={name}><h4>{name}</h4>{fills?.length?<ul>{fills.map((f,i)=><li key={i}>{new Date(f.time).toLocaleTimeString('en-US',{timeZone:'America/New_York'})} ET · {f.side} {f.quantity} × {f.contract} at ${f.price.toFixed(2)}{f.exitReason?` · ${f.exitReason}`:''}</li>)}</ul>:<p>No trades.</p>}</div>)}</details>:<p>Detailed history expired. This result still counts toward your lifetime summary.</p>}
  </li>)}</ul>{busy?<p role="status">Loading…</p>:more?<button className="pl-btn pl-btn-soft" onClick={()=>void load(true)}>Older results</button>:null}
  {error?<button className="pl-btn pl-btn-soft" disabled={busy} onClick={()=>void load()}>Retry</button>:null}
 </details>;
}
