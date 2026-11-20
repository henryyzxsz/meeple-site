// Plain chart math for the Play page: beginner indicators, closed-trade P&L and the six views.
// Everything here reads candles and fills the server already revealed; nothing predicts or prices.
export interface Bar {time:number;open:number;high:number;low:number;close:number;volume?:number}
export interface Fill {contract:string;side:'buy'|'sell';quantity:number;price:number;time:number;automatic?:boolean}

/** Wraps a formatter so each value is formatted once. Building an Intl formatter is slow, and the live chart asks
 *  for the same few times on every frame, so both the formatter and its answers are kept. */
export function remember<K,V>(make:(k:K)=>V,limit=4000):(k:K)=>V{const seen=new Map<K,V>();return k=>{let v=seen.get(k);if(v===undefined&&!seen.has(k)){v=make(k);if(seen.size>=limit)seen.clear();seen.set(k,v)}return v as V}}
const NY_CLOCK=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'});
const NY_24=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hour12:false});
export const clock=remember((t:number)=>NY_CLOCK.format(t));
/** Minutes since midnight in New York. */
export const etMinute=remember((t:number)=>{const [h,m]=NY_24.format(t).split(':').map(Number);return h*60+m});

/** Exponential moving average, seeded with the first value. */
export function ema(values:number[],n:number):number[]{const k=2/(n+1),out:number[]=[];values.forEach((v,i)=>out.push(i?out[i-1]+(v-out[i-1])*k:v));return out}
/** Volume-weighted average price from the first bar; null throughout when the bars carry no volume. */
export function vwap(bars:Bar[]):(number|null)[]{
 if(!bars.some(b=>(b.volume??0)>0))return bars.map(()=>null);
 let pv=0,vol=0;return bars.map(b=>{const v=b.volume??0;pv+=(b.high+b.low+b.close)/3*v;vol+=v;return vol?pv/vol:null});
}
/** Wilder's RSI; null until there are enough bars. */
export function rsi(values:number[],n=14):(number|null)[]{
 const out:(number|null)[]=[null],score=(g:number,l:number)=>g+l===0?50:l===0?100:100-100/(1+g/l);let g=0,l=0;
 for(let i=1;i<values.length;i++){const d=values[i]-values[i-1],up=Math.max(d,0),dn=Math.max(-d,0);
  if(i<=n){g+=up;l+=dn;if(i===n){g/=n;l/=n;out.push(score(g,l))}else out.push(null)}
  else{g=(g*(n-1)+up)/n;l=(l*(n-1)+dn)/n;out.push(score(g,l))}}
 return out;
}

export interface Series {vwap:(number|null)[];ema9:number[];ema21:number[];rsi:(number|null)[];range:{high:number;low:number;readyAt:number}|null;fromOpen:boolean}
/** All indicators for one day of 1-minute bars. The opening range is the first five minutes, only when the bars start at the 9:30 ET open.
 * The server stamps each candle with the end of its minute, so the 9:30 candle reads 9:31. */
export function series(bars:Bar[]):Series{
 const closes=bars.map(b=>b.close),fromOpen=!!bars.length&&[570,571].includes(etMinute(bars[0].time));
 const first=fromOpen?bars.filter(b=>b.time<bars[0].time+5*60000):[];
 return {vwap:vwap(bars),ema9:ema(closes,9),ema21:ema(closes,21),rsi:rsi(closes),fromOpen,range:first.length?{high:Math.max(...first.map(b=>b.high)),low:Math.min(...first.map(b=>b.low)),readyAt:bars[0].time+4*60000}:null};
}

/** Merges 1-minute bars into n-minute candles on clock boundaries (9:30, 9:35, …). last is the index of the final 1-minute bar inside. */
export function group(bars:Bar[],n:number):{bar:Bar;last:number}[]{
 const out:{bar:Bar;last:number}[]=[];let key=NaN;
 bars.forEach((b,i)=>{const k=Math.floor((b.time-60000)/(n*60000)),cur=out[out.length-1];
  if(cur&&k===key){cur.bar={time:b.time,open:cur.bar.open,high:Math.max(cur.bar.high,b.high),low:Math.min(cur.bar.low,b.low),close:b.close,volume:(cur.bar.volume??0)+(b.volume??0)};cur.last=i}
  else{out.push({bar:{...b},last:i});key=k}});
 return out;
}

/** What is still open per contract, with the average price it was opened at. */
export function openBook(fills:Fill[]):Record<string,{qty:number;avg:number}>{
 const book:Record<string,{qty:number;avg:number}>={};
 for(const f of fills){const b=book[f.contract]??={qty:0,avg:0},dir=f.side==='buy'?1:-1;let left=f.quantity;
  if(b.qty*dir<0){const q=Math.min(left,Math.abs(b.qty));b.qty+=dir*q;left-=q}
  if(left>0){b.avg=b.qty===0?f.price:(b.avg*Math.abs(b.qty)+f.price*left)/(Math.abs(b.qty)+left);b.qty+=dir*left}}
 return book;
}

