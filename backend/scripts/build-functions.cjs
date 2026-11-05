'use strict';
const {readFileSync,writeFileSync}=require('node:fs');
const path=require('node:path');
const {buildSync}=require('esbuild');
const root=path.resolve(__dirname,'../..');
const check=process.argv.includes('--check');
for(const name of ['game','alpaca-import']){
 const source=`backend/supabase/functions/${name}/source.js`;
 const output=`backend/supabase/functions/${name}/index.ts`;
 const result=buildSync({absWorkingDir:root,entryPoints:[source],outfile:output,bundle:true,write:false,platform:'neutral',format:'esm',target:'es2022'});
 const bytes=result.outputFiles[0].contents;
 if(check){if(!Buffer.from(bytes).equals(readFileSync(path.join(root,output))))throw Error(`${output} is out of date; run npm run build:functions --prefix backend`)}
 else writeFileSync(path.join(root,output),bytes);
 console.log(`${check?'Verified':'Built'} ${output}`);
}
console.log('alpaca-check/index.ts is handwritten and deploys without bundling.');
