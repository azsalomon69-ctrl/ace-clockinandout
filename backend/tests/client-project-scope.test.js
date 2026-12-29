import test from 'node:test';
import assert from 'node:assert/strict';
import {assignedClientProjects} from '../server/client-project-scope.js';
import {registerClientRoutes} from '../server/client-access.js';
import {registerPlanningRoutes} from '../server/shift-planning.js';

const a='00000000-0000-4000-8000-000000000a01',b='00000000-0000-4000-8000-000000000b01';
const p='00000000-0000-4000-8000-000000000a11',q='00000000-0000-4000-8000-000000000b11',view='00000000-0000-4000-8000-000000000c11';
const filters={from:'2026-12-01',to:'2026-12-31'};
const profile=id=>({id,role:'CLIENT',status:'ACTIVE'});
const grant=(owner,id,name,level='VIEW_PLAN')=>({user_id:owner,project_id:id,access_level:level,revoked_at:null,projects:{id,name,is_active:true}});
function fixture(){
 const state={grants:[grant(a,p,'Client A project'),grant(b,q,'Client B project'),grant(a,view,'A view only','VIEW')],failure:false},calls=[],routes=new Map();
 const db={from(table){if(table!=='client_project_access')throw Error('Unexpected direct directory read');const chain={select(){return this;},eq(key,value){calls.push({filter:key,value});return this;},is:async()=>({data:state.grants,error:state.failure?{message:'private database details'}:null})};return chain;},async rpc(name,args){calls.push({name,args});return {data:{items:args.p_projects?.map(id=>({project_id:id}))||[],total:args.p_projects?.length||0,worked_seconds:0,active:0},error:null};}};
 const app=Object.fromEntries(['get','post','put','patch','delete'].map(method=>[method,(path,...handlers)=>routes.set(method.toUpperCase()+' '+path,handlers.at(-1))]));
 const dependencies={db,authenticate(){},activeOnly(){},adminOnly(){},audit:async()=>calls.push({audit:true}),fail:(res,status,error)=>res.status(status).json({error})};
 registerClientRoutes(app,dependencies);registerPlanningRoutes(app,dependencies);
 async function invoke(path,body={},owner=a,project=p){const res={code:200,headers:{},status(n){this.code=n;return this;},set(k,v){this.headers[k]=v;return this;},json(value){this.body=value;return this;},attachment(){return this;},type(){return this;},send(value){this.body=value;return this;}};await routes.get(path)({body,profile:profile(owner),params:{id:project},query:{from:filters.from,to:filters.to}},res,error=>{if(error.status&&error.expose)return res.status(error.status).json({error:error.message});throw error;});return res;}
 return {state,calls,db,invoke};
}
test('each client sees only current own grants even if a directory response is broad',async()=>{
 const h=fixture();h.state.grants.push({...grant(a,q,'Revoked'),revoked_at:'2026-12-01'},grant(a,p,'Client A project'));
 const first=await h.invoke('GET /v1/client/projects');assert.deepEqual(first.body.map(row=>row.id).sort(),[p,view].sort());
 const second=await h.invoke('GET /v1/client/projects',{},b);assert.deepEqual(second.body.map(row=>row.id),[q]);
 assert.ok(h.calls.some(call=>call.filter==='user_id'&&call.value===a));assert.equal(first.headers['Cache-Control'],'no-store');
 assert.ok(!h.calls.some(call=>call.name==='client_projects'));
});
test('default searches receive explicit authorized IDs; forged project requests are rejected before reading data',async()=>{
 for(const path of ['POST /v1/client/attendance/search','POST /v1/client/employees/search','POST /v1/client/attendance/export']){
  const h=fixture();const body={...filters,format:'PDF',p_actor:b,role:'ADMIN'};
  assert.equal((await h.invoke(path,body)).code,200);const read=h.calls.find(call=>call.name);assert.equal(read.args.p_actor,a);assert.deepEqual(read.args.p_projects.sort(),[p,view].sort());
  h.calls.length=0;assert.equal((await h.invoke(path,{...body,projectIds:[q]})).code,403);assert.ok(!h.calls.some(call=>call.name||call.audit));
 }
});
test('clients without grants receive empty results and never fall back to all projects',async()=>{
 const h=fixture();h.state.grants=[];
 assert.deepEqual((await h.invoke('GET /v1/client/projects')).body,[]);
 for(const path of ['POST /v1/client/attendance/search','POST /v1/client/employees/search']){const r=await h.invoke(path,filters);assert.equal(r.code,200);assert.equal(r.body.total,0);assert.deepEqual(r.body.items,[]);}
 assert.ok(!h.calls.some(call=>call.name));
});
test('revoking a project blocks stale exports on the next request',async()=>{
 const h=fixture();assert.equal((await h.invoke('POST /v1/client/attendance/export',{...filters,format:'PDF',projectIds:[p]})).code,200);
 h.state.grants[0].revoked_at='2026-12-29';h.calls.length=0;
 assert.equal((await h.invoke('POST /v1/client/attendance/export',{...filters,format:'PDF',projectIds:[p]})).code,403);assert.ok(!h.calls.some(call=>call.audit||call.name));
});
test('planner lists only assigned View & plan projects and rejects foreign or view-only boards',async()=>{
 const h=fixture();const list=await h.invoke('GET /v1/planning/projects');assert.deepEqual(list.body.map(row=>row.id),[p]);
 for(const id of [q,view]){h.calls.length=0;assert.equal((await h.invoke('GET /v1/planning/:id/board',{},a,id)).code,403);assert.ok(!h.calls.some(call=>call.name==='planning_board'));}
});
test('grant failures fail closed without exposing internal details or reading a global directory',async()=>{
 const h=fixture();h.state.failure=true;const r=await h.invoke('GET /v1/client/projects');assert.equal(r.code,503);assert.ok(!r.body.error.includes('private'));assert.ok(!h.calls.some(call=>call.name));
 await assert.rejects(assignedClientProjects(h.db,{...profile(a),status:'DENIED'}),error=>error.status===403);
});
