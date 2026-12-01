/** Native Auth + PostgREST gateway for the existing local PostgreSQL. */
import {spawn} from 'node:child_process';
import http from 'node:http';
import {openSync,writeFileSync} from 'node:fs';
import jwt from 'jsonwebtoken';
import {localConfig} from './local-services-config.mjs';
const c=localConfig();
const anon=jwt.sign({role:'anon',iss:'supabase'},c.secrets.jwt,{expiresIn:'30d'});
const service=jwt.sign({role:'service_role',iss:'supabase'},c.secrets.jwt,{expiresIn:'30d'});
writeFileSync('.local-db/runtime.env',`SUPABASE_URL=http://127.0.0.1:54321\nSUPABASE_SERVICE_ROLE_KEY=${service}\nVITE_SUPABASE_URL=http://127.0.0.1:54321\nVITE_SUPABASE_ANON_KEY=${anon}\nVITE_API_URL=http://127.0.0.1:3001/api\nJWT_SESSION_SECRET=${c.secrets.jwt}\nCORS_ORIGINS=http://127.0.0.1:5173\nFRONTEND_URL=http://127.0.0.1:5173\nPORT=3001\nMESS_LOCAL_APP=true\n`,{mode:0o600});
const children=[];let stopping=false;
const gateway=http.createServer(async (req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1');
 res.setHeader('Access-Control-Allow-Origin','http://127.0.0.1:5173');
 res.setHeader('Access-Control-Allow-Headers','authorization,apikey,content-type,x-client-info,x-supabase-api-version,prefer,range,accept-profile,content-profile');
 res.setHeader('Access-Control-Allow-Methods','GET,POST,PUT,PATCH,DELETE,OPTIONS');
 res.setHeader('Access-Control-Expose-Headers','content-range');
 if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
 if(url.pathname==='/health'||url.pathname==='/health/'){
  const checks=await Promise.all([['auth','http://127.0.0.1:9999/health'],['rest','http://127.0.0.1:54322/']].map(async ([name,endpoint])=>{
   try{const response=await fetch(endpoint,{headers:{Authorization:`Bearer ${anon}`},signal:AbortSignal.timeout(2000)});return [name,response.ok];}
   catch{return [name,false];}
  }));
  const healthy=checks.every(([,ok])=>ok);
  res.writeHead(healthy?200:503,{'Content-Type':'application/json','Cache-Control':'no-store'});
  return res.end(JSON.stringify({status:healthy?'ok':'unavailable',services:Object.fromEntries(checks),unprovisioned:['storage','realtime']}));
 }
 const auth=url.pathname.startsWith('/auth/v1/'),rest=url.pathname.startsWith('/rest/v1/');
 if(!auth&&!rest){res.writeHead(503,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:'Local service not provisioned',service:url.pathname.split('/')[1]}));}
 const prefix=auth?'/auth/v1':'/rest/v1';
 const headers={...req.headers,host:`127.0.0.1:${auth?9999:54322}`};
 // API key provides the anonymous/service JWT when no caller token is supplied.
 if(!headers.authorization&&headers.apikey)headers.authorization=`Bearer ${headers.apikey}`;
 const upstream=http.request({hostname:'127.0.0.1',port:auth?9999:54322,path:(url.pathname.slice(prefix.length)||'/')+url.search,method:req.method,headers},r=>{
  const h={...r.headers};delete h['access-control-allow-origin'];delete h['access-control-allow-headers'];
  res.writeHead(r.statusCode,h);r.pipe(res);
 });upstream.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end('Local upstream unavailable');});req.pipe(upstream);
});
function stop(){if(stopping)return;stopping=true;gateway.close();for(const p of children)p.kill('SIGTERM');}
function launch(file,env,log){const fd=openSync(log,'a',0o600);const p=spawn(file,[],{env,stdio:['ignore',fd,fd]});children.push(p);p.on('error',()=>{console.error('Native service launch failed; inspect private service logs.');stop();process.exitCode=1;});p.on('exit',code=>{if(!stopping){console.error(`Native service exited (${code}); inspect private service logs.`);stop();process.exitCode=1;}});}
launch('.local-db/services/auth/auth',c.authEnv,'.local-db/auth-runtime.log');
launch('.local-db/services/rest/postgrest',{PATH:process.env.PATH,PGRST_DB_URI:c.uri('mess_local_rest',c.secrets.rest),PGRST_DB_SCHEMAS:'public',PGRST_DB_ANON_ROLE:'anon',PGRST_JWT_SECRET:c.secrets.jwt,PGRST_SERVER_HOST:'127.0.0.1',PGRST_SERVER_PORT:'54322',PGRST_DB_POOL:'5'},'.local-db/rest-runtime.log');
gateway.on('error',()=>{console.error('Local gateway port unavailable.');stop();process.exitCode=1;});
gateway.listen(54321,'127.0.0.1',()=>console.log('Native local gateway: http://127.0.0.1:54321; PostgreSQL database: '+c.database));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,stop);
