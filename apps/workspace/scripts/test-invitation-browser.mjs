/** Browser contract tests with mocked Auth/API; never sends emails or modifies Supabase. Codex, 2026-10-02. */
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_PACKAGE || 'playwright');
const base=process.env.BROWSER_TEST_BASE || 'http://127.0.0.1:5176';
const invitation='a'.repeat(64);
const user={id:'90000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'staff@example.invalid',
    email_confirmed_at:new Date().toISOString(),created_at:new Date().toISOString(),app_metadata:{provider:'email'},user_metadata:{staff_signup:true}};
const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const accessToken=`${encode({alg:'HS256',typ:'JWT'})}.${encode({sub:user.id,exp:Math.floor(Date.now()/1000)+3600})}.browser-test-signature`;
const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE || undefined,args:['--no-sandbox']});
let checks=0;
try {
    const context=await browser.newContext();const page=await context.newPage();let signupCount=0,meCalls=0,acceptCount=0;
    let allowAcceptance=false;const runtimeErrors=[];page.on('pageerror',error=>runtimeErrors.push(error.message));
    await context.route('**/auth/v1/**',async route=>{
        const path=new URL(route.request().url()).pathname;
        if(path.endsWith('/signup')){
            signupCount++;const body=route.request().postDataJSON();
            assert.equal(body.data.staff_signup,true);assert.equal(body.email,user.email);
            await route.fulfill({json:{user:{...user,email_confirmed_at:null},session:null}});return;
        }
        if(path.endsWith('/token')){
            await route.fulfill({json:{access_token:accessToken,refresh_token:'browser-test-refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user}});return;
        }
        if(path.endsWith('/user')){await route.fulfill({json:user});return;}
        await route.fulfill({json:{}});
    });
    await context.route('**/api/**',async route=>{
        const path=new URL(route.request().url()).pathname;
        if(path.endsWith('/auth/me')) meCalls++;
        if(path.endsWith('/team-invitations/accept')){
            acceptCount++;const body=route.request().postDataJSON();assert.deepEqual(body,{token:invitation});
            assert.equal(route.request().headers().authorization,`Bearer ${accessToken}`);
            await route.fulfill({status:allowAcceptance ? 200:409,json:allowAcceptance ? {accepted:true}:{error:'Sign in with the confirmed email the owner invited'}});return;
        }
        await route.fulfill({status:500,json:{error:'Unexpected browser-test API call'}});
    });
    await page.goto(`${base}/join#${invitation}`);await page.getByRole('button',{name:'New here? Create account'}).waitFor();
    assert.equal(meCalls,0);checks++;
    await page.getByRole('button',{name:'New here? Create account'}).click();
    await page.getByLabel('Invited email').fill(user.email);await page.getByLabel('Password',{exact:true}).fill('Browser-test-password-123!');
    await page.getByRole('button',{name:'Create staff account',exact:true}).click();
    await page.getByRole('status').filter({hasText:'Check your inbox'}).waitFor();
    assert.equal(signupCount,1);assert.equal(acceptCount,0);checks++;
    // Simulate returning from email confirmation in the same browser without the private hash.
    await page.goto(`${base}/join`);await page.getByRole('button',{name:'Sign in',exact:true}).waitFor();
    await page.getByLabel('Invited email').fill(user.email);await page.getByLabel('Password',{exact:true}).fill('Browser-test-password-123!');
    await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByRole('button',{name:'Accept invitation'}).waitFor();
    await page.getByRole('button',{name:'Accept invitation'}).click();await page.getByRole('alert').filter({hasText:'confirmed email'}).waitFor();
    assert.equal(acceptCount,1);assert.equal(await page.getByRole('link',{name:'Open workspace →'}).count(),0);checks++;
    allowAcceptance=true;await page.getByRole('button',{name:'Accept invitation'}).click();await page.getByRole('heading',{name:'You’re part of the team'}).waitFor();
    assert.equal(acceptCount,2);assert.equal(meCalls,0);assert.equal(runtimeErrors.length,0);checks++;
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('hospitality-staff-invitation')),null);checks++;
    const mobile=await browser.newContext({viewport:{width:390,height:844}});const mobilePage=await mobile.newPage();
    await mobile.route('**/auth/v1/**',route=>route.fulfill({json:{}}));
    await mobilePage.goto(`${base}/join`);await mobilePage.getByRole('button',{name:'Sign in',exact:true}).waitFor();
    assert.equal(await mobilePage.getByRole('button',{name:'Sign in',exact:true}).isDisabled(),true);
    assert.equal(await mobilePage.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);checks++;
    await mobile.close();await context.close();
    console.log(`PASS: ${checks} browser contracts, mocked signup/login/activation, no profile bootstrap, no real email/API writes, mobile layout.`);
} finally {await browser.close();}
