import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const backend=readFileSync(new URL('../server/index.js',import.meta.url),'utf8');
function harness(head){let handler;const builder={select(){return this;},order(){return this;},limit(){return this;}};
 const env=vm.createContext({app:{get(_path,...chain){handler=chain.at(-1);}},authenticate(){},adminOnly(){},isHeadAdmin:()=>head,fail:(res,code,error)=>res.status(code).json({error}),pageParams:()=>({paged:false}),pagedResult:async()=>[{id:'historical'}],db:{from:name=>{assert.equal(name,'help_inquiries');return builder;}}});
 vm.runInContext(backend.slice(backend.indexOf("app.get('/v1/help-requests'"),backend.indexOf('const protectHeadAdmin')),env);
 const res={status(code){this.code=code;return this;},json(value){this.body=value;return this;}};return {handler,res};}
test('historical inquiries remain restricted to the head administrator',async()=>{const h=harness(false);await h.handler({query:{}},h.res,error=>{throw error;});assert.equal(h.res.code,403);});
test('head administrator can still read historical inquiries without sending mail or writing data',async()=>{const h=harness(true);await h.handler({query:{}},h.res,error=>{throw error;});assert.equal(h.res.body[0].id,'historical');});
test('retired chat cannot submit inquiries or send notification emails',()=>{assert.doesNotMatch(backend,/app\.post\('\/v1\/help-requests'/);assert.doesNotMatch(backend,/helpRequestLimiter|ACE Help notification|ACE Help question/);});
