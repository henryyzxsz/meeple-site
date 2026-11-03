export type Kind = 'CALL' | 'PUT';
export interface Candle {minute:number;time:number;timeStr:string;open:number;high:number;low:number;close:number;vwap?:number;ema9?:number;ema21?:number;rsi?:number;macd?:number;adx?:number;callPrice:number;putPrice:number;callBid?:number;callAsk?:number;putBid?:number;putAsk?:number}
export interface Level {label:string;price:number}
export interface Check {voice:string;job:string;ok:boolean;text:string;detail:string}
export interface Thesis {conviction:{agree:number;of:number;level:string};plan:{risk:number;reward:number;cost:number;rr:number};summary:string;invalidation:string}
export interface Play {setup:string;strike:number;kind:Kind;entryIndex:number;exitIndex:number;contracts:number;entryPrice:number;exitPrice:number;pnl:number;reason:string;stopLevel:number;targetLevel:number;entryLevel?:number;exitLevel?:number;best?:number;checks:Check[];thesis?:Thesis;story?:{index:number;text:string}[];review?:string}
export interface Pass {index:number;setup:string;kind:Kind;reasons:string[];checks:Check[]}
export interface Session {id:string;name:string;plays?:Play[];passes?:Pass[];dataSource:'mock'|'recorded'|'simulated';description:string;underlying:string;dateLabel:string;initialCapital:number;maxBudget?:number;contracts:number;multiplier:number;startIndex:number;execution:'sample-price'|'bid-ask';feed?:'indicative'|'opra';strike?:number;levels?:Level[];callContract?:string;putContract?:string;bot:{kind:Kind;entryIndex:number;exitIndex:number;entryPrice?:number;exitPrice?:number;contracts?:number;pnl?:number;entryTime?:string;exitTime?:string;result?:string;reason?:string};candles:Candle[]}
export interface Brackets {stopPct:number|null;targetPct:number|null}
export interface Trade {kind:Kind;entryIndex:number;exitIndex:number;entryPrice:number;exitPrice:number;contracts:number;pnl:number;reason:'manual'|'session close'|'stop loss'|'take profit'}
export interface Position extends Brackets {kind:Kind;entryIndex:number;entryPrice:number;contracts:number}
export interface State {index:number;cash:number;position:Position|null;trades:Trade[];done:boolean}
const NO_BRACKETS:Brackets={stopPct:null,targetPct:null};
export function validateSession(s:Session):Session {
 if(!['mock','recorded','simulated'].includes(s.dataSource)||!['sample-price','bid-ask'].includes(s.execution)||s.initialCapital<=0||!Number.isInteger(s.contracts)||s.contracts<1||s.multiplier!==100||s.candles.length<2)throw Error('Invalid sample session.');
 for(let i=0;i<s.candles.length;i++){const c=s.candles[i];if(![c.open,c.high,c.low,c.close,c.callPrice,c.putPrice,c.time].every(Number.isFinite)||c.callPrice<=0||c.putPrice<=0||c.low>Math.min(c.open,c.close)||c.high<Math.max(c.open,c.close)||c.low>c.high||(i>0&&c.time<=s.candles[i-1].time))throw Error('Invalid sample prices.');}
 if(s.dataSource==='recorded'&&(s.execution!=='bid-ask'||!['indicative','opra'].includes(s.feed||'')||![s.bot.entryPrice,s.bot.exitPrice,s.bot.pnl].every(n=>typeof n==='number'&&Number.isFinite(n))||s.bot.contracts!==s.contracts))throw Error('Invalid recorded benchmark.');
 if(s.execution==='bid-ask')for(const c of s.candles){if(![c.callBid,c.callAsk,c.putBid,c.putAsk].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>0)||c.callBid!>c.callAsk!||c.putBid!>c.putAsk!)throw Error('Invalid recorded quote.')}
 if(!Number.isInteger(s.startIndex)||s.startIndex<0||s.startIndex>=s.candles.length-1||s.bot.entryIndex<s.startIndex||s.bot.exitIndex<=s.bot.entryIndex||s.bot.exitIndex>=s.candles.length)throw Error('Invalid replay window.');
 return s;
}
const cents=(n:number)=>Math.round(n*100)/100;
export const price=(s:Session,index:number,kind:Kind,side:'buy'|'sell'='sell')=>{const c=s.candles[index];if(s.execution==='bid-ask')return (kind==='CALL'?(side==='buy'?c.callAsk:c.callBid):(side==='buy'?c.putAsk:c.putBid))!;return kind==='CALL'?c.callPrice:c.putPrice};
export const initial=(s:Session):State=>({index:s.startIndex,cash:s.initialCapital,position:null,trades:[],done:false});
export const equity=(s:Session,x:State)=>x.cash+(x.position?price(s,x.index,x.position.kind)*x.position.contracts*s.multiplier:0);
export const accountReturn=(s:Session,x:State)=>(equity(s,x)-s.initialCapital)/s.initialCapital*100;
/** The most contracts a trade can hold: limited by cash and by the session's budget per trade. */
export const maxContracts=(s:Session,x:State,kind:Kind)=>Math.floor(Math.min(x.cash,s.maxBudget??x.cash)/(price(s,x.index,kind,'buy')*s.multiplier));
export function buy(s:Session,x:State,kind:Kind,contracts=s.contracts,brackets:Brackets=NO_BRACKETS):State {
 if(x.done||x.position||!Number.isInteger(contracts)||contracts<1||contracts>maxContracts(s,x,kind))return x;
 const p=price(s,x.index,kind,'buy');
 return {...x,cash:cents(x.cash-p*contracts*s.multiplier),position:{...brackets,kind,entryIndex:x.index,entryPrice:p,contracts}};
}
export const setBrackets=(x:State,brackets:Partial<Brackets>):State=>x.position&&!x.done?{...x,position:{...x.position,...brackets}}:x;
export function close(s:Session,x:State,reason:Trade['reason']='manual'):State {
 if(!x.position)return x;
 const {stopPct,targetPct,...p}=x.position,exitPrice=price(s,x.index,p.kind),trade:Trade={...p,exitIndex:x.index,exitPrice,pnl:cents((exitPrice-p.entryPrice)*p.contracts*s.multiplier),reason};
 return {...x,cash:cents(x.cash+exitPrice*p.contracts*s.multiplier),position:null,trades:[...x.trades,trade]};
}
/** The stop or target a position has reached, if any. Like a real order, it fills at the market price, so it can fill past the level. */
function trigger(s:Session,x:State):Trade['reason']|null {
 const p=x.position;if(!p)return null;
 const move=(price(s,x.index,p.kind)/p.entryPrice-1)*100;
 return p.stopPct!==null&&move<=-p.stopPct?'stop loss':p.targetPct!==null&&move>=p.targetPct?'take profit':null;
}
export function step(s:Session,x:State):State {
 if(x.done)return x;
 const moved={...x,index:Math.min(x.index+1,s.candles.length-1)},hit=trigger(s,moved),next=hit?close(s,moved,hit):moved;
 return next.index===s.candles.length-1?{...close(s,next,'session close'),done:true}:next;
}
export function benchmark(s:Session):Trade {
 const b=s.bot,entryPrice=b.entryPrice??price(s,b.entryIndex,b.kind,'buy'),exitPrice=b.exitPrice??price(s,b.exitIndex,b.kind);
 return {kind:b.kind,entryIndex:b.entryIndex,exitIndex:b.exitIndex,entryPrice,exitPrice,contracts:s.contracts,pnl:b.pnl??cents((exitPrice-entryPrice)*s.contracts*s.multiplier),reason:'manual'};
}
/** Meeple's account return: every trade it made in the scene, on the same starting capital. */
export const meepleReturn=(s:Session)=>(s.plays?s.plays.reduce((a,p)=>a+p.pnl,0):benchmark(s).pnl)/s.initialCapital*100;
export const verdict=(you:number,bot:number)=>Math.abs(you-bot)<1e-8?'tie':you>bot?'win':'loss';
/** You can't beat Meeple by sitting out: only a session with at least one trade can win or tie. */
export const outcomeOf=(x:State,you:number,bot:number)=>x.trades.length?verdict(you,bot):'sat out';