export interface Closed {contract:string;long:boolean;quantity:number;entry:number;exit:number;opened:number;closed:number;pnl:number;pct:number;automatic:boolean}
/** Pairs each closing fill with the average price it opened at, per contract. Uses only server fill prices. */
export function closedTrades(fills:Fill[]):Closed[]{
 const book:Record<string,{qty:number;avg:number;opened:number}>={},out:Closed[]=[];
 for(const f of fills){
  const b=book[f.contract]??={qty:0,avg:0,opened:f.time},dir=f.side==='buy'?1:-1;let left=f.quantity;
  if(b.qty*dir<0){const q=Math.min(left,Math.abs(b.qty)),long=b.qty>0,per=long?f.price-b.avg:b.avg-f.price;
   out.push({contract:f.contract,long,quantity:q,entry:b.avg,exit:f.price,opened:b.opened,closed:f.time,pnl:Math.round(per*q*100*100)/100,pct:b.avg?per/b.avg*100:0,automatic:!!f.automatic});
   b.qty+=dir*q;left-=q;}
  if(left>0){if(b.qty===0){b.avg=f.price;b.opened=f.time}else b.avg=(b.avg*Math.abs(b.qty)+f.price*left)/(Math.abs(b.qty)+left);b.qty+=dir*left}
 }
 return out;
}

export type Lean='up'|'down'|'neutral'|'off';
export interface View {name:string;job:string;lean:Lean;text:string}
const p2=(v:number)=>v.toFixed(2);
/** Meeple's six angles applied to the candles revealed through bar i: a plain read of the chart, not Meeple's hidden decisions. */
export function viewsAt(bars:Bar[],s:Series,i:number,symbol:string):View[]{
 const c=bars[i].close,vw=s.vwap[i],fast=s.ema9[i]>s.ema21[i],r=s.rsi[i],views:View[]=[];
 const above=vw==null?null:c>vw;
 views.push(above!==false&&fast?{name:'Atlas',job:'Trend',lean:'up',text:above===null?'The fast trend line is above the slow one, so the short-term trend points up.':'Price is above today’s average price (VWAP) and the fast trend line is above the slow one. The trend points up.'}
  :above!==true&&!fast?{name:'Atlas',job:'Trend',lean:'down',text:above===null?'The fast trend line is below the slow one, so the short-term trend points down.':'Price is below today’s average price (VWAP) and the fast trend line is below the slow one. The trend points down.'}
  :{name:'Atlas',job:'Trend',lean:'neutral',text:`Mixed: price is ${above?'above':'below'} VWAP, but the trend lines point the other way. No clear trend.`});
 const ri=r==null?null:Math.round(r);
 views.push({name:'Echo',job:'Momentum',...(ri==null?{lean:'neutral' as Lean,text:'Momentum needs 14 candles before it can be measured.'}:ri>=70?{lean:'neutral' as Lean,text:`RSI ${ri}: stretched up. Moves this stretched often pause.`}:ri>=55?{lean:'up' as Lean,text:`RSI ${ri}: buyers have the momentum.`}:ri<=30?{lean:'neutral' as Lean,text:`RSI ${ri}: stretched down. Selling this stretched often pauses.`}:ri<=45?{lean:'down' as Lean,text:`RSI ${ri}: sellers have the momentum.`}:{lean:'neutral' as Lean,text:`RSI ${ri}: no clear momentum either way.`})});
 const g=s.range;
 views.push({name:'Shield',job:'Setup',...(!g?{lean:'off' as Lean,text:'The opening range isn’t on this chart, so this view sits out.'}:bars[i].time<g.readyAt?{lean:'neutral' as Lean,text:'The opening range (the first five minutes) is still forming.'}:c>g.high?{lean:'up' as Lean,text:`Price is above the opening-range high (${p2(g.high)}). Meeple’s breakout setup watches for this.`}:c<g.low?{lean:'down' as Lean,text:`Price is below the opening-range low (${p2(g.low)}). Meeple’s breakdown setup watches for this.`}:{lean:'neutral' as Lean,text:`Price is inside the opening range (${p2(g.low)} to ${p2(g.high)}). No breakout yet.`})});
 const seen=bars.slice(0,i+1);
 if(!seen.some(b=>(b.volume??0)>0))views.push({name:'Nova',job:'Volume',lean:'off',text:'This data has no volume, so this view sits out.'});
 else{const recent=seen.slice(-5),avg=(xs:Bar[])=>xs.reduce((a,b)=>a+(b.volume??0),0)/xs.length,ratio=avg(recent)/(avg(seen)||1),move=c-recent[0].open,way=move>0?'up':move<0?'down':'';
  views.push({name:'Nova',job:'Volume',...(ratio>=1.2&&way?{lean:way as Lean,text:`Volume is ${ratio.toFixed(1)}× today’s average, so traders are backing this ${way} move.`}:ratio<.8?{lean:'neutral' as Lean,text:`Volume is light (${ratio.toFixed(1)}× average), so moves have less support.`}:{lean:'neutral' as Lean,text:`Volume is about normal (${ratio.toFixed(1)}× average).`})})}
 views.push({name:'Orbit',job:'Other indexes',lean:'off',text:'Meeple usually checks SPY, QQQ and IWM together. This game plays one index at a time, so this view sits out.'});
 const chg=(c/bars[0].open-1)*100,since=s.fromOpen?'since the open':`since ${clock(bars[0].time)}`;
 views.push({name:'Sage',job:'Big picture',...(chg>=.15?{lean:'up' as Lean,text:`${symbol} is up ${chg.toFixed(2)}% ${since}.`}:chg<=-.15?{lean:'down' as Lean,text:`${symbol} is down ${Math.abs(chg).toFixed(2)}% ${since}.`}:{lean:'neutral' as Lean,text:`${symbol} is about flat ${since} (${chg>=0?'+':''}${chg.toFixed(2)}%).`})});
 return views;
}
export function leanOf(views:View[]){const up=views.filter(v=>v.lean==='up').length,down=views.filter(v=>v.lean==='down').length,on=views.filter(v=>v.lean!=='off').length;return {up,down,on,lean:(up>down&&up>=2?'up':down>up&&down>=2?'down':'neutral') as Lean}}
