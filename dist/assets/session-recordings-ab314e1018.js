let pending;
export function loadAssignedSession(){
 return pending??=(async()=>{
  try{
   const response=await fetch('/api/arena',{cache:'no-store'});if(!response.ok)throw Error('Catalog unavailable');const catalog=await response.json();
   const rows=Array.isArray(catalog.sessions)?catalog.sessions:[];if(!rows.length)throw Error('No recordings yet');
   const day=rows.map(r=>r.date).sort().at(-1),choices=rows.filter(r=>r.date===day);let id='';try{id=localStorage.getItem('meeple.assigned:'+day)||''}catch{}
   if(!choices.some(r=>r.id===id)){const value=new Uint32Array(1);crypto.getRandomValues(value);id=choices[value[0]%choices.length].id;try{localStorage.setItem('meeple.assigned:'+day,id)}catch{}}
   try{localStorage.setItem('meeple.currentSession',id)}catch{}
   return {path:'/api/arena?session='+encodeURIComponent(id),row:choices.find(r=>r.id===id)};
  }catch{return {path:'/sessions/sample-001.json',row:null}}
 })();
}
loadAssignedSession().then(({row})=>{
 if(!row)return;
 const apply=()=>{const card=document.querySelector('#hometoday .todaycard');if(!card)return;const fields=[[card.querySelector('.eyebrow'),'THE DAILY ARENA'],[card.querySelector('.big'),row.name],[card.querySelector('p'),row.symbol+' · recorded '+row.date]];for(const [el,text] of fields)if(el&&el.textContent!==text)el.textContent=text};
 apply();const target=document.getElementById('hometoday');if(target)new MutationObserver(apply).observe(target,{childList:true,subtree:true});
});
