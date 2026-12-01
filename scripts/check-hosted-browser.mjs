/** Inspect the existing single test tab without signing out or exposing session data. */
import { chromium } from '@playwright/test';
import { ensureBusinessBrowser } from './business-browser.mjs';
const state=await ensureBusinessBrowser();
const browser=await chromium.connectOverCDP(state.endpoint,{slowMo:750});
try {
 const context=browser.contexts()[0];
 if(context.pages().length!==1) throw Error('One test tab required');
 const page=context.pages()[0];
 const url=new URL(page.url());
 if(url.hostname!=='mess-git-chore-gitlab-vercel-ready-surve-company.vercel.app') throw Error('Expected hosted test origin');
 console.log(JSON.stringify({title:await page.title(),path:url.pathname,content:(await page.locator('body').innerText()).slice(0,4000)}));
 console.log(JSON.stringify(await page.evaluate(async()=>{
  const key=Object.keys(localStorage).find(k=>/^sb-.*-auth-token$/.test(k));
  const session=key?JSON.parse(localStorage.getItem(key)):null;
  if(!session?.access_token)return {savedSession:false};
  const r=await fetch('/api/auth/me',{headers:{Authorization:`Bearer ${session.access_token}`},signal:AbortSignal.timeout(20000)});
  const body=await r.json();return {savedSession:true,status:r.status,code:body.code,hasAccount:!!(body.data?.organization||body.organization)};
 })));
 console.log(JSON.stringify(await page.evaluate(async()=>{
  const r=await fetch('/api/auth/me',{signal:AbortSignal.timeout(20000)});
  return {status:r.status,contentType:r.headers.get('content-type'),body:(await r.text()).slice(0,500)};
 })));
} catch(error){console.error('Hosted check failed:',error.name);process.exitCode=1;}
finally{await browser.close();}
