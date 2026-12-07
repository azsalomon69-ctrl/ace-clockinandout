import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {learningBrowser} from '../../backend/tests/helpers/learning-browser.mjs';
const {browser,context,states}=await learningBrowser();
states.ADMIN={version:1,welcome:'skipped',tutorials:{},checklist:{},goals:[],preferred:[],appearance:{},dismissed:true};
await context.addInitScript(()=>{
 const request=ACEAuth.request;window.resendCalls=[];window.resendFailure=false;
 ACEAuth.request=async(url,options={})=>{
  if(url.startsWith('/v1/invitations')&&options.method==='POST'){
   resendCalls.push(url);await new Promise(resolve=>setTimeout(resolve,150));
   return {email:'invited@example.test',email_sent:!resendFailure,email_issue:resendFailure?'Mail service unavailable.':null,retry_after_seconds:60};
  }
  if(url.startsWith('/v1/invitations'))return {items:['PENDING','ACCEPTED','EXPIRED'].map((status,i)=>({id:'10000000-0000-4000-8000-00000000000'+(i+1),email:'invited@example.test',role:'USER',status,invited_at:'2026-12-04T00:00:00Z',expires_at:'2999-01-01T00:00:00Z'})),total:3};
  return request(url,options);
 };
});
if (process.env.FRONTEND_BUILD === '1') {
  const omitted = new Set(fs.readdirSync('dist/assets/js').filter(name => {
    const code = fs.readFileSync(path.join('dist/assets/js', name), 'utf8');
    return code.includes('window.ACE_API_URL=') || code.includes('createClient') && code.includes('supabase');
  }).map(name => '/assets/js/' + name));
  const securityHeaders=Object.fromEntries(JSON.parse(fs.readFileSync('dist/render-headers.json','utf8')).map(r=>[r.name,r.value]));
  await context.route('https://preview.test/**', async route => {
    const url = new URL(route.request().url());
    const file = path.join(process.cwd(), 'dist', url.pathname);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fallback();
    let body = fs.readFileSync(file);
    if (file.endsWith('.html')) body = body.toString().replace(/<script[^>]+src="([^"]+)"[^>]*><\/script>/g, (tag, src) => omitted.has(new URL(src, 'http://preview.test').pathname) ? '' : tag);
    return route.fulfill({body,headers:securityHeaders,contentType:file.endsWith('.html')?'text/html':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.woff2')?'font/woff2':file.endsWith('.png')?'image/png':'image/svg+xml'});
  });
}
try {
 for(const width of [390,1440])for(const theme of ['light','dark']){
  const page=await context.newPage();await page.setViewportSize({width,height:900});
  await page.addInitScript(theme=>localStorage.setItem('ace_appearance_preferences',JSON.stringify({theme})),theme);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto((process.env.FRONTEND_BUILD==='1'?'https':'http')+'://preview.test/invitations.html');
  await page.locator('.admin-row-action').first().click();
  const resend=page.locator('.admin-resend-invitation');
  await resend.evaluate(button=>{button.click();button.click()});
  await page.waitForFunction(()=>document.querySelector('#invitationResendStatus')?.textContent.includes('email sent'));
  assert.equal(await page.evaluate(()=>resendCalls.length),1);assert.equal(await resend.isDisabled(),true);
  assert.equal(await page.locator('.admin-cancel-invitation').isEnabled(),true);
  await page.locator('#adminActionModal .modal-close').click();
  await page.locator('.admin-row-action').nth(1).click();
  assert.equal(await page.locator('.admin-cancel-invitation').count(),0);
  await page.evaluate(()=>{resendFailure=true});
  await page.locator('.admin-resend-invitation').click();
  await page.waitForFunction(()=>document.querySelector('#invitationResendStatus')?.textContent.includes('Mail service unavailable'));
  await page.locator('#adminActionModal .modal-close').click();
  await page.locator('.admin-row-action').nth(2).click();
  assert.equal(await page.locator('.admin-resend-invitation').count(),0);
  assert.deepEqual(errors,[]);console.log(JSON.stringify({width,theme,resend:'passed',failureFeedback:'passed',expired:'blocked'}));await page.close();
 }
}finally{await browser.close()}
