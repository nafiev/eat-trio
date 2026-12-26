import {readdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
const dirs=['src','scripts','tests','api'];let fails=0;
for(const dir of dirs){for(const f of await readdir(dir)){if(!/\.m?js$/.test(f))continue;const ret=spawnSync(process.execPath,['--check',dir+'/'+f],{stdio:'inherit'});if(ret.status!==0)fails++;}}
console.log('JavaScript syntax failures:',fails);if(fails)process.exit(1);
