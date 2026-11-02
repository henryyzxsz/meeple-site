import {build} from '../ui-build/node_modules/esbuild/lib/main.js';
import {spawnSync} from 'node:child_process';
await build({entryPoints:['components/replay-engine.ts'],bundle:true,platform:'node',format:'esm',outfile:'.test-build/replay-engine.mjs'});
const result=spawnSync(process.execPath,['--test','tests/replay-engine.test.mjs','tests/arena-api.test.cjs','tests/markets-api.test.cjs','tests/replay-scene.test.cjs','tests/site-basics.test.cjs','tests/request-api.test.cjs'],{stdio:'inherit'});
process.exit(result.status??1);
