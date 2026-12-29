import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { clientFilters, safeSpreadsheetText, registerClientRoutes } from '../server/client-access.js';
const actor='00000000-0000-4000-8000-000000000402',project='00000000-0000-4000-8000-000000000411';
const filter={from:'2026-11-01',to:'2026-11-30'};
test('multiple employee filters validate, deduplicate and preserve trusted project authorization',async()=>{
 const second='00000000-0000-4000-8000-000000000403';
 const h=harness();await h.invoke('POST /v1/client/attendance/search',{...filter,reporting:'PLANNED',employeeIds:[actor,second,actor.toUpperCase()],p_actor:'forged'});
 assert.equal(h.calls[0].name,'client_attendance_v6');assert.deepEqual(h.calls[0].args.p_employees,[actor,second]);assert.equal(h.calls[0].args.p_actor,actor);assert.deepEqual(h.calls[0].args.p_projects,[project]);
 for(const employeeIds of ['all',['bad'],Array(101).fill(actor)])assert.equal(clientFilters({...filter,reporting:'PLANNED',employeeIds}),null);
 assert.equal(clientFilters({...filter,reporting:'PLANNED',employeeIds:[actor],employeeId:second}),null);
 assert.equal(clientFilters({...filter,employeeIds:[actor]}),null);
});
test('report employee search includes historical staff through a separately scoped paginated directory',async()=>{
 const h=harness({items:[],total:0});await h.invoke('POST /v1/client/employees/search',{history:true,projectIds:[project],search:'former',page:2,p_actor:'forged'});
 assert.equal(h.calls[0].name,'client_report_employee_directory');assert.equal(h.calls[0].args.p_actor,actor);assert.equal(h.calls[0].args.p_page,2);assert.deepEqual(h.calls[0].args.p_projects,[project]);
 const current=harness();await current.invoke('POST /v1/client/employees/search',{});assert.equal(current.calls[0].name,'client_employee_directory');
 const bad=harness();assert.equal((await bad.invoke('POST /v1/client/employees/search',{history:'true'})).code,400);assert.equal(bad.calls.length,0);
});
test('combined CSV, Excel and summary PDF use the same selected employee array and full-result totals',async()=>{
 const second='00000000-0000-4000-8000-000000000403',items=[{user_id:actor,employee_name:'Alex',project_names:['Support'],shifts:3,active:0,worked_seconds:3600},{user_id:second,employee_name:'Jamie',project_names:['Support'],shifts:4,active:0,worked_seconds:7200}];
 for(const format of ['CSV','XLSX','PDF']){
  const h=harness({items,total:2,employees:2,shifts:7,worked_seconds:10800});const res=await h.invoke('POST /v1/client/attendance/export',{...filter,reporting:'PLANNED',employeeIds:[actor,second],view:'employees',format,timeZone:'America/Chicago'});
  assert.equal(res.code,200);for(const read of h.calls.filter(c=>c.name)){assert.equal(read.name,'client_attendance_v6');assert.deepEqual(read.args.p_employees,[actor,second]);assert.equal(read.args.p_time_zone,'America/Chicago');assert.equal(read.args.p_size,10000);}
  if(format==='PDF'){assert.equal(res.body.worked_seconds,10800);assert.equal(res.body.employee_scope,'2 selected employees');assert.equal(res.body.items.length,2);}
  else {const text=format==='CSV'?res.body:XLSX.utils.sheet_to_csv(XLSX.read(res.body,{type:'buffer'}).Sheets.Attendance);assert.match(text,/Alex/);assert.match(text,/Jamie/);assert.match(text,/7200/);assert.match(text,/3600/);}
 }
});
test('History exports replace unwanted display statuses without changing stored rows or totals',async()=>{
 const row={employee_name:'Alex',project_name:'Support',attendance_status:'ON_TIME',clock_in_at:'2026-11-01T00:00:00Z',clock_out_at:'2026-11-01T01:00:00Z',worked_seconds:3600,activities:[]};
 const before=JSON.stringify(row),h=harness({total:1,items:[row]});const res=await h.invoke('POST /v1/client/attendance/export',{...filter,format:'CSV',reporting:'PLANNED'});
 assert.doesNotMatch(res.body,/ON_TIME/);assert.match(res.body,/COMPLETED/);assert.match(res.body,/3600/);assert.equal(JSON.stringify(row),before);
});
test('selected calendar zone reaches freshly authorized reporting and invalid zones never query data',async()=>{
 for(const timeZone of ['America/Chicago','Asia/Kathmandu','Europe/London','UTC']){
  const h=harness();await h.invoke('POST /v1/client/attendance/search',{...filter,timeZone,reporting:'PLANNED'});
  assert.equal(h.calls[0].name,'client_attendance_v5');assert.equal(h.calls[0].args.p_time_zone,timeZone);assert.equal(h.calls[0].args.p_actor,actor);
 }
 const bad=harness();assert.equal((await bad.invoke('POST /v1/client/attendance/search',{...filter,timeZone:'Not/A_Zone'})).code,400);assert.equal(bad.calls.length,0);
});
test('Central Time CSV, Excel and PDF use the selected zone and preserve elapsed seconds',async()=>{
 const items=[{employee_name:'Alex',project_name:'Support',clock_in_at:'2027-01-15T15:00:00Z',clock_out_at:'2027-01-15T16:00:00Z',worked_seconds:3600,activities:[]}];
 for(const format of ['CSV','XLSX','PDF']){
  const h=harness({total:1,items});const res=await h.invoke('POST /v1/client/attendance/export',{from:'2027-01-15',to:'2027-01-15',timeZone:'America/Chicago',exportTimeZone:'America/Chicago',reporting:'PLANNED',format});
  assert.equal(res.code,200);assert.equal(h.calls[0].args.p_time_zone,'America/Chicago');
  if(format==='PDF'){assert.equal(res.body.timeZone,'America/Chicago');assert.equal(res.body.exportTimeZone,'America/Chicago');assert.equal(res.body.items[0].worked_seconds,3600);}
  else {const text=format==='CSV'?res.body:XLSX.utils.sheet_to_csv(XLSX.read(res.body,{type:'buffer'}).Sheets.Attendance);assert.match(text,/09:00:00 AM/);assert.match(text,/GMT-6/);assert.match(text,/3600/);assert.match(text,/America\/Chicago/);}
 }
});
function harness(result={items:[],total:0},error=null,profiles=[]){const handlers=new Map(),calls=[];const authenticate=()=>{},adminOnly=()=>{};
 registerClientRoutes({get:(path,...args)=>handlers.set('GET '+path,args),post:(path,...args)=>handlers.set('POST '+path,args),put:(path,...args)=>handlers.set('PUT '+path,args)},{authenticate,adminOnly,fail:(res,code,error)=>res.status(code).json({error}),audit:async(...args)=>calls.push({audit:args}),db:{from:table=>table==='client_project_access'?{select(){return this;},eq(){return this;},is:async()=>({data:[{user_id:actor,project_id:project,access_level:'VIEW_PLAN',revoked_at:null,projects:{id:project,name:'Support',is_active:true}}],error:null})}:({select:columns=>({in:async(column,ids)=>{calls.push({table,columns,column,ids});return {data:profiles,error:null};}})}),rpc:async(name,args)=>{calls.push({name,args});return {data:result,error};}}});
 const invoke=async(path,body={})=>{const res={code:200,headers:{},status(code){this.code=code;return this;},json(body){this.body=body;return this;},set(key,value){this.headers[key]=value;return this;},attachment(name){this.file=name;return this;},type(type){this.mime=type;return this;},send(body){this.body=body;return this;},end(){return this;}};await handlers.get(path).at(-1)({body,profile:{id:actor,role:'CLIENT',status:'ACTIVE'},params:{id:actor},requestId:'request'},res,e=>{throw e;});return res;};return {handlers,calls,invoke,adminOnly,authenticate};}
