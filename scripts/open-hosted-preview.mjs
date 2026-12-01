/** Accept a temporary protected-preview link on stdin; never log or persist it. */
import { chromium } from '@playwright/test';
import { ensureBusinessBrowser } from './business-browser.mjs';
const input = await new Promise(resolve => process.stdin.once('data', data => resolve(data.toString().trim())));
const url = new URL(input);
if (url.protocol !== 'https:' || !url.hostname.endsWith('-surve-company.vercel.app') || !url.searchParams.has('_vercel_share')) throw Error('Expected a scoped Vercel preview link');
const state = await ensureBusinessBrowser();
const browser = await chromium.connectOverCDP(state.endpoint,{slowMo:750});
try {
  const context=browser.contexts()[0];
  if (context.pages().length!==1) throw Error('Exactly one existing Chrome tab is required');
  const page=context.pages()[0];
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.goto(url.origin,{waitUntil:'domcontentloaded'});
  console.log(JSON.stringify({origin:url.origin,title:await page.title(),tabs:context.pages().length}));
  const result=await page.evaluate(async()=>{
    const response=await fetch('/api/auth/me',{signal:AbortSignal.timeout(20000)});
    return {path:'/api/auth/me',status:response.status,body:(await response.text()).slice(0,500)};
  });
  console.log(JSON.stringify(result));
} catch (error) { console.error('Hosted browser verification failed:',error.name || 'BrowserError'); process.exitCode=1; }
finally { await browser.close(); process.stdin.pause(); }
