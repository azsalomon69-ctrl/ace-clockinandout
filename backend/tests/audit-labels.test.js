import test from 'node:test';
import assert from 'node:assert/strict';
import {readableAuditDescription,resolveAuditLabels,auditNameSearch} from '../server/audit-labels.js';
const client='a76c954b-89b8-4876-91b2-d116ba1df66b',project='7631519a-c0f9-4be9-8040-ebae9d431323';
test('client access events show names and keep the recorded evidence unchanged',()=>{
 const event={description:`Granted client ${client} read-only access to project ${project}`};
 assert.equal(readableAuditDescription(event,new Map([[client,'Akio Zaki'],[project,'Information Technology']])),'Granted client Akio Zaki read-only access to project Information Technology');
 assert(event.description.includes(client));
});
test('captured historical names take precedence over renamed live records',()=>{
 const event={description:`Updated project ${project}`,details:{record:{id:project,name:'Original campaign name'}}};
 assert.equal(readableAuditDescription(event,new Map([[project,'Renamed project']])),'Updated project Original campaign name');
});
test('unresolvable deleted references do not expose UUIDs in the visible description',()=>{
 assert.equal(readableAuditDescription({description:`Revoked client ${client} access to project ${project}`}), 'Revoked client Unavailable record access to project Unavailable record');
});
test('saved clock events use plain language without an action ID',()=>{
 assert.equal(readableAuditDescription({action:'CLOCK_IN (pc web)',description:`Synced queued clock action ${client}`}), 'Clock-in confirmed from a saved device request.');
 assert.equal(readableAuditDescription({action:'CLOCK_OUT (pc web)',description:`Synced queued clock action ${client}`}), 'Clock-out confirmed from a saved device request.');
});
test('audit names are resolved in batches without changing pagination or original descriptions',async()=>{
 const calls=[];const db={from:table=>({select(){return this},async in(key,ids){calls.push({table,ids});return {data:table==='profiles'?[{id:client,full_name:'Akio'}]:[{id:project,name:'IT'}]};}})};
 const description=`Revoked client ${client} access to project ${project}`;
 const result=await resolveAuditLabels(db,{items:[{description},{description}],total:204,page:2});
 assert.equal(calls.length,2);assert.equal(result.total,204);assert.equal(result.page,2);assert.equal(result.items[0].description,description);assert.equal(result.items[0].display_description,'Revoked client Akio access to project IT');
});
test('name lookup failure leaves audit events readable rather than breaking the log',async()=>{
 const db={from:()=>({select(){return this},in(){return Promise.reject(Error('Unavailable'));}})};
 const result=await resolveAuditLabels(db,[{description:`Project ${project}`}]);assert.equal(result[0].display_description,'Project Unavailable record');
});
test('search can resolve names to IDs used by older descriptions',async()=>{
 const db={from:table=>({select(){return this},or(){return this},ilike(){return this},async limit(){return {data:[{id:table==='profiles'?client:project}]};}})};
 assert.deepEqual(await auditNameSearch(db,'Akio'),[client,project]);
});
