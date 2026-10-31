// Read-only replay catalog. Only completed, explicitly exported sessions are served.
const {get}=require('@vercel/blob');
const ID=/^\d{4}-\d{2}-\d{2}-(spy|qqq|iwm)-[a-f0-9]{16}$/;
module.exports=async function(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'Method not allowed'})}
 const id=typeof req.query?.session==='string'?req.query.session:null;
 if(id&&!ID.test(id))return res.status(400).json({error:'Invalid session'});
 try{
  const blob=await get(id?`arena/sessions/${id}.json`:'arena/catalog.json',{access:'private',useCache:false});
  if(!blob||blob.statusCode!==200)return id?res.status(404).json({error:'Session not published'}):res.status(200).json({schema:1,status:'awaiting-recordings',sessions:[]});
  const data=await new Response(blob.stream).json();
  if(id){if(data.id!==id||data.dataSource!=='recorded'||data.execution!=='bid-ask'||!Array.isArray(data.candles))throw Error('Invalid session');return res.status(200).json(data)}
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const rows=(data.sessions||[]).filter(s=>ID.test(s.id)&&s.dataSource==='recorded'&&/^\d{4}-\d{2}-\d{2}$/.test(s.date)&&s.date<=today).slice(0,200).map(s=>({id:s.id,date:s.date,symbol:s.symbol,name:String(s.name||'Recorded session').slice(0,100),dataSource:'recorded'}));
  return res.status(200).json({schema:1,status:rows.length?'ready':'awaiting-recordings',publishedAt:data.publishedAt||null,sessions:rows});
 }catch{return res.status(503).json({error:'Replay catalog unavailable',sessions:[]})}
};
