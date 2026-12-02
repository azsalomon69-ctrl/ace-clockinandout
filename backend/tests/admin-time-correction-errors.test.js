import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../server/index.js',import.meta.url),'utf8');
const start=source.indexOf("app.patch('/v1/time-entries/:id/admin-time'");
const route=source.slice(start,source.indexOf("app.post('/v1/time-entries/:id/overtime/approve'",start));
async function invoke(error){
 let handler;const forwarded=[],calls=[];
 vm.runInNewContext(route,{app:{patch:(path,...handlers)=>handler=handlers.at(-1)},authenticate(){},adminOnly(){},isTimestamp:value=>Number.isFinite(Date.parse(value)),Date,fail:(res,status,error)=>res.status(status).json({error}),db:{rpc:async(name,args)=>{calls.push({name,args});return {data:{id:'entry'},error};}}});
 const res={statusCode:200,status(code){this.statusCode=code;return this},json(body){this.body=body;return this}};
 await handler({params:{id:'entry'},profile:{id:'admin'},body:{clockInAt:'2026-12-01T15:00:00Z',clockOutAt:'2026-12-02T00:00:00Z'}},res,e=>forwarded.push(e));
 return {res,forwarded,calls};
}
test('protected activity correction returns an actionable conflict instead of 500',async()=>{
 const {res,forwarded}=await invoke({code:'P0001',message:'ACTIVITY_TIME_CONFLICT: recorded activities prevent changing clock-in'});
 assert.equal(res.statusCode,409);assert.match(res.body.error,/Recorded activity times/);assert.equal(forwarded.length,0);
});
test('overlapping correction reports an actionable conflict',async()=>{
 const {res}=await invoke({code:'P0001',message:'TIME_ENTRY_OVERLAP'});assert.equal(res.statusCode,409);assert.match(res.body.error,/overlaps/);
});
test('successful correction uses the existing audited RPC and exact requested times',async()=>{
 const {res,calls}=await invoke(null);assert.equal(res.statusCode,200);assert.equal(res.body.id,'entry');assert.equal(calls[0].name,'admin_correct_entry');assert.equal(calls[0].args.p_clock_in,'2026-12-01T15:00:00.000Z');assert.equal(calls[0].args.p_clock_out,'2026-12-02T00:00:00.000Z');
});