test('client filters reject malformed dates, forged IDs and unbounded queries',()=>{
 for(const bad of [{...filter,from:'2026-02-30'},{...filter,to:'2028-01-01'},{...filter,projectIds:['bad']},{...filter,page:1.5},{...filter,status:'DELETED'},{...filter,projectIds:'all'}])assert.equal(clientFilters(bad),null);
 assert.deepEqual(clientFilters({...filter,projectIds:[project,project]}).p_projects,[project]);
 assert.equal(clientFilters(filter,true).p_size,10000);
});
test('client read always uses authenticated actor and does not trust caller identity or page size',async()=>{
 const h=harness();const r=await h.invoke('POST /v1/client/attendance/search',{...filter,p_actor:'admin',userId:'other',pageSize:100000});
 assert.equal(r.code,200);assert.equal(h.calls[0].args.p_actor,actor);assert.equal(h.calls[0].args.p_size,25);assert.equal(r.headers['Cache-Control'],'no-store');
 assert.equal(h.handlers.get('GET /v1/admin/client-access')[1],h.adminOnly);
 assert.equal(h.handlers.get('PUT /v1/admin/client-access/:id')[1],h.adminOnly);
});
test('revoked or forged project access blocks searches and exports without revealing DB details',async()=>{
 for(const path of ['POST /v1/client/attendance/search','POST /v1/client/attendance/export']){
 const h=harness(null,{message:'PROJECT_ACCESS_DENIED'});const r=await h.invoke(path,{...filter,format:'CSV'});assert.equal(r.code,403);assert.ok(!r.body.error.includes('PROJECT_ACCESS_DENIED'));
 }
});
test('exports are freshly authorized and generate real Excel and safe CSV',async()=>{
 const data={total:1,items:[{employee_name:'=HYPERLINK("bad")',project_name:'Project A',clock_in_at:'2026-11-01T00:00:00Z',clock_out_at:'2026-11-01T01:00:00Z',worked_seconds:3600,activities:[{description:'@payload',duration_seconds:3600,ended_at:'2026-11-01T01:00:00Z'}]}]};
 for(const format of ['CSV','XLSX']){const h=harness(data);const res=await h.invoke('POST /v1/client/attendance/export',{...filter,format});assert.equal(h.calls[0].name,'client_attendance_v2');assert.equal(h.calls[0].args.p_actor,actor);assert.ok(h.calls.some(c=>c.audit));
 if(format==='CSV')assert.ok(res.body.includes("'=HYPERLINK"));else{const book=XLSX.read(res.body,{type:'buffer'});const rows=XLSX.utils.sheet_to_json(book.Sheets.Attendance,{header:1});assert.equal(rows[1][0],"'=HYPERLINK(\"bad\")");assert.equal(rows[1][4],3600);assert.ok(!book.Sheets.Attendance.A2.f);}}
 assert.equal(safeSpreadsheetText('\t=1+1'),"'\t=1+1");
});
test('oversized exports are explicitly blocked instead of silently truncated',async()=>{
 const h=harness({items:[],total:10001});assert.equal((await h.invoke('POST /v1/client/attendance/export',{...filter,format:'CSV'})).code,422);assert.ok(!h.calls.some(c=>c.audit));
});
test('client legacy route allowlist denies mutation and unrelated API access',()=>{
 const s=readFileSync(new URL('../server/index.js',import.meta.url),'utf8');const start=s.indexOf("  if (req.profile.role === 'CLIENT' && ![");const end=s.indexOf('  return next();',start);const code=s.slice(start,end)+'\nnext();';
 for(const [method,path,allow]of [['GET','/v1/me',true],['POST','/v1/client/attendance/export',true],['GET','/v1/users',false],['GET','/v1/projects',false],['GET','/v1/time-entries',false],['POST','/v1/time-entries/clock-in',false],['POST','/v1/time-entries/manual',false],['PATCH','/v1/me',false],['POST','/v1/invitations',false]]){
 let allowed=false,status;vm.runInNewContext('(function(){'+code+'})();',{req:{profile:{role:'CLIENT'},method,path},res:{},next:()=>{allowed=true;},fail:(_r,s)=>{status=s;}});assert.equal(allowed,allow,method+path);if(!allow)assert.equal(status,403);
 }
});

