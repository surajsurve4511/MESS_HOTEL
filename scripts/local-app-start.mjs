import {parse} from 'dotenv';
import {readFileSync,openSync} from 'node:fs';
import {spawn} from 'node:child_process';
const runtime=parse(readFileSync('.local-db/runtime.env'));
for(const key of ['SUPABASE_URL','VITE_SUPABASE_URL'])if(runtime[key]!=='http://127.0.0.1:54321')throw Error('Local service URL required');
// Explicit allowlist prevents hosted provider credentials from reaching the local app.
const env={PATH:process.env.PATH,HOME:process.env.HOME,...runtime,NODE_ENV:'production',MESS_LOCAL_APP:'true',MESS_PILOT_LIVE_CHECKOUT_ENABLED:'false'};
const frontendEnv={PATH:process.env.PATH,HOME:process.env.HOME,NODE_ENV:'development',MESS_LOCAL_APP:'true',
 VITE_SUPABASE_URL:runtime.VITE_SUPABASE_URL,VITE_SUPABASE_ANON_KEY:runtime.VITE_SUPABASE_ANON_KEY,VITE_API_URL:runtime.VITE_API_URL};
const children=[];let stopping=false;
function stop(){if(stopping)return;stopping=true;for(const p of children)p.kill('SIGTERM');}
for(const [cmd,args,log,extra] of [[process.execPath,['apps/api/src/index.js'],'.local-db/api.log',{}],[process.execPath,['node_modules/vite/bin/vite.js','apps/workspace','--host','127.0.0.1','--port','5173','--strictPort','--mode','localtest'],'.local-db/workspace.log',{NODE_ENV:'development'}]]){
 const fd=openSync(log,'a',0o600);const p=spawn(cmd,args,{env:log.endsWith('workspace.log')?frontendEnv:{...env,...extra},stdio:['ignore',fd,fd]});children.push(p);
 p.on('error',()=>{console.error('Local app failed to start; inspect private logs.');stop();process.exitCode=1;});p.on('exit',code=>{if(!stopping){console.error(`Local app exited (${code}); inspect private logs.`);stop();process.exitCode=1;}});
}
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,stop);
console.log('Local API http://127.0.0.1:3001; workspace http://127.0.0.1:5173');
