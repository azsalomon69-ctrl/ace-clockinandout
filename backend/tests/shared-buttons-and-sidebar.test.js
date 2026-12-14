import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync,readdirSync} from 'node:fs';
import {parse} from 'parse5';
const source=readFileSync(new URL('../../frontend/js/script.js',import.meta.url),'utf8');
test('each page with action controls loads the shared button styles and classifier',()=>{
 const root=new URL('../../frontend/',import.meta.url);
 let checked=0;
 for(const file of readdirSync(root).filter(name=>name.endsWith('.html'))){
  const html=readFileSync(new URL(file,root),'utf8');
  let hasActions=false;
  const visit=node=>{
   const attrs=Object.fromEntries((node.attrs||[]).map(a=>[a.name,a.value]));
   if(node.tagName==='button'||node.tagName==='input'&&['submit','button','reset'].includes(attrs.type)||node.tagName==='a'&&(attrs.class||'').split(/\s+/).includes('btn'))hasActions=true;
   for(const child of node.childNodes||[])visit(child);
  };
  visit(parse(html));
  if(!hasActions)continue;
  checked++;
  assert.match(html,/href="\/?css\/components\.css(?:[?" ])/ ,file+' must load the shared button stylesheet');
  assert.match(html,/src="\/?js\/button-controls\.js(?:[?" ])/ ,file+' must classify its action controls');
 }
 assert(checked>0,'Application pages must be checked');
});

test('button icons use inline-start before a label and inline-end after it',()=>{
 const buttons=readFileSync(new URL('../../frontend/js/button-controls.js',import.meta.url),'utf8');
 const helper=buttons.slice(buttons.indexOf('    function inlineIconPosition('),buttons.indexOf('    function classify('));
 const context=vm.createContext({});vm.runInContext(helper,context);
 assert.equal(context.inlineIconPosition({nextSibling:{textContent:'Save changes',nextSibling:null}}),'inline-start');
 assert.equal(context.inlineIconPosition({nextSibling:{textContent:'\n ',nextSibling:{textContent:'Download',nextSibling:null}}}),'inline-start');
 assert.equal(context.inlineIconPosition({nextSibling:{textContent:'\n ',nextSibling:null}}),'inline-end');
});
test('action icons follow the action rather than a noun such as project or login',()=>{
 const fn=source.slice(source.indexOf('    function inferActionIcon('),source.indexOf('    const addActionButtonIcon',source.indexOf('    function inferActionIcon(')));
 const context=vm.createContext({inferIcon:()=> 'info'});vm.runInContext(fn,context);
 for(const [label,expected] of [['Delete project','trash'],['Delete Google login','trash'],['Save changes','check'],['Clear filters','eraser'],['Refresh','refresh-cw'],['Restore access','rotate-ccw'],['Export report','download'],['Cancel shift','x'],['Invite client','user-plus'],['Change activity','square-pen']])assert.equal(context.inferActionIcon(label),expected,label);
});
test('sidebar moves focus before hiding and makes closed mobile links inert',()=>{
 const calls=[],classes=new Set();const document={activeElement:null};
 class Element{constructor(name){this.name=name;}focus(){document.activeElement=this;calls.push('focus:'+this.name);}matches(tag){return this.name===tag;}setAttribute(key,value){this[key]=value;}}
 const main=new Element('main'),link=new Element('link'),toggle=new Element('toggle');
 const sidebar={inert:false,contains:node=>node===link,removeAttribute:key=>calls.push('remove:'+key),setAttribute(key,value){assert(!this.contains(document.activeElement),'Focused sidebar must not be aria-hidden');calls.push(key+':'+value);},querySelector:()=>link};
 document.activeElement=link;document.contains=()=>true;document.querySelector=()=>main;document.body={classList:{contains:key=>classes.has(key),toggle:(key,on)=>on?classes.add(key):classes.delete(key)}};
 const context=vm.createContext({sidebar,compactNavigation:{matches:true},mobileReturnFocus:null,mobileToggle:toggle,document,HTMLElement:Element,employeeBottomNav:null,requestAnimationFrame:fn=>fn(),window:{dispatchEvent(){}},CustomEvent:class{}});
 const fn=source.slice(source.indexOf('    const setMobileNavigation ='),source.indexOf('    window.ACECloseMobileNavigation',source.indexOf('    const setMobileNavigation =')));
 vm.runInContext(fn+';setMobileNavigation(false,{restoreFocus:false});',context);
 assert.equal(document.activeElement,main);assert.equal(sidebar.inert,true);assert(calls.indexOf('focus:main')<calls.indexOf('aria-hidden:true'));
 vm.runInContext('setMobileNavigation(true);',context);assert.equal(sidebar.inert,false);assert.equal(document.activeElement,link);
 vm.runInContext('setMobileNavigation(false);',context);assert.equal(document.activeElement,main);assert.equal(sidebar.inert,true);
});

test('closing a dialog restores focus before hiding its content',()=>{
 const calls=[];const document={activeElement:null,body:{classList:{remove(){}}},querySelector:()=>null};
 const trigger={isConnected:true,focus(){document.activeElement=this;calls.push('focus');}};
 const inside={};const modal={dataset:{},_trigger:trigger,contains:node=>node===inside,classList:{remove:()=>calls.push('closed')},setAttribute:(name,value)=>{assert.notEqual(document.activeElement,inside);calls.push('hidden');}};
 document.activeElement=inside;document.getElementById=()=>modal;
 const fn=source.slice(source.indexOf('function closeModal('),source.indexOf('// Shared application dialogs',source.indexOf('function closeModal(')));
 vm.runInNewContext(fn+';closeModal("dialog");',{document});assert.deepEqual(calls,['focus','hidden','closed']);assert.equal(modal.inert,true);
});
