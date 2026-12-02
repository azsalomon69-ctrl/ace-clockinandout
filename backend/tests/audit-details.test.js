import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {auditRequestDetails,auditRecordDetails} from '../server/audit-details.js';
test('audit keeps business inputs and export mode without credentials or unknown nested data',()=>{
 const details=auditRequestDetails({body:{name:'Campaign',note:'Work done',max_shift_hours:9,password:'secret',access_token:'token',filters:{exportMode:'ACTIVITY',userId:'employee',authorization:'secret'},description:{token:'no'}},params:{id:'one',token:'no'},headers:{authorization:'secret'}});
 assert.deepEqual(details,{inputs:{name:'Campaign',note:'Work done',max_shift_hours:9,filters:{userId:'employee',exportMode:'ACTIVITY'}},targets:{id:'one'}});
 assert(!JSON.stringify(details).includes('secret'));
});
test('audit preserves empty strings, zero and false rather than dropping provided values',()=>{
 assert.deepEqual(auditRequestDetails({body:{description:'',grace_minutes:0,status:false,departmentId:null}}).inputs,{description:'',status:false,departmentId:null,grace_minutes:0});
});
test('deleted record snapshot excludes tokens and private URLs',()=>{
 assert.deepEqual(auditRecordDetails({id:'one',name:'Old campaign',status:'ARCHIVED',token:'private',profile_picture_url:'private-url'}),{id:'one',name:'Old campaign',status:'ARCHIVED'});
});
const source=readFileSync(new URL('../../frontend/js/admin-sections.js',import.meta.url),'utf8');
function markup(event){const fn=source.slice(source.indexOf('function auditDetailsMarkup('),source.indexOf('function openAdminDetailsDrawer('));return vm.runInNewContext(fn+';auditDetailsMarkup(event)',{event,Intl,Date,esc:v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),humanizeEnum:v=>String(v).replaceAll('_',' ')});}
test('audit drawer displays actual before/after values and escapes submitted text',()=>{
 const html=markup({details:{changes:[{table:'time_entries',before:{duration_seconds:0,final_note:'<img src=x onerror=alert(1)>'},after:{duration_seconds:32400,final_note:'Done'}}],inputs:{reason:'<script>bad</script>'}},request_id:'request-one',entity_id:'entry-one',ip_address:'127.0.0.1'});
 assert.match(html,/Worked time/);assert.match(html,/0h 0m 0s/);assert.match(html,/9h 0m 0s/);assert.match(html,/&lt;script&gt;/);assert(!html.includes('<script>'));assert.match(html,/Request ID/);assert.match(html,/entry-one/);
});
test('legacy audit records explain missing historical evidence and still show technical context',()=>{
 const html=markup({details:{},user_agent:'Browser',request_id:'one'});assert.match(html,/not captured/);assert.match(html,/Technical details/);assert.match(html,/Browser/);
});

test('schema rollout retries only a missing details column and preserves the original event',async()=>{
 const {recoverLegacyAuditInsert}=await import('../server/audit-details.js');
 const calls=[],db={from:table=>({insert:async event=>{calls.push({table,event});return {error:null};}})};
 const event={action:'UPDATE',description:'Changed',request_id:'request',details:{inputs:{note:'Done'}}};
 assert.equal((await recoverLegacyAuditInsert(db,{error:{code:'PGRST204',message:"details column missing"}},event)).error,null);
 assert.deepEqual(calls[0],{table:'audit_logs',event:{action:'UPDATE',description:'Changed',request_id:'request'}});
 const failure={error:{code:'23503',message:'Foreign key error'}};
 assert.equal(await recoverLegacyAuditInsert(db,failure,event),failure);assert.equal(calls.length,1);
});

test('client export evidence includes the selected projects, employee, dates and view',()=>{
 const inputs=auditRequestDetails({body:{projectIds:['project-one'],employeeId:'employee-one',from:'2026-12-01',to:'2026-12-03',view:'employees',reporting:'PLANNED',format:'PDF'}}).inputs;
 assert.deepEqual(inputs,{from:'2026-12-01',to:'2026-12-03',projectIds:['project-one'],employeeId:'employee-one',view:'employees',reporting:'PLANNED',format:'PDF'});
});

const server=readFileSync(new URL('../server/index.js',import.meta.url),'utf8');
async function searchAudit(error){
 let handlers;const filters=[],forwarded=[];let attempts=0;
 const query={select(){return this},order(){return this},or(value){filters.push(value);return this},limit(){return this}};
 const start=server.indexOf("app.get('/v1/audit-logs'");
 vm.runInNewContext(server.slice(start,server.indexOf('\napp.use(',start)),{app:{get:(path,...args)=>handlers=args},authenticate(){},adminOnly(){},pageParams:()=>({paged:false}),resolveAuditLabels:async(db,result)=>result,auditNameSearch:async()=>[],db:{from:()=>query},pagedResult:async()=>{if(attempts++===0&&error)throw error;return []}});
 const res={json(value){this.body=value;}};
 await handlers.at(-1)({query:{q:'Employee name'}},res,e=>forwarded.push(e));return {filters,forwarded,res};
}
test('audit search includes captured inputs and falls back safely before the migration',async()=>{
 const result=await searchAudit({code:'42703',message:'column audit_logs.details does not exist'});
 assert.match(result.filters[0],/details->>inputs/);assert.match(result.filters[0],/details->>changes/);assert(!result.filters[1].includes('details'));assert.equal(result.forwarded.length,0);
});
test('audit search does not hide an unrelated database failure',async()=>{
 const error={code:'XX000',message:'Database unavailable'};const result=await searchAudit(error);assert.equal(result.filters.length,1);assert.equal(result.forwarded[0],error);
});

test('event details resolve employee and project reference names',()=>{
 const html=markup({reference_names:{'employee-id':'Ethan Salomon','project-id':'Information Technology'},details:{changes:[{table:'time_entries',before:{project_id:null},after:{project_id:'project-id',user_id:'employee-id'}}]}});
 assert.match(html,/Ethan Salomon/);assert.match(html,/Information Technology/);assert(!html.includes('employee-id'));
});
