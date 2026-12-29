import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import '../../frontend/js/time-zones.js';
const zones=globalThis.ACETimeZones;

test('timezone choices include Texas Central, UTC and worldwide IANA locations',()=>{
 for(const name of ['America/Chicago','America/Denver','Europe/London','Asia/Kathmandu','Pacific/Chatham','Australia/Lord_Howe','UTC'])assert.equal(zones.valid(name),true,name);
 for(const name of ['','Not/A_Zone','CST','+08:00',null,{},"America/Chicago'; drop table profiles;"])assert.equal(zones.valid(name),false);
 assert(zones.options().includes('America/Chicago'));assert(zones.options().length>100);assert.match(zones.label('America/Chicago'),/Texas.*Central/);
});
test('Central Time uses CST in winter and CDT in summer rather than a fixed offset',()=>{
 assert.equal(zones.instant('2027-01-15','09:00','America/Chicago'),'2027-01-15T15:00:00.000Z');
 assert.equal(zones.instant('2027-07-15','09:00','America/Chicago'),'2027-07-15T14:00:00.000Z');
 assert.deepEqual(zones.parts('2027-01-01T01:00:00Z','America/Chicago'),{date:'2026-12-31',time:'19:00',second:'00'});
 assert.equal(zones.parts('2027-01-01T01:00:00Z','Asia/Manila').date,'2027-01-01');
});
test('spring gaps are rejected and repeated fall times require explicit disambiguation',()=>{
 assert.throws(()=>zones.instant('2027-03-14','02:30','America/Chicago'),/does not exist/);
 assert.throws(()=>zones.instant('2027-11-07','01:30','America/Chicago'),/occurs twice/);
 assert.equal(zones.instant('2027-11-07','01:30','America/Chicago','earlier'),'2027-11-07T06:30:00.000Z');
 assert.equal(zones.instant('2027-11-07','01:30','America/Chicago','later'),'2027-11-07T07:30:00.000Z');
 assert.throws(()=>zones.instant('2027-02-30','09:00','UTC'),/valid calendar date/);
});
test('overnight shifts and local date boundaries preserve actual elapsed duration through DST',()=>{
 const seconds=(a,b)=>(Date.parse(b)-Date.parse(a))/1000;
 assert.equal(seconds(zones.instant('2027-03-13','22:00','America/Chicago'),zones.instant('2027-03-14','07:00','America/Chicago')),8*3600);
 assert.equal(seconds(zones.instant('2027-11-06','22:00','America/Chicago'),zones.instant('2027-11-07','07:00','America/Chicago')),10*3600);
 assert.equal(seconds(zones.instant('2027-03-14','00:00','America/Chicago'),zones.instant('2027-03-15','00:00','America/Chicago')),23*3600);
 assert.equal(seconds(zones.instant('2027-11-07','00:00','America/Chicago'),zones.instant('2027-11-08','00:00','America/Chicago')),25*3600);
 assert.match(zones.clock('2027-01-01T04:00:00Z','America/Chicago'),/10:00 PM/);
});
test('fractional offsets and southern-hemisphere daylight saving are supported',()=>{
 assert.equal(zones.instant('2027-01-15','09:00','Asia/Kathmandu'),'2027-01-15T03:15:00.000Z');
 assert.equal(zones.instant('2027-01-15','09:00','Pacific/Chatham'),'2027-01-14T19:15:00.000Z');
 assert.equal(zones.instant('2027-01-15','09:00','Australia/Lord_Howe'),'2027-01-14T22:00:00.000Z');
 assert.equal(zones.instant('2027-07-15','09:00','Australia/Lord_Howe'),'2027-07-14T22:30:00.000Z');
});
test('calendar boundaries tolerate locations that skipped midnight or an entire date',()=>{
 const start=zones.dayStart('2011-12-30','Pacific/Apia');
 assert.equal(zones.parts(start,'Pacific/Apia').date,'2011-12-31');
 assert.equal(start,zones.dayStart('2011-12-31','Pacific/Apia'));
});
test('start and end can choose different occurrences within the repeated fall-back hour',()=>{
 const span=zones.interval('2027-11-07','01:30','01:15','America/Chicago','earlier','later');
 assert.equal(span.startAt,'2027-11-07T06:30:00.000Z');assert.equal(span.endAt,'2027-11-07T07:15:00.000Z');
 assert.equal((Date.parse(span.endAt)-Date.parse(span.startAt))/60000,45);
 assert.throws(()=>zones.interval('2027-11-07','01:00','01:30','America/Chicago','later','earlier'),/end must be after/);
});
test('zone preference is isolated by account and invalid stored choices fall back safely',()=>{
 const storage=new Map(),context={localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}};
 vm.runInNewContext(readFileSync(new URL('../../frontend/js/time-zones.js',import.meta.url),'utf8'),context);
 const a='00000000-0000-4000-8000-000000000701',b='00000000-0000-4000-8000-000000000702';
 context.ACETimeZones.save(a,'America/Chicago');assert.equal(context.ACETimeZones.read(a),'America/Chicago');assert.equal(context.ACETimeZones.read(b),'Asia/Manila');
 context.ACETimeZones.save(a,'bad');assert.equal(context.ACETimeZones.read(a),'America/Chicago');
});
test('staging migration keeps existing RPCs and protects all timezone-aware functions',()=>{
 const sql=readFileSync(new URL('../../supabase/migrations/0071_client_time_zones.sql',import.meta.url),'utf8');
 assert.match(sql,/begin;/);assert.match(sql,/commit;/);assert.match(sql,/pg_timezone_names/);assert.match(sql,/from public,anon,authenticated/);assert.match(sql,/to service_role/);
 for(const name of ['client_attendance_v5','client_attendance_v2_tz','planning_board_tz','employee_shift_schedule_tz'])assert(sql.includes(name));
 assert.doesNotMatch(sql,/drop\s+(table|function)|delete\s+from|update\s+public\./i);
});
