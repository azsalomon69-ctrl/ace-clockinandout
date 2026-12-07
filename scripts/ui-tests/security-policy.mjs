import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const rules=JSON.parse(fs.readFileSync('dist/render-headers.json','utf8'));
const headers=Object.fromEntries(rules.map(r=>[r.name,r.value]));
const csp=headers['Content-Security-Policy'];
const api=csp.match(/connect-src 'self' (https?:\/\/[^ ;]+)/)[1];
const origin='https://ace-security.test';
const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':undefined,headless:true});
try {
 for(const width of [390,1440])for(const colorScheme of ['light','dark']) {
  const context=await browser.newContext({viewport:{width,height:900},colorScheme});
  await context.addInitScript(()=>{window.policyViolations=[];document.addEventListener('securitypolicyviolation',e=>policyViolations.push({directive:e.effectiveDirective,blocked:e.blockedURI}));});
  let oauth=false;
  await context.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(url.origin===origin){
    let name=url.pathname==='/'?'index.html':url.pathname.slice(1);if(!path.extname(name))name+='.html';
    const file=path.resolve('dist',name);if(!file.startsWith(path.resolve('dist')+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:''});
    const type=name.endsWith('.html')?'text/html':name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':name.endsWith('.svg')?'image/svg+xml':name.endsWith('.png')?'image/png':name.endsWith('.woff2')?'font/woff2':'application/octet-stream';
    return route.fulfill({body:fs.readFileSync(file),headers:{...headers,'Content-Type':type}});
   }
   if(url.origin===api){return route.fulfill({json:url.pathname==='/v1/auth/config'?{supabaseUrl:'https://ace-policy-test.supabase.co',supabasePublishableKey:'sb_publishable_fixture_only'}:{ok:true,database:'connected'},headers:{'Access-Control-Allow-Origin':origin}});}
   if(url.hostname==='ace-policy-test.supabase.co'&&url.pathname==='/auth/v1/authorize'){
    assert.equal(url.searchParams.get('provider'),'google');assert.equal(new URL(url.searchParams.get('redirect_to')).origin,origin);oauth=true;
    return route.fulfill({body:'Test Google authorization reached',contentType:'text/plain'});
   }
   return route.abort();
  });
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const route of ['/','/login']){
   await page.goto(origin+route,{waitUntil:'networkidle'});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   assert.deepEqual(await page.evaluate(()=>policyViolations),[],route+' policy violations');
  }
  // A policy that silently allows every request would pass a happy-path test.
  await page.evaluate(async()=>{await fetch('https://blocked.example.test/').catch(()=>{});const script=document.createElement('script');script.textContent='window.inlinePolicyBypass=true';document.head.appendChild(script);});
  await page.waitForFunction(()=>policyViolations.length>=2);
  const blocked=await page.evaluate(()=>({violations:policyViolations,bypass:window.inlinePolicyBypass}));
  assert.equal(blocked.bypass,undefined);
  assert.ok(blocked.violations.some(v=>v.directive==='connect-src'));
  assert.ok(blocked.violations.some(v=>v.directive==='script-src-elem'));
  await page.evaluate(()=>{policyViolations=[];});
  await page.locator('#googleLoginBtn').click();
  await page.waitForURL('https://ace-policy-test.supabase.co/auth/v1/authorize**');
  assert.equal(oauth,true);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({width,colorScheme,googleAuthorization:'passed',policyViolations:0}));
  await context.close();
 }
}finally{await browser.close();}
