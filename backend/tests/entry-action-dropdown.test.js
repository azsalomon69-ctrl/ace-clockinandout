import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../../frontend/js/script.js',import.meta.url),'utf8');
test('entry dropdown has keyboard navigation, viewport positioning and Escape focus return',()=>{
 const document={activeElement:null};const items=Array.from({length:3},(_,i)=>({textContent:['Correct time','Stop clock-in','Move to deleted'][i],focus(){document.activeElement=this;}}));
 const handlers={};let open=false;const attrs={};
 const trigger={addEventListener:(name,fn)=>handlers['trigger:'+name]=fn,setAttribute:(name,value)=>attrs[name]=value,getBoundingClientRect:()=>({right:990,top:650,bottom:680}),focus(){document.activeElement=this;}};
 const menu={style:{},addEventListener:(name,fn)=>handlers[name]=fn,querySelectorAll:()=>items,matches:()=>open,showPopover(){open=true;handlers.toggle({newState:'open'});},hidePopover(){open=false;handlers.toggle({newState:'closed'});},getBoundingClientRect:()=>({height:180}),contains:()=>false};
 const root={querySelector:selector=>selector==='#entryActionsTrigger'?trigger:menu};
 const context=vm.createContext({document,window:{innerWidth:1000,innerHeight:720,addEventListener(){}},AbortController});
 const start=source.indexOf('function bindEntryActionDropdown('),end=source.indexOf('\nfunction ',start+1);vm.runInContext(source.slice(start,end),context);context.bindEntryActionDropdown(root);
 const key=value=>({key:value,preventDefault(){}});
 handlers['trigger:keydown'](key('ArrowDown'));assert.equal(attrs['aria-expanded'],'true');assert.equal(document.activeElement,items[0]);assert.equal(menu.style.left,'748px');assert.equal(menu.style.top,'466px');
 handlers.keydown(key('ArrowUp'));assert.equal(document.activeElement,items[2]);handlers.keydown(key('Home'));assert.equal(document.activeElement,items[0]);handlers.keydown(key('End'));assert.equal(document.activeElement,items[2]);
 handlers.keydown(key('Escape'));assert.equal(attrs['aria-expanded'],'false');assert.equal(document.activeElement,trigger);
 handlers['trigger:keydown'](key('ArrowUp'));assert.equal(document.activeElement,items[2]);handlers.keydown(key('c'));assert.equal(document.activeElement,items[0]);
});
test('entry dropdown keeps permissions and action names and uses a real button trigger',()=>{
 assert.match(source,/canManage \? .*data-slot="dropdown-menu"/);assert.match(source,/type="button" data-slot="dropdown-menu-trigger"/);
 for(const action of ['correct','approve','stop','delete'])assert.ok(source.includes('data-entry-action="'+action+'"'));
 assert.doesNotMatch(source,/<details class="entry-action-disclosure"/);assert.match(source,/role="separator"/);assert.match(source,/data-variant="destructive" data-entry-action="delete"/);
});
