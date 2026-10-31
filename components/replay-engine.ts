export type Kind = 'CALL' | 'PUT';
export interface Candle {minute:number;time:number;timeStr:string;open:number;high:number;low:number;close:number;callPrice:number;putPrice:number;callBid?:number;callAsk?:number;putBid?:number;putAsk?:number}
export interface Session {id:string;name:string;dataSource:'mock'|'recorded';description:string;underlying:string;dateLabel:string;initialCapital:number;contracts:number;multiplier:number;startIndex:number;execution:'sample-price'|'bid-ask';feed?:'indicative'|'opra';callContract?:string;putContract?:string;bot:{kind:Kind;entryIndex:number;exitIndex:number;entryPrice?:number;exitPrice?:number;contracts?:number;pnl?:number;entryTime?:string;exitTime?:string};candles:Candle[]}
export interface Trade {kind:Kind;entryIndex:number;exitIndex:number;entryPrice:number;exitPrice:number;contracts:number;pnl:number;reason:'manual'|'session close'}
export interface Position {kind:Kind;entryIndex:number;entryPrice:number;contracts:number}
export interface State {index:number;cash:number;position:Position|null;trades:Trade[];done:boolean}
export function validateSession(s:Session):Session {
 if(!['mock','recorded'].includes(s.dataSource)||!['sample-price','bid-ask'].includes(s.execution)||s.initialCapital<=0||!Number.isInteger(s.contracts)||s.contracts<1||s.multiplier!==100||s.candles.length<2)throw Error('Invalid sample session.');
 for(let i=0;i<s.candles.length;i++){const c=s.candles[i];if(![c.open,c.high,c.low,c.close,c.callPrice,c.putPrice,c.time].every(Number.isFinite)||c.callPrice<=0||c.putPrice<=0||c.low>Math.min(c.open,c.close)||c.high<Math.max(c.open,c.close)||c.low>c.high||(i>0&&c.time<=s.candles[i-1].time))throw Error('Invalid sample prices.');}
 if(s.dataSource==='recorded'){if(s.execution!=='bid-ask'||!['indicative','opra'].includes(s.feed||'')||![s.bot.entryPrice,s.bot.exitPrice,s.bot.pnl].every(n=>typeof n==='number'&&Number.isFinite(n))||s.bot.contracts!==s.contracts)throw Error('Invalid recorded benchmark.');for(const c of s.candles){if(![c.callBid,c.callAsk,c.putBid,c.putAsk].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>0)||c.callBid!>c.callAsk!||c.putBid!>c.putAsk!)throw Error('Invalid recorded quote.')}}
 if(!Number.isInteger(s.startIndex)||s.startIndex<0||s.startIndex>=s.candles.length-1||s.bot.entryIndex<s.startIndex||s.bot.exitIndex<=s.bot.entryIndex||s.bot.exitIndex>=s.candles.length)throw Error('Invalid replay window.');
 return s;
}
const cents=(n:number)=>Math.round(n*100)/100;
export const price=(s:Session,index:number,kind:Kind,side:'buy'|'sell'='sell')=>{const c=s.candles[index];if(s.execution==='bid-ask')return (kind==='CALL'?(side==='buy'?c.callAsk:c.callBid):(side==='buy'?c.putAsk:c.putBid))!;return kind==='CALL'?c.callPrice:c.putPrice};
export const initial=(s:Session):State=>({index:s.startIndex,cash:s.initialCapital,position:null,trades:[],done:false});
export const equity=(s:Session,x:State)=>x.cash+(x.position?price(s,x.index,x.position.kind)*x.position.contracts*s.multiplier:0);
export const accountReturn=(s:Session,x:State)=>(equity(s,x)-s.initialCapital)/s.initialCapital*100;
export function buy(s:Session,x:State,kind:Kind):State {
 if(x.done||x.position)return x;
 const p=price(s,x.index,kind,'buy'),cost=p*s.contracts*s.multiplier;
 if(cost>x.cash)return x;
 return {...x,cash:cents(x.cash-cost),position:{kind,entryIndex:x.index,entryPrice:p,contracts:s.contracts}};
}
export function close(s:Session,x:State,reason:Trade['reason']='manual'):State {
 if(!x.position)return x;
 const p=x.position,exitPrice=price(s,x.index,p.kind),trade:Trade={...p,exitIndex:x.index,exitPrice,pnl:cents((exitPrice-p.entryPrice)*p.contracts*s.multiplier),reason};
 return {...x,cash:cents(x.cash+exitPrice*p.contracts*s.multiplier),position:null,trades:[...x.trades,trade]};
}
export function step(s:Session,x:State):State {
 if(x.done)return x;
 const next={...x,index:Math.min(x.index+1,s.candles.length-1)};
 return next.index===s.candles.length-1?{...close(s,next,'session close'),done:true}:next;
}
export function benchmark(s:Session):Trade {
 const b=s.bot,entryPrice=b.entryPrice??price(s,b.entryIndex,b.kind,'buy'),exitPrice=b.exitPrice??price(s,b.exitIndex,b.kind);
 return {kind:b.kind,entryIndex:b.entryIndex,exitIndex:b.exitIndex,entryPrice,exitPrice,contracts:s.contracts,pnl:b.pnl??cents((exitPrice-entryPrice)*s.contracts*s.multiplier),reason:'manual'};
}
export const verdict=(you:number,bot:number)=>Math.abs(you-bot)<1e-8?'tie':you>bot?'win':'loss';