test('attendance photos remain part of the authorized RPC result',async()=>{
 const employee='00000000-0000-4000-8000-000000000499';
 const h=harness({items:[{user_id:employee,employee_picture_url:'https://example.test/current.jpg'}],total:1});
 const r=await h.invoke('POST /v1/client/attendance/search',filter);
 assert.equal(r.body.items[0].employee_picture_url,'https://example.test/current.jpg');assert.ok(!h.calls.some(c=>c.table));
});
test('employee and view filters are validated and passed to authorized searches',async()=>{
 assert.equal(clientFilters({...filter,employeeId:'invalid'}),null);assert.equal(clientFilters({...filter,view:'raw'}),null);
 const h=harness();await h.invoke('POST /v1/client/attendance/search',{...filter,employeeId:actor,view:'employees',projectIds:[project,project]});
 assert.equal(h.calls[0].args.p_employee,actor);assert.equal(h.calls[0].args.p_view,'employees');assert.deepEqual(h.calls[0].args.p_projects,[project]);
});
test('employee summary exports contain whole-result totals and safe text',async()=>{
 for(const format of ['CSV','XLSX']){
 const h=harness({total:1,items:[{employee_name:'=Unsafe',project_names:['Project A','Project B'],shifts:7,active:1,worked_seconds:7200}]});
 const r=await h.invoke('POST /v1/client/attendance/export',{...filter,view:'employees',employeeId:actor,format});
 assert.equal(h.calls[0].args.p_view,'employees');assert.equal(h.calls[0].args.p_employee,actor);
 if(format==='CSV'){assert.ok(r.body.includes('Working now'));assert.ok(r.body.includes("'=Unsafe"));assert.ok(r.body.includes('7200'));}
 else {const book=XLSX.read(r.body,{type:'buffer'}),rows=XLSX.utils.sheet_to_json(book.Sheets.Attendance,{header:1});assert.equal(rows[1][2],7);assert.equal(rows[1][4],7200);assert.equal(rows[1][0],"'=Unsafe");}
 }
});

