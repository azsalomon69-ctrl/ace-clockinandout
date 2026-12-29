import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import '../../frontend/js/client-report-status.js';
const status=globalThis.ACEClientReportStatus;
test('History hides only requested vocabulary and retains factual status without mutating records',()=>{
 for(const removed of status.removed){const row={attendance_status:removed,clock_in_at:'2027-01-01T00:00:00Z',clock_out_at:'2027-01-01T01:00:00Z',worked_seconds:3600};const before=JSON.stringify(row);assert.equal(status.label(row),'Completed');assert.equal(JSON.stringify(row),before);}
 for(const [code,label]of [['LATE','Late'],['NO_SHOW','No-show'],['PLANNED','Scheduled']])assert.equal(status.label({attendance_status:code}),label);
 assert.equal(status.label({attendance_status:'UNSCHEDULED',clock_in_at:'2027-01-01T00:00:00Z'}),'On shift');
 assert.equal(status.label({attendance_status:'WAITING',planned_start_at:'2027-01-01T00:00:00Z'}),'Scheduled');
 assert.equal(status.label({attendance_status:'ON_TIME'},false),'On time');
});
test('employee selection preserves choices across searches and deduplicates IDs with a clear limit',()=>{
 const context={window:{}};vm.runInNewContext(readFileSync(new URL('../../frontend/js/client-employee-picker.js',import.meta.url),'utf8'),context);
 const selection=context.window.ACEClientEmployeePicker.selection(),a='00000000-0000-4000-8000-000000000701',b='00000000-0000-4000-8000-000000000702';
 selection.set([a,a.toUpperCase(),b,'bad']);assert.deepEqual([...selection.values()],[a,b]);selection.toggle(a,false);assert.deepEqual([...selection.values()],[b]);
 const ids=Array.from({length:101},(_,i)=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0'));selection.set(ids.slice(0,100));assert.equal(selection.toggle(ids[100],true),false);assert.equal(selection.values().length,100);selection.set([]);assert.equal(selection.values().length,0);
});
test('multi-employee migration preserves prior RPC and applies the employee predicate before aggregation',()=>{
 const sql=readFileSync(new URL('../../supabase/migrations/0072_client_multi_employee_reports.sql',import.meta.url),'utf8');assert.match(sql,/client_attendance_v5/);assert.match(sql,/client_attendance_v6/);assert.match(sql,/user_id=any\(p_employees\)/);assert.match(sql,/cardinality\(p_employees\)>100/);assert.match(sql,/from public,anon,authenticated/);assert.match(sql,/to service_role/);assert.doesNotMatch(sql,/drop\s+function|delete\s+from|update\s+public\./i);
});
