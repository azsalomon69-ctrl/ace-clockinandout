import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {registerInvitationResendRoutes} from '../server/invitation-resend.js';
const id='a0000000-0000-4000-8000-000000000001';
async function fixture(options={}) {
 const invitation={id,email:'invited@example.test',role:'USER',status:'PENDING',expires_at:'2999-01-01T00:00:00Z',...options.invitation};
 const profile=options.profile??null,effects=[];
 const db={from(table){return {table,insert(){return this},single(){return this},select(){return this},eq(){return this},maybeSingle(){return this}}}};
 const app=express();app.use(express.json());
 registerInvitationResendRoutes(app,{db,authenticate:(req,res,next)=>{if(req.headers['x-role']==='NONE')return res.sendStatus(401);req.profile={id:req.headers['x-admin']||'admin',role:req.headers['x-role']||'ADMIN',email:'admin@example.test'};next()},adminOnly:(req,res,next)=>req.profile.role==='ADMIN'?next():res.sendStatus(403),query:async q=>{if(q.table==='audit_logs'){if(options.auditFail)throw Error('Audit unavailable');effects.push('audit');return {id:'audit'}}return q.table==='invitations'?(options.missing?null:structuredClone(invitation)):profile},fail:(res,status,error)=>res.status(status).json({error}),audit:async()=>{if(options.auditFail)throw Error('Audit unavailable');effects.push('audit')},sendInvitationEmail:async data=>{effects.push(data);if(options.delay)await new Promise(r=>setTimeout(r,options.delay));if(options.mailFail)throw Error('Mail unavailable');return !options.notConfigured},invitationMailIssue:()=> 'Email delivery unavailable.'});
 app.use((error,req,res,next)=>res.status(500).json({error:error.message}));
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s))});
 return {effects,invitation,profile,close:()=>new Promise(r=>server.close(r)),send:async(headers={},body={},requestId=options.id||id)=>{const response=await fetch('http://127.0.0.1:'+server.address().port+'/v1/invitations/'+requestId+'/resend',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});return {status:response.status,body:await response.json().catch(()=>null),retry:response.headers.get('retry-after')}}};
}
for(const role of ['USER','CLIENT','ADMIN'])test('resends saved '+role+' invitation without allowing recipient or role override',async()=>{
 const h=await fixture({invitation:{role}});try{const r=await h.send({}, {email:'attacker@example.test',role:'ADMIN'});assert.equal(r.status,200);assert.equal(r.body.email_sent,true);assert.deepEqual(h.effects,['audit',{email:'invited@example.test',role,invitedBy:'admin@example.test'}]);assert.equal(h.invitation.status,'PENDING')}finally{await h.close()}
});
for(const role of ['USER','CLIENT','NONE'])test('resend rejects '+role+' caller',async()=>{const h=await fixture();try{const r=await h.send({'x-role':role});assert.equal(r.status,role==='NONE'?401:403);assert.deepEqual(h.effects,[])}finally{await h.close()}});
for(const [name,options,status] of [
 ['missing',{missing:true},404],['invalid id',{id:'invalid'},400],['expired',{invitation:{expires_at:'2000-01-01T00:00:00Z'}},409],['cancelled',{invitation:{status:'CANCELLED'}},409],['accepted but missing profile',{invitation:{status:'ACCEPTED'}},409],['archived',{profile:{role:'USER',status:'DENIED'}},409],['role changed',{profile:{role:'CLIENT',status:'ACTIVE'}},409],['removed login',{profile:{role:'USER',status:'ACTIVE',permanently_deleted_at:'2026-01-01'}},409]])test('resend rejects '+name+' without sending',async()=>{const h=await fixture(options);try{assert.equal((await h.send()).status,status);assert.deepEqual(h.effects,[])}finally{await h.close()}});
test('accepted invitation can resend to its still active account',async()=>{const h=await fixture({invitation:{status:'ACCEPTED'},profile:{role:'USER',status:'ACTIVE'}});try{assert.equal((await h.send()).body.email_sent,true)}finally{await h.close()}});
test('simultaneous resend attempts across admins send once and return retry-after',async()=>{const h=await fixture({delay:50});try{const results=await Promise.all([h.send({'x-admin':'one'}),h.send({'x-admin':'two'})]);assert.deepEqual(results.map(x=>x.status).sort(),[200,429]);assert.ok(Number(results.find(x=>x.status===429).retry)>0);assert.equal(h.effects.filter(x=>typeof x==='object').length,1)}finally{await h.close()}});
for(const options of [{mailFail:true},{notConfigured:true}])test('delivery failure is reported and repeated send remains throttled',async()=>{const h=await fixture(options);try{const r=await h.send();assert.equal(r.status,200);assert.equal(r.body.email_sent,false);assert.equal(r.body.email_issue,'Email delivery unavailable.');assert.equal((await h.send()).status,429)}finally{await h.close()}});
test('audit failure prevents mail sending',async()=>{const h=await fixture({auditFail:true});try{assert.equal((await h.send()).status,500);assert.deepEqual(h.effects,[])}finally{await h.close()}});
test('per-admin limiter caps total resend attempts',async()=>{const h=await fixture();try{for(let n=0;n<10;n++)await h.send();const r=await h.send();assert.equal(r.status,429);assert.match(r.body.error,/15 minutes/)}finally{await h.close()}});

test('UUID letter case cannot bypass the invitation cooldown',async()=>{const h=await fixture();try{assert.equal((await h.send()).status,200);assert.equal((await h.send({'x-admin':'other'},{},id.toUpperCase())).status,429)}finally{await h.close()}});
