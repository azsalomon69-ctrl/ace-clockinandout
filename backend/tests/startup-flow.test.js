import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../../frontend/js/script.js',import.meta.url),'utf8');
const login=source.slice(source.indexOf('async function handleGoogleLogin('),source.indexOf('function handleLogout('));

function fixture(client) {
 const button={disabled:false}, status={textContent:''}, effects=[];
 const context=vm.createContext({
  document:{getElementById:id=>id==='googleLoginBtn'?button:status},
  window:{ACEAuth:{client},location:{origin:'https://staging.example.invalid'}},
  hideSpinner:()=>effects.push('hide'),showToast:(message,type)=>effects.push({message,type})
 });
 vm.runInContext(login,context);
 return {run:context.handleGoogleLogin,button,status,effects};
}

test('Google sign-in calls the client directly and disables duplicate clicks while pending',async()=>{
 let release,clientCalls=0,oauthCalls=0;
 const pending=new Promise(resolve=>{release=resolve;});
 const app=fixture(async()=>{clientCalls++;await pending;return {auth:{async signInWithOAuth(options){oauthCalls++;assert.equal(options.provider,'google');assert.equal(options.options.redirectTo,'https://staging.example.invalid/login');return {};}}};});
 const result=app.run();assert.equal(app.button.disabled,true);assert.match(app.status.textContent,/Opening Google/);
 release();await result;assert.equal(clientCalls,1);assert.equal(oauthCalls,1);assert.equal(app.button.disabled,false);assert.equal(app.status.textContent,'');
});

test('network or provider failures show an error and allow a manual retry without startup polling',async()=>{
 let calls=0;
 const app=fixture(async()=>{calls++;throw new Error('Connection unavailable');});
 await app.run();assert.equal(calls,1);assert.equal(app.button.disabled,false);
 assert.equal(app.effects[1].message,'Connection unavailable');assert.equal(app.effects[1].type,'error');
 await app.run();assert.equal(calls,2);
});

test('OAuth errors retain the existing error feedback',async()=>{
 const app=fixture(async()=>({auth:{signInWithOAuth:async()=>({error:new Error('Google unavailable')})}}));
 await app.run();assert.equal(app.effects[1].message,'Google unavailable');assert.equal(app.button.disabled,false);
});

test('startup has no wake-up overlay, waiting game or service-gated retry loop',()=>{
 assert.doesNotMatch(source,/showStartupWarmupNotice|startStartupMole|withStartupWarmup|loadDatabaseWhenServiceIsReady|startupDeadline|checkService\?\./);
 assert.match(source,/loaded = await loadDatabase\(\)/);
 assert.match(source,/data-startup-retry/);
 const build=readFileSync(new URL('../../scripts/build-frontend.js',import.meta.url),'utf8');
 assert.doesNotMatch(build,/whack-a-mole/);
});
