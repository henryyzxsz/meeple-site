export interface OHLC {open:number;high:number;low:number;close:number}
// A visual reconstruction from an already revealed bar, not historical ticks.
// Every point remains inside its recorded range; completion restores exact OHLC.
export function formingCandle<T extends OHLC>(bar:T,progress:number):T {
 const p=Math.max(0,Math.min(1,progress));
 if(p===1)return {...bar};
 const {open:o,high:h,low:l,close:c}=bar;
 const points=c>=o?[o,(o+l)/2,(o+h)/2,l,h,(h+c)/2,c]:[o,(o+h)/2,(o+l)/2,h,l,(l+c)/2,c];
 const at=p*(points.length-1),i=Math.min(points.length-2,Math.floor(at)),fraction=at-i;
 const eased=(1-Math.cos(Math.PI*fraction))/2;
 const close=points[i]+(points[i+1]-points[i])*eased;
 const seen=[o,...points.slice(0,i+1),close];
 return {...bar,close,high:Math.max(...seen),low:Math.min(...seen)};
}