test('activity PDF data is freshly authorized and scoped to the selected employee',async()=>{
 const row={user_id:actor,employee_name:'Alex',project_name:'Support',worked_seconds:3600,activities:[{description:'Tickets',duration_seconds:3600}]};
 const h=harness({items:[row],total:1,shifts:1,worked_seconds:3600});
 const r=await h.invoke('POST /v1/client/attendance/export',{...filter,format:'PDF',employeeId:actor});
 assert.equal(r.code,200);assert.equal(r.headers['Cache-Control'],'no-store');assert.equal(r.body.activity_items[0].activities[0].description,'Tickets');assert.equal(h.calls[0].args.p_employee,actor);assert.ok(h.calls.some(c=>c.audit));
 const summary=harness({items:[row],total:1});await summary.invoke('POST /v1/client/attendance/export',{...filter,format:'PDF',view:'employees',employeeId:actor});
 const reads=summary.calls.filter(c=>c.name);assert.equal(reads.length,2);assert.equal(reads[0].args.p_view,'employees');assert.equal(reads[1].args.p_view,'shifts');assert.ok(reads.every(c=>c.args.p_employee===actor&&c.args.p_actor===actor));
 const denied=harness(null,{message:'PROJECT_ACCESS_DENIED'});assert.equal((await denied.invoke('POST /v1/client/attendance/export',{...filter,format:'PDF'})).code,403);
});

