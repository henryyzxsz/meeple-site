// Runs every test in tests/. The game engine is TypeScript, so it is bundled for Node first.
import {build} from '../ui-build/node_modules/esbuild/lib/main.js';
import {spawnSync} from 'node:child_process';
import {readdirSync} from 'node:fs';
await build({entryPoints:['components/replay-engine.ts'],bundle:true,platform:'node',format:'esm',outfile:'.test-build/replay-engine.mjs'});
const files=readdirSync('tests').filter(f=>/\.test\.(c|m)js$/.test(f)).map(f=>`tests/${f}`);
const result=spawnSync(process.execPath,['--test',...files],{stdio:'inherit'});
process.exit(result.status??1);
