import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../../frontend/js/script.js',import.meta.url),'utf8');
const handlers=source.slice(source.indexOf('async function handleClockIn('),source.indexOf('function setActionBusy('));
function fixture({active=false,fail=false,online=true}={}) {
 const calls=[],messages=[];
 const original={TimeEntryId:'entry',ClockInAt:'2026-12-29T01:00:00Z',ProjectId:'project'};
 const state={currentUser:{UserId:'employee',Role:'USER'},currentSession:active?original:null,timeEntries:active?[original]:[],isClockedIn:active};
 const button={disabled:false};
 const context=vm.createContext({
  AppState:state,
  document:{getElementById:id=>id==='clockInProject'?{value:'project'}:id==='clockOutNote'?{value:'Completed test work'}:{disabled:false}},
  window:{ACEAuth:{request:async(path,options)=>{calls.push({path,body:JSON.parse(options.body)});if(fail)throw Object.assign(new Error('Unavailable'),{status:503});return {id:'entry',clock_in_at:'2026-12-29T01:00:00Z',clock_out_at:active?'2026-12-29T01:01:00Z':null,project_id:'project'};}}},
  canOpenClockForm:()=>online,
  setActionBusy:(target,busy)=>{target.disabled=busy;},
  timeEntryRecord:entry=>({TimeEntryId:entry.id,ClockInAt:entry.clock_in_at,ClockOutAt:entry.clock_out_at,ProjectId:entry.project_id}),
  closeModal(){},startTimer(){},stopTimer(){},updateUI(){},loadPageSpecificData(){},saveEmployeeBootSnapshot(){},
  showRecordedEmployeeClockTime:()=>true,showToast:(message,type)=>messages.push({message,type})
 });
 vm.runInContext(handlers,context);
 const event={preventDefault(){},currentTarget:{querySelector:()=>button}};
 return {state,calls,messages,button,clockIn:()=>context.handleClockIn(event),clockOut:()=>context.handleClockOut(event)};
}

test('clock-in uses the online server endpoint without anchors, local taps or review',async()=>{
 const app=fixture();await app.clockIn();assert.equal(app.calls.length,1);
 assert.equal(app.calls[0].path,'/v1/time-entries/clock-in');assert.deepEqual(app.calls[0].body,{projectId:'project'});
 assert.equal(app.state.isClockedIn,true);assert.equal(app.state.currentSession.TimeEntryId,'entry');assert.equal(app.button.disabled,false);
});
test('clock-out uses the server entry and saves its confirmed response',async()=>{
 const app=fixture({active:true});await app.clockOut();assert.equal(app.calls[0].path,'/v1/time-entries/entry/clock-out');
 assert.deepEqual(app.calls[0].body,{note:'Completed test work',activityProjectId:'project'});
 assert.equal(app.state.isClockedIn,false);assert.equal(app.state.currentSession,null);assert.equal(app.state.timeEntries[0].ClockOutAt,'2026-12-29T01:01:00Z');
});
test('unconfirmed requests retain the server-known shift instead of claiming local success',async()=>{
 for(const active of [false,true]){const app=fixture({active,fail:true});await (active?app.clockOut():app.clockIn());assert.equal(app.state.isClockedIn,active);assert.equal(app.messages[0].type,'error');assert.equal(app.button.disabled,false);}
});
test('offline or duplicate submissions do not send clock requests',async()=>{
 const offline=fixture({online:false});await offline.clockIn();assert.equal(offline.calls.length,0);
 const duplicate=fixture();duplicate.button.disabled=true;await duplicate.clockIn();assert.equal(duplicate.calls.length,0);
});
test('employee page no longer loads queued-clock code or review controls',()=>{
 const html=readFileSync(new URL('../../frontend/user-dashboard.html',import.meta.url),'utf8');
 assert.doesNotMatch(html,/employee-clock-queue|employeeClockReceipt|Check for a decision|Dismiss saved clock-out/);
 assert.doesNotMatch(source,/ACEClockQueue|employeeClockState|saveEmployeeClockTap|renderEmployeeClockQueue/);
 const admin=readFileSync(new URL('../../frontend/js/admin-sections.js',import.meta.url),'utf8');
 assert.doesNotMatch(admin,/Clock sync review/);
});
