const test=require('node:test'),assert=require('node:assert/strict');
const {buildSync}=require('../ui-build/node_modules/esbuild');
const {join}=require('node:path');
const {mkdtempSync}=require('node:fs');
const {tmpdir}=require('node:os');
const output=join(mkdtempSync(join(tmpdir(),'meeple-client-test-')),'client.cjs');
buildSync({entryPoints:[join(__dirname,'../components/meeple-client.ts')],outfile:output,bundle:true,platform:'node',format:'cjs'});
const client=require(output);
test('signed-out players never send a game request',async()=>{
 client.supabase.auth.getSession=async()=>({data:{session:null}});
 const before=global.fetch;let calls=0;global.fetch=async()=>{calls++;throw Error('unexpected')};
 try{await assert.rejects(client.gameRequest({action:'start'}),/Sign in/);assert.equal(calls,0)}finally{global.fetch=before}
});
test('network retries use exactly the same order identifier and payload',async()=>{
 client.supabase.auth.getSession=async()=>({data:{session:{access_token:'test-only-token'}}});
 const before=global.fetch,requests=[];global.fetch=async(url,options)=>{requests.push(options);if(requests.length===1)throw Error('lost response');return Response.json({accepted:true})};
 try{await client.gameRequest({action:'order',requestId:'one-action',legs:[{contract:'test',side:'buy',quantity:1}]});assert.equal(requests.length,2);assert.equal(requests[0].body,requests[1].body);assert.equal(requests[1].headers.Authorization,'Bearer test-only-token')}finally{global.fetch=before}
});
test('server conflicts retry the same command, validation errors do not',async()=>{
 const before=global.fetch;let calls=0;global.fetch=async()=>{calls++;return Response.json(calls===1?{error:'retry'}:{accepted:true},{status:calls===1?409:200})};
 try{await client.gameRequest({action:'order',requestId:'same'});assert.equal(calls,2);calls=0;global.fetch=async()=>{calls++;return Response.json({error:'Not enough cash'},{status:400})};await assert.rejects(client.gameRequest({action:'order'}),/Not enough cash/);assert.equal(calls,1)}finally{global.fetch=before}
});

test('an expired access token refreshes once without changing the trade command',async()=>{
 client.supabase.auth.getSession=async()=>({data:{session:{access_token:'expired-test-token'}}});
 let refreshes=0;client.supabase.auth.refreshSession=async()=>{refreshes++;return {data:{session:{access_token:'refreshed-test-token'}}}};
 const before=global.fetch,requests=[];global.fetch=async(url,options)=>{requests.push(options);return Response.json(requests.length===1?{error:'Sign in to play'}:{accepted:true},{status:requests.length===1?401:200})};
 try{await client.gameRequest({action:'order',requestId:'unchanged'});assert.equal(refreshes,1);assert.equal(requests[0].body,requests[1].body);assert.equal(requests[1].headers.Authorization,'Bearer refreshed-test-token')}finally{global.fetch=before}
});
