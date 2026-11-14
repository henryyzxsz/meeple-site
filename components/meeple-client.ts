import {createClient} from '../ui-build/node_modules/@supabase/supabase-js';
export const SUPABASE_URL='https://eiakzdguykdioacednlz.supabase.co';
// Public browser identifier only. Account RLS and server token checks enforce access.
export const PUBLIC_KEY='sb_publishable_PVohzqW-EsUDI-kZv9DcPQ_J1_vE5Id';
export const supabase=createClient(SUPABASE_URL,PUBLIC_KEY,{auth:{flowType:'pkce',detectSessionInUrl:true,persistSession:true,autoRefreshToken:true}});
export interface Fill {contract:string;side:'buy'|'sell';quantity:number;price:number;time:number;automatic?:boolean;exitReason?:'stop-loss'|'take-profit'}
export interface Quote {bid:number;ask:number;time:number;tradable?:boolean;observedAt?:number;estimated?:boolean}
export interface Contract {symbol:string;type:'call'|'put';strike:number;expiry:string;quote:Quote|null}
export interface Bar {time:number;open:number;high:number;low:number;close:number;volume?:number}
export interface AutomaticExit {id:string;stopLossPercent:number|null;takeProfitPercent:number|null;legs:{contract:string;side:string;quantity:number}[]}
export interface Run {automaticExits?:AutomaticExit[];competitiveEligible?:boolean;pricingMode?:string;id:string;status:string;date:string;index:string;strategyVersion:string;speed:number;durationMinutes:number;startIndex:number;endIndex:number;endTime:number;pricing:{label?:string};candles:Bar[];contracts:Contract[];player:{cash:number;equity:number;positions:Record<string,number>;trades:Fill[]};brain:{thoughts:{time:number;text:string}[]};result:{playerReturn:number}|null;comparisonAvailable:boolean;redirect?:string;savedResult?:{saved:boolean}}
export interface Setup {date:string;index:string;speeds:number[];durations:number[];startTimes:{index:number;time:number}[]}
export interface Review {result:{playerReturn:number;meepleReturn:number;beatMeeple?:boolean;saved?:boolean};playerTrades:Fill[];meepleTrades:Fill[];meepleReview:{contract:string;profit:number;reason:string;entryReason?:string;entryTime?:number}[]}
export interface Summary {day:string;today:{index_symbol:string;player_return:number;meeple_return:number}[];unlockedIndexes:string[];lifetime:{games:number;wins:number;losses:number;ties:number;meanReturn:number}}
export async function gameRequest<T>(input:Record<string,unknown>):Promise<T>{
 let {data:{session},error}=await supabase.auth.getSession();
 if(error||!session)throw new Error('Sign in to play.');
 const body=JSON.stringify(input);
 for(let attempt=0;attempt<3;attempt++){
  let response:Response;
  try{response=await fetch(`${SUPABASE_URL}/functions/v1/game`,{method:'POST',headers:{apikey:PUBLIC_KEY,Authorization:`Bearer ${session.access_token}`,'Content-Type':'application/json'},body,cache:'no-store',signal:AbortSignal.timeout(20000)})}
  catch(e){if(attempt<2)continue;throw new Error('Connection interrupted. Retry this action before starting another.');}
  const result=await response.json();
  if(response.status===401&&attempt<2){const refreshed=await supabase.auth.refreshSession();if(refreshed.error||!refreshed.data.session)throw new Error('Your sign-in expired. Sign out and sign in again.');session=refreshed.data.session;continue;}
  if(response.status===409&&attempt<2)continue;
  if(!response.ok)throw new Error(result.error||'Game unavailable.');
  return result as T;
 }
 throw new Error('Game changed. Try again.');
}
export const command=()=>crypto.randomUUID();
export const timeET=(time:number)=>new Date(time).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'});
