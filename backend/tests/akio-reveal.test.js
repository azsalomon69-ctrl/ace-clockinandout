import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../../frontend/js/akio.js',import.meta.url),'utf8');
function fixture(){
 const ctx=vm.createContext({});vm.runInContext(source.slice(source.indexOf('    function createReplyReveal'),source.indexOf('    let mounted'))+';this.create=createReplyReveal;',ctx);
 let clock=0,next=0,completed=0;const jobs=new Map(),frames=[];
 const reveal=ctx.create({schedule:fn=>{jobs.set(++next,fn);return next;},clear:id=>jobs.delete(id),now:()=>clock});
 return {reveal,frames,jobs,get completed(){return completed;},start(text){reveal.start(text,value=>frames.push(value),()=>completed++);},advance(ms){clock+=ms;const callbacks=[...jobs.values()];jobs.clear();callbacks.forEach(fn=>fn());}};
}
test('new reply pauses briefly, reveals progressively and completes once',()=>{
 const h=fixture();h.start('Hello, welcome to ACE.');assert.deepEqual(h.frames,['']);h.advance(400);assert.equal(h.frames.at(-1),'');h.advance(350);assert(h.frames.at(-1).length>0);assert(h.frames.at(-1).length<'Hello, welcome to ACE.'.length);h.advance(6000);assert.equal(h.frames.at(-1),'Hello, welcome to ACE.');assert.equal(h.completed,1);assert.equal(h.jobs.size,0);
});
test('closing finishes the full text and disposal cancels callbacks',()=>{
 const h=fixture();h.start('Saved complete reply');h.reveal.finish();assert.equal(h.frames.at(-1),'Saved complete reply');assert.equal(h.completed,1);h.advance(6000);assert.equal(h.completed,1);
 h.start('Another reply');h.reveal.cancel();const count=h.frames.length;h.advance(6000);assert.equal(h.frames.length,count);assert.equal(h.completed,1);assert.equal(h.jobs.size,0);
});
test('presentation does not split emoji surrogate pairs or modify persisted history',()=>{
 const h=fixture();h.start('Welcome 👋 to ACE');for(let n=0;n<12;n++)h.advance(100);for(const frame of h.frames)assert.doesNotMatch(frame,/\uD83D(?!\uDC4B)/u);assert.equal(h.frames.at(-1),'Welcome 👋 to ACE');
 assert.match(source,/animator\.finish\(\)/);assert.match(source,/prefers-reduced-motion/);assert.match(source,/aria-live="off"/);assert.doesNotMatch(source,/localStorage\.setItem|\/messages.*JSON\.stringify/);
});
