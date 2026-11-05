export interface OHLC {open:number;high:number;low:number;close:number}
// A visual reconstruction from an already revealed bar, not historical ticks.
// Every point remains inside its recorded range; completion restores exact OHLC.
export function formingCandle<T extends OHLC>(bar:T,progress:number):T {
 const p=Math.max(0,Math.min(1,progress));
 if(p===1)return {...bar};
 const {open:o,high:h,low:l,close:c}=bar;
 // Buyers and sellers trade the price back and forth before it settles on the close.
 const points=c>=o?[o,o-(o-l)*.5,o+(h-o)*.3,l,o+(c-o)*.4,o-(o-l)*.2,(c+h)/2,c-(c-o)*.3,h,c]:[o,o+(h-o)*.5,o-(o-l)*.3,h,o-(o-c)*.4,o+(h-o)*.2,(c+l)/2,c+(o-c)*.3,l,c];
 const at=p*(points.length-1),i=Math.min(points.length-2,Math.floor(at)),fraction=at-i;
 const eased=(1-Math.cos(Math.PI*fraction))/2;
 const close=points[i]+(points[i+1]-points[i])*eased;
 const seen=[o,...points.slice(0,i+1),close];
 return {...bar,close,high:Math.max(...seen),low:Math.min(...seen)};
}