test('planned reporting validates statuses and always rechecks the authenticated project scope',async()=>{assert.equal(clientFilters({...filter,attendanceStatus:'OTHER'}),null);assert.equal(clientFilters({...filter,reporting:'RAW'}),null);const h=harness();await h.invoke('POST /v1/client/attendance/search',{...filter,reporting:'PLANNED',attendanceStatus:'LATE',p_actor:'forged'});assert.equal(h.calls[0].name,'client_attendance_v4');assert.equal(h.calls[0].args.p_actor,actor);assert.equal(h.calls[0].args.p_attendance,'LATE');});
test('planned CSV and Excel include scheduled times, attendance differences and employee absence totals',async()=>{for(const format of ['CSV','XLSX']){const h=harness({total:1,items:[{employee_name:'Alex',project_name:'Support',clock_in_at:null,clock_out_at:null,worked_seconds:0,activities:[],planned_start_at:'2026-11-01T00:00:00Z',planned_end_at:'2026-11-01T08:00:00Z',difference_minutes:null,attendance_status:'NO_SHOW'}]});const r=await h.invoke('POST /v1/client/attendance/export',{...filter,format,reporting:'PLANNED',attendanceStatus:'NO_SHOW'});assert.equal(h.calls[0].args.p_attendance,'NO_SHOW');const rows=format==='CSV'?r.body:XLSX.utils.sheet_to_json(XLSX.read(r.body,{type:'buffer'}).Sheets.Attendance,{header:1});assert.ok(JSON.stringify(rows).includes('NO_SHOW'));assert.ok(JSON.stringify(rows).includes('Not clocked in'));assert.ok(JSON.stringify(rows).includes('Planned start'));}const h=harness({total:1,items:[{employee_name:'Alex',project_names:['Support'],shifts:3,active:0,worked_seconds:3600,planned_seconds:7200,late:1,absences:1}]});const r=await h.invoke('POST /v1/client/attendance/export',{...filter,format:'XLSX',reporting:'PLANNED',view:'employees'});const rows=XLSX.utils.sheet_to_json(XLSX.read(r.body,{type:'buffer'}).Sheets.Attendance,{header:1});assert.deepEqual(rows[1].slice(5,9),[7200,1,1,'Philippine time · Asia/Manila']);});


test('admin client directory returns current photos and access levels behind admin authorization',async()=>{
 const routes=new Map(),calls=[],adminOnly=()=>{},authenticate=()=>{};
 const clients=[{id:actor,full_name:'Client',email:'client@example.test',status:'ACTIVE',profile_picture_url:'https://example.test/new-photo.jpg'}];
 const access=[{user_id:actor,project_id:project,access_level:'VIEW_PLAN'}];
 const db={from(table){const query={select(columns){calls.push({table,columns});return this;},eq(){return this;},is(){return this;},order(){return this;},then(resolve,reject){return Promise.resolve({data:table==='profiles'?clients:table==='client_project_access'?access:[{id:project,name:'Support',is_active:true}],error:null}).then(resolve,reject);}};return query;}};
 registerClientRoutes({get:(path,...handlers)=>routes.set(path,handlers),post(){},put(){}},{db,authenticate,adminOnly,fail(){},audit(){}});
 const handlers=routes.get('/v1/admin/client-access');assert.equal(handlers[0],authenticate);assert.equal(handlers[1],adminOnly);
 const res={set(){return this;},json(body){this.body=body;return this;}};
 await handlers.at(-1)({},res,error=>{throw error;});
 assert.equal(res.body.clients[0].profile_picture_url,clients[0].profile_picture_url);
 assert.equal(res.body.access[0].access_level,'VIEW_PLAN');
 assert(calls.find(c=>c.table==='profiles').columns.includes('profile_picture_url'));
 assert(calls.find(c=>c.table==='client_project_access').columns.includes('access_level'));
});

