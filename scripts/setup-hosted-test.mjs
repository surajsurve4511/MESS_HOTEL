/** Real UI setup on the explicitly authorized existing hosted test account. */
import { chromium, expect } from '@playwright/test';
import { readFileSync,appendFileSync } from 'node:fs';
import { ensureBusinessBrowser } from './business-browser.mjs';
const origin='https://mess-git-chore-gitlab-vercel-ready-surve-company.vercel.app';
const browser=await chromium.connectOverCDP((await ensureBusinessBrowser()).endpoint,{slowMo:750});
let step='workspace';
try {
 const context=browser.contexts()[0];if(context.pages().length!==1)throw Error('One tab required');
 const page=context.pages()[0];await page.bringToFront();page.setDefaultTimeout(60000);await page.goto(`${origin}/platform`);
 const card=page.locator('article').filter({has:page.getByRole('heading',{name:'MessMaster',exact:true})});
 await expect(card).toBeVisible({timeout:90000});
 const trial=card.getByRole('button',{name:'Start 14-day trial',exact:true});
 if(await trial.count()) {await trial.click();await expect(card).toContainText('Trial active',{timeout:30000});}
 await page.reload();await expect(card).toContainText('Trial active',{timeout:30000});
 console.log('MessMaster trial activation persists after reload.');
 step='location creation';
 await page.goto(`${origin}/messes`);
 const name='Hosted Acceptance Mess';
 if(!await page.getByRole('heading',{name,exact:true}).count()){
  await page.getByRole('button',{name:'Add location',exact:true}).click();
  await page.getByPlaceholder('e.g., Downtown Hostel Mess').fill(name);
  await page.getByPlaceholder('Building, Street, City').fill('Synthetic hosted acceptance location');
  await page.getByRole('button',{name:'Create Mess',exact:true}).click();
 }
 await expect(page.getByRole('heading',{name,exact:true})).toBeVisible({timeout:30000});
 step='location selection';
 await page.getByRole('combobox',{name:'Selected business location'}).selectOption({label:name});
 const id=await page.getByRole('combobox',{name:'Selected business location'}).inputValue();
 await page.reload();await expect(page.getByRole('combobox',{name:'Selected business location'})).toHaveValue(id);
 step='saving configuration';
 const saved=JSON.parse(readFileSync('.playwright/business-context.json','utf8'));
 if(saved.baseURL!==origin)throw Error('Hosted account context required');
 appendFileSync('.env.browser.hosted.local',`E2E_BUSINESS_ID=${saved.businessId}\nE2E_BUSINESS_NAME=${JSON.stringify(saved.businessName)}\nE2E_LOCATION_ID=${id}\n`);
 console.log('Hosted location persisted; dedicated test configuration saved privately.');
}catch(error){console.error('Hosted setup failed:',step,error.name);process.exitCode=1;}
finally{await browser.close();}
