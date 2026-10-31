import {loadAssignedSession} from './session-recordings-ab314e1018.js';
// One Meeple, four perspectives. Narration provenance stays visible.
window.MEEPLE_REPLAY_BRAIN=true;
const $=id=>document.getElementById(id);
const voices=['Atlas','Echo','Shield','Nova'];
const roles=['Market structure','Context & challenge','Risk & exposure','Decision & agreement'];
let session=null,index=0,running=false,timer=null;
const set=(id,text)=>{if($(id))$(id).textContent=text};
function select(voice,text){
 const i=voices.indexOf(voice);
 document.querySelectorAll('#agents [data-select]').forEach((e,n)=>{e.classList.toggle('selected',n===i);e.setAttribute('aria-pressed',String(n===i))});
 set('detailname',voice+' · '+roles[i]);set('detailtext',text);set('detailtime','MEEPLE · '+voice.toUpperCase());set('bubble',voice+': '+text.split('. ')[0]+'.');
}
function end(){const b=session.bot,pnl=b.pnl??((session.candles[b.exitIndex][b.kind==='CALL'?'callPrice':'putPrice']-session.candles[b.entryIndex][b.kind==='CALL'?'callPrice':'putPrice'])*session.contracts*100);set('balance','$'+(session.initialCapital+pnl).toFixed(2));set('balancenote','Replay ending account');set('daypl',(pnl>=0?'+':'−')+'$'+Math.abs(pnl).toFixed(2));set('ordcount','2');set('fillcount','2');set('openpos','0');running=false;clearTimeout(timer);set('replay','Replay discussion');set('sessionstate','AGREEMENT REACHED');set('minutesnote','ONE MEEPLE · SHARED DECISION');set('alignment','4 perspectives · 1 decision');set('decisiontag',session.dataSource==='recorded'?'LOG RECONSTRUCTION':'SCRIPTED SAMPLE');if($('confbar'))$('confbar').style.width='100%';}
function advance(){
 if(!running||!session)return;
 const turns=session.meeting.turns;
 if(index>=turns.length){end();return}
 const turn=turns[index++];select(turn.voice,turn.text);set('sessionstate',turn.stage.toUpperCase());set('minutesnote',`TURN ${index} OF ${turns.length}`);
 const row=document.createElement('div');row.className='minute';const content=document.createElement('div');const title=document.createElement('strong');title.textContent=turn.voice+' · '+roles[voices.indexOf(turn.voice)];const paragraph=document.createElement('p');paragraph.textContent=turn.text;content.append(title,paragraph);row.append(content);$('minutes').append(row);
 const stage=['Analyze','Debate','Agree','Decide'].indexOf(turn.stage);for(let i=0;i<4;i++)$('stage'+i)?.classList.toggle('done',i<=stage);
 for(let i=0;i<4;i++)set('vote'+i,turn.stage==='Agree'||turn.stage==='Decide'?'SAME DECISION':'IN DISCUSSION');
 set('replay','Pause discussion');timer=setTimeout(advance,Math.max(2800,Math.min(7500,turn.text.length*23)));
}
function toggle(){
 if(!session)return;
 if(running){running=false;clearTimeout(timer);set('replay','Resume discussion');set('sessionstate','PAUSED');return}
 if(index>=session.meeting.turns.length)index=0;
 if(index===0)$('minutes').replaceChildren();running=true;advance();
}
async function prepare(){
 try{
  const source=await loadAssignedSession();const response=await fetch(source.path);if(!response.ok)throw Error('No session');session=await response.json();
  const brain=$('boardroom');if(!brain)return;
  const badge=document.createElement('div');badge.className='brain-provenance';badge.textContent=session.dataSource==='recorded'?'RECORDED PAPER SESSION · '+session.dateLabel+' · LOG RECONSTRUCTION':'SAMPLE SESSION 001 · SCRIPTED EXPLANATION';
  const note=document.createElement('p');note.className='brain-source-note';note.textContent=session.meeting.note;
  brain.prepend(note);brain.prepend(badge);
  set('sessionlabel',session.dataSource==='recorded'?' / '+session.dateLabel:' / SAMPLE 001');set('sessionstate','READY TO DISCUSS');set('replay','Play');set('stage0','01 ANALYZE');set('stage1','02 CHALLENGE');set('stage2','03 AGREE');set('stage3','04 DECIDE');
  set('decisiontitle',session.underlying+' '+session.bot.kind.toLowerCase()+' · '+session.name);set('decisiondesc',session.description+' Follow the four perspectives behind this replay.');set('decisiontag',session.dataSource==='recorded'?'LOG RECONSTRUCTION':'SCRIPTED SAMPLE');set('direction',session.bot.kind);set('instrument',session.underlying+' · '+session.bot.kind);set('setupscore','Not recorded');document.querySelectorAll('.decision .metric').forEach(row=>{if(row.firstElementChild?.textContent==='Position size')row.lastElementChild.textContent=session.contracts+' contracts';if(row.firstElementChild?.textContent==='Risk limit')row.lastElementChild.textContent=session.dataSource==='recorded'?'See recorded decision notes':'Not specified in sample'});
  set('decisionfoot',session.dataSource==='recorded'?'RECORDED PAPER TRADE · RECONSTRUCTED EXPLANATION':'MOCK TRADE · NOT AN ALPACA RECORDING');set('alignment','Discussion not started');
  set('balance','$'+session.initialCapital.toFixed(2));set('balancenote','Replay starting account');set('acctsrc',session.dataSource==='recorded'?'RECORDED PAPER':'SAMPLE ACCOUNT');set('openpos','0');set('daypl','$0.00');set('ordcount','0');set('fillcount','0');
  const signals=$('signals')?.closest('section');if(signals)signals.classList.add('hidden');
  const curve=document.querySelector('.account svg');if(curve)curve.style.display='none';
  $('replay').onclick=toggle;
  const next=document.createElement('button');next.className='btn';next.textContent='Next perspective';next.onclick=()=>{clearTimeout(timer);if(index>=session.meeting.turns.length)index=0;if(index===0)$('minutes').replaceChildren();running=true;advance();clearTimeout(timer);running=false;if(index>=session.meeting.turns.length)end();else set('replay','Resume discussion')};$('replay').after(next);
  const old=$('viewdecision');if(old){const link=document.createElement('a');link.href='/challenge';link.className='btn primary';link.textContent='Play';old.replaceWith(link)}
  voices.forEach((voice,i)=>{const card=document.querySelector(`#agents [data-select="${i}"]`);if(card){const h=card.querySelector('h3');if(h)h.textContent=voice+' / '+roles[i];const small=card.querySelector('small');if(small)small.textContent='Part of Meeple’s brain';card.onclick=()=>{select(voice,session.meeting.turns.find(t=>t.voice===voice)?.text||roles[i])}}});
  select('Atlas','Four perspectives, one Meeple. Play the discussion to follow this replay decision.');
  set('minutesnote',session.dataSource==='recorded'?'LOG RECONSTRUCTION · NOT AN ORIGINAL TRANSCRIPT':'SCRIPTED SAMPLE · NOT LIVE AI');
 }catch{set('sessionstate','SESSION UNAVAILABLE');set('replay','Unavailable');if($('replay'))$('replay').disabled=true}
}
prepare();
document.addEventListener('meeple:page',e=>{if(e.detail!=='meeple'&&running){running=false;clearTimeout(timer);set('replay','Resume discussion')}});
