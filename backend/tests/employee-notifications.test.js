import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {registerPlanningRoutes} from '../server/shift-planning.js';

const employee='00000000-0000-4000-8000-000000000604';
const other='00000000-0000-4000-8000-000000000605';
const project='00000000-0000-4000-8000-000000000611';
function backend(failed=false){
 const routes=new Map(),calls=[];
 const rows=[{id:'notice-a',employee_id:employee,kind:'UPDATED',seen_at:null,created_at:'2027-01-01T00:00:00Z',details:{project_id:project}},{id:'notice-b',employee_id:other,kind:'PUBLISHED',seen_at:null,details:{project_id:project}}];
 const db={from(table){
  const filters=[];let options={},limit=Infinity;calls.push({table,filters});
  const query={select(fields,opts={}){options=opts;return this;},eq(k,v){filters.push([k,v]);return this;},is(k,v){filters.push([k,v]);return this;},order(){return this;},limit(n){limit=n;return this;},in(k,v){filters.push([k,v]);return this;},then(resolve,reject){
   if(failed)return Promise.resolve({error:Error('Database unavailable')}).then(resolve,reject);
   const selected=rows.filter(r=>filters.every(([k,v])=>r[k]===v));
   return Promise.resolve(table==='projects'?{data:[{id:project,name:'Sensi AI'}]}:options.head?{count:selected.length}:{data:selected.slice(0,limit).map(({employee_id,...r})=>r)}).then(resolve,reject);
  }};return query;
 }};
 registerPlanningRoutes(Object.fromEntries(['get','post','patch','delete'].map(method=>[method,(path,...handlers)=>routes.set(method+' '+path,handlers)])),{db,authenticate(){},activeOnly(){},adminOnly(){},fail:(r,n,message)=>r.status(n).json({message}),audit:async()=>{}});
 return {calls,async invoke(role='USER',user=employee){
  const res={code:200,set(){return this;},status(n){this.code=n;return this;},json(data){this.body=data;return this;}};
  await routes.get('get /v1/me/shift-notifications').at(-1)({profile:{id:user,role},query:{employee_id:other}},res,error=>{throw error;});return res;
 }};
}
test('employee feed ignores forged identity, scopes count and previews, and only reads data',async()=>{
 const h=backend(),a=await h.invoke();assert.equal(a.body.unread_updates,1);assert.equal(a.body.notifications.length,1);assert.equal(a.body.notifications[0].id,'notice-a');assert.equal(a.body.notifications[0].details.project_name,'Sensi AI');
 assert.equal(h.calls.filter(c=>c.table==='shift_notifications').length,2);
 for(const c of h.calls.filter(c=>c.table==='shift_notifications'))assert.deepEqual(c.filters,[['employee_id',employee],['seen_at',null]]);
 const b=await h.invoke('USER',other);assert.equal(b.body.notifications[0].id,'notice-b');
});
test('admin and client cannot use employee notification feed; failures are not false empty states',async()=>{
 const h=backend();for(const role of ['ADMIN','CLIENT'])assert.equal((await h.invoke(role)).code,403);assert.equal(h.calls.length,0);
 await assert.rejects(backend(true).invoke(),/Database unavailable/);
});

const source=readFileSync(new URL('../../frontend/js/script.js',import.meta.url),'utf8');
function frontend(request){
 const badge={},button={setAttribute(k,v){this[k]=v;}},menu={},sidebar={};let renders=0;
 const context={AppState:{currentUser:{UserId:employee,Role:'USER',UnreadShiftUpdates:0},adminRemarks:[],timeEntries:[],users:[]},window:{ACEAuth:{request}},isAdmin:false,isClient:false,topbar:{},notificationBadge:badge,notificationButton:button,notificationMenu:menu,sidebarUpdates:sidebar,getReviewedAdminRemarkIds:()=>new Set(),suppliedIconMarkup:()=>'',escapeHtml:v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),Date,Promise};
 context.window.ACEUpdateShiftUnread=count=>{context.AppState.currentUser.UnreadShiftUpdates=count;context.api.render();renders++;};
 vm.createContext(context);
 const start=source.indexOf('    let shiftNotices='),end=source.indexOf('    // Refresh only this employee',start);
 vm.runInContext(source.slice(start,end)+'\nthis.api={refresh:refreshShiftNotices,render:renderNotifications};',context);
 return {context,api:context.api,badge,button,menu,get renders(){return renders;}};
}
test('employee bell renders real labelled shift previews, safe text and the personal shifts link',async()=>{
 const h=frontend(async()=>({unread_updates:3,notifications:['PUBLISHED','UPDATED','CANCELLED'].map(kind=>({kind,details:{project_name:'<script>unsafe</script>',start_at:'2027-01-01T14:00:00Z',end_at:'2027-01-01T23:00:00Z'}}))}));
 await h.api.refresh(true);assert.equal(h.badge.textContent,'3');assert.match(h.button['aria-label'],/3 unread/);
 for(const title of ['Shift published','Shift changed','Shift cancelled','View all shift updates'])assert.ok(h.menu.innerHTML.includes(title));
 assert.match(h.menu.innerHTML,/\/shift-planning\/\?mine=1/);assert.match(h.menu.innerHTML,/&lt;script&gt;/);assert.doesNotMatch(h.menu.innerHTML,/<script>/);
});
test('feed refresh coalesces requests, throttles tab focus and retries errors without clearing unread state',async()=>{
 let resolve,calls=0;const h=frontend(()=>{calls++;return new Promise(r=>resolve=r);});
 const first=h.api.refresh(true),second=h.api.refresh(true);assert.equal(first,second);assert.equal(calls,1);
 resolve({unread_updates:2,notifications:[]});await first;await h.api.refresh();assert.equal(calls,1);
 h.context.window.ACEAuth.request=async()=>{throw Error('Offline');};await h.api.refresh(true);assert.equal(h.badge.textContent,'2');assert.match(h.menu.innerHTML,/Could not refresh/);
 h.context.window.ACEAuth.request=async()=>({unread_updates:0,notifications:[]});await h.api.refresh(true);assert.equal(h.badge.hidden,true);assert.doesNotMatch(h.menu.innerHTML,/Could not refresh/);
});
test('pending feed response cannot update another signed-in employee or request for a client',async()=>{
 let resolve;const h=frontend(()=>new Promise(r=>resolve=r));const pending=h.api.refresh(true);h.context.AppState.currentUser={UserId:other,Role:'USER',UnreadShiftUpdates:0};resolve({unread_updates:10,notifications:[]});await pending;assert.equal(h.renders,0);
 h.context.AppState.currentUser.Role='CLIENT';h.context.window.ACEAuth.request=()=>{throw Error('Must not request');};await h.api.refresh(true);
});