test('CSV and Excel use the selected zone with Israel winter/summer offsets and stable durations',async()=>{
 for(const [stamp,expected] of [['2026-12-01T09:00:00Z','11:00:00 AM GMT+2'],['2026-07-01T09:00:00Z','12:00:00 PM GMT+3']])for(const format of ['CSV','XLSX']){
  const data={total:1,items:[{employee_name:'Employee',project_name:'Support',clock_in_at:stamp,clock_out_at:new Date(Date.parse(stamp)+3600000).toISOString(),worked_seconds:3600,activities:[]}]};
  const h=harness(data);const res=await h.invoke('POST /v1/client/attendance/export',{...filter,format,exportTimeZone:'Asia/Jerusalem'});
  const text=format==='CSV'?res.body:XLSX.utils.sheet_to_csv(XLSX.read(res.body,{type:'buffer'}).Sheets.Attendance);
  assert.match(text,/Israel time/);assert(text.includes(expected),text);assert.match(text,/3600/);
 }
});
test('PDF response preserves selected timezone and invalid export zones never access attendance',async()=>{
 const h=harness({total:0,items:[]});const pdf=await h.invoke('POST /v1/client/attendance/export',{...filter,format:'PDF',exportTimeZone:'Asia/Jerusalem'});assert.equal(pdf.body.exportTimeZone,'Asia/Jerusalem');const bad=harness();const res=await bad.invoke('POST /v1/client/attendance/export',{...filter,format:'CSV',exportTimeZone:'Not/A_Zone'});assert.equal(res.code,400);assert.equal(bad.calls.length,0);
});

test('client directory uses trusted actor, bounded name search and authorized projects only',async()=>{
 const h=harness({items:[],total:0});const r=await h.invoke('POST /v1/client/employees/search',{projectIds:[project,project],search:' Alice ',page:2,p_actor:'forged'});assert.equal(r.code,200);assert.equal(r.headers['Cache-Control'],'no-store');assert.equal(h.calls[0].name,'client_employee_directory');assert.equal(h.calls[0].args.p_actor,actor);assert.equal(h.calls[0].args.p_search,'Alice');assert.equal(h.calls[0].args.p_size,25);assert.equal(h.calls[0].args.p_projects.length,1);
 const bad=harness();assert.equal((await bad.invoke('POST /v1/client/employees/search',{projectIds:['bad']})).code,400);assert.equal(bad.calls.length,0);
 const denied=harness(null,{message:'PROJECT_ACCESS_DENIED'});assert.equal((await denied.invoke('POST /v1/client/employees/search',{projectIds:[project]})).code,403);
});

test('client sorting validates the allowlist and is forwarded only to scoped planned reporting',async()=>{assert.equal(clientFilters({...filter,sort:'worked_seconds desc; drop table profiles'}),null);const h=harness();await h.invoke('POST /v1/client/attendance/search',{...filter,reporting:'PLANNED',sort:'worked_desc'});assert.equal(h.calls[0].name,'client_attendance_v4');assert.equal(h.calls[0].args.p_sort,'worked_desc');assert.equal(h.calls[0].args.p_actor,actor);});


test('export durations preserve seconds and hours above 24 with usable workbook metadata',async()=>{
 const h=harness({total:1,items:[{employee_name:'Alex',project_name:'Support',clock_in_at:'2026-11-01T00:00:00Z',clock_out_at:null,worked_seconds:90061}]});
 const r=await h.invoke('POST /v1/client/attendance/export',{...filter,format:'XLSX'});
 const book=XLSX.read(r.body,{type:'buffer',cellStyles:true}),sheet=book.Sheets.Attendance,rows=XLSX.utils.sheet_to_json(sheet,{header:1});
 assert.equal(rows[1][4],90061);assert.equal(rows[1][rows[0].indexOf('Worked time (h m s)')],'25h 01m 01s');
 assert.match(rows[1].at(-1),/provisional/);assert.equal(sheet['!autofilter'].ref,'A1:J2');assert.ok(sheet['!cols'].length>=10);
 assert.ok(book.Sheets['Report information']);assert.equal(sheet.E2.t,'n');
});
