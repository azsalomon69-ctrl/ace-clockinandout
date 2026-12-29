import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { parseFragment } from 'parse5';
import {readCssSource} from '../../scripts/css-source.mjs';
import {setImmediate} from 'node:timers/promises';
const stateSource=readFileSync(new URL('../../frontend/js/akio-state.js',import.meta.url),'utf8');
const historySource=readFileSync(new URL('../../frontend/js/akio-history.js',import.meta.url),'utf8');
const uiSource=readFileSync(new URL('../../frontend/js/akio.js',import.meta.url),'utf8');
function harness(path='/admin-dashboard') {
 const windowEvents={},roots=[];
 let document;
 class Node {
  constructor(){this.events={};this.attrs={};this.open=false;this.isConnected=true;this.value='';this.classList={toggle(){}};}
  addEventListener(name,fn,options={}){(this.events[name]||=[]).push({fn,signal:options.signal});}
  fire(name,event={}){for(const {fn,signal} of this.events[name]||[])if(!signal?.aborted)fn(event);}
  append(...nodes){(this.children||=[]).push(...nodes);}
  appendChild(node){this.append(node);}
  replaceChildren(...nodes){this.children=[...nodes];}
  setAttribute(name,value){this.attrs[name]=value;}
  focus(){document.activeElement=this;}
  showModal(){this.open=true;}
  close(){this.open=false;this.fire('close');}
  remove(){this.isConnected=false;}
 }
 document={hidden:false,body:{appendChild(root){roots.push(root);}},createElement(tag){
  if(tag!=='div')return new Node();
  const root=new Node();root.dataset={};const nodes={launcher:new Node(),dialog:new Node(),status:new Node(),detail:new Node(),close:new Node(),end:new Node(),form:new Node(),draft:new Node()};
  nodes.transcript=new Node();nodes.send=new Node();nodes.form.querySelector=()=>nodes.send;
  const additional={};
  root.nodes=nodes;root.querySelector=selector=>({'.akio-launcher':nodes.launcher,dialog:nodes.dialog,'[data-akio-status]':nodes.status,'[data-akio-detail]':nodes.detail,'[data-akio-close]':nodes.close,form:nodes.form,'#akioDraft':nodes.draft,'.akio-transcript':nodes.transcript}[selector]||(additional[selector]||=new Node()));root.querySelectorAll=()=>[nodes.close,nodes.end];return root;
 },addEventListener(){}};
 const window={ACEAuth:{request:async()=>({items:[],nextPage:null,nextAfter:null})},addEventListener:(name,fn)=>(windowEvents[name]||=[]).push(fn)};
 const ctx=vm.createContext({window,document,location:{pathname:path},AbortController,setTimeout,clearTimeout});
 vm.runInContext(stateSource+'\n'+historySource+'\n'+uiSource,ctx);
 return {window,ctx,roots,document,emit(name,detail){windowEvents[name]?.forEach(fn=>fn({detail}));}};
}
const profile={UserId:'account-one',Status:'ACTIVE',Role:'ADMIN'};
test('Akio only mounts active authenticated workspace roles and does not duplicate',()=>{
 const h=harness();assert.equal(h.window.ACEAkio.mount(null),null);assert.equal(h.roots.length,0);
 for(const role of ['ADMIN','USER','CLIENT']){const root=h.window.ACEAkio.mount({...profile,Role:role});assert.equal(h.window.ACEAkio.mount({...profile,Role:role}),root);}
 assert.equal(h.roots.length,1);assert.equal(harness('/login').window.ACEAkio.mount(profile),null);assert.equal(harness('/').window.ACEAkio.mount(profile),null);
 h.window.ACEAkio.mount({...profile,Status:'DENIED'});assert.equal(h.roots[0].isConnected,false);
});
test('open, Escape, reopen and text drafts work without submitting anything',()=>{
 const h=harness(),root=h.window.ACEAkio.mount(profile);root.nodes.launcher.fire('click');assert.equal(root.nodes.dialog.open,true);assert.equal(root.nodes.launcher.attrs['aria-expanded'],'true');
 root.nodes.draft.value='A local draft';root.nodes.dialog.fire('cancel',{preventDefault(){}});assert.equal(root.nodes.dialog.open,false);assert.equal(h.document.activeElement,root.nodes.launcher);
 h.window.ACEAkio.open();assert.equal(root.nodes.draft.value,'A local draft');let prevented=false;root.nodes.form.fire('submit',{preventDefault(){prevented=true;}});assert.equal(prevented,true);
 h.window.ACEAkio.close();assert.equal(h.window.ACEAkio.getState().state,'ended');
});
test('text chatbot has no voice preview API and clears UI on account changes',()=>{
 const h=harness(),root=h.window.ACEAkio.mount(profile);
 assert.equal(h.window.ACEAkio.previewState,undefined);
 h.emit('ace:auth-account','account-two');assert.equal(root.isConnected,false);assert.equal(h.window.ACEAkio.getState(),null);root.nodes.launcher.fire('click');assert.equal(root.nodes.dialog.open,false);
 const next=h.window.ACEAkio.mount({...profile,UserId:'account-two'});assert.notEqual(next,root);h.emit('ace:auth-account',null);assert.equal(next.isConnected,false);
});

test('markup contains an accessible text chatbot with predefined questions',()=>{
 const h=harness(),root=h.window.ACEAkio.mount(profile),tree=parseFragment(root.innerHTML);
 const all=node=>[node,...(node.childNodes||[]).flatMap(all)],nodes=all(tree),attr=(node,name)=>node.attrs?.find(a=>a.name===name)?.value;
 assert.equal(nodes.filter(node=>node.tagName==='dialog').length,1);assert.equal(nodes.filter(node=>node.tagName==='textarea').length,1);
 assert.ok(nodes.some(node=>attr(node,'role')==='log'));assert.equal(nodes.filter(node=>node.tagName==='button'&&attr(node,'disabled')!==undefined).length,3);
 assert.match(root.innerHTML,/Predefined answers/);assert.match(root.innerHTML,/Text messages are saved/);assert.doesNotMatch(root.innerHTML,/Start call|Voice assistant|Microphone|akio-orb/);
 assert.doesNotMatch(uiSource,/fetch\(|getUserMedia|MediaRecorder|SpeechRecognition|new Audio/);
});
test('state subscribers can unsubscribe and dispose without side effects',()=>{
 const h=harness(),state=h.window.ACEAkioState.create();let calls=0;const unsubscribe=state.subscribe(()=>calls++);state.open();assert.equal(calls,1);unsubscribe();state.close();assert.equal(calls,1);state.dispose();assert.equal(state.get().state,'idle');
});
test('Akio is bundled before the shared shell, with scoped CSS and verified-profile hooks',()=>{
 const build=readFileSync(new URL('../../scripts/build-frontend.js',import.meta.url),'utf8'),shell=readFileSync(new URL('../../frontend/js/script.js',import.meta.url),'utf8'),css=readFileSync(new URL('../../frontend/css/akio.css',import.meta.url),'utf8');
 assert.ok(build.includes('"frontend/js/akio-state.js": sourceByFile.get'));assert.ok(build.includes('"frontend/js/akio.js": sourceByFile.get'));
 assert.match(shell,/window\.ACEAkio\?\.mount\(AppState.currentUser\)/);assert.match(shell,/window\.ACEAkio\?\.destroy\(\)/);
 assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/max-width:640px/);assert.ok(readFileSync(new URL('../../frontend/css/app.css',import.meta.url),'utf8').includes('./akio.css'));
});

test('Akio CSS is expanded into production app styles with no unresolved import',()=>{const css=readCssSource(new URL('../../frontend/css/app.css',import.meta.url));assert.match(css,/\.akio-launcher/);assert.doesNotMatch(css,/@import ".\/akio.css"/);});

test('new replies preserve complete saved text when minimized and reduced motion skips reveal',async()=>{
 for(const reduced of [false,true]){
  const h=harness();h.ctx.crypto={randomUUID:()=> 'request-id'};h.window.matchMedia=()=>({matches:reduced});let replies=0;
  const conversation={id:'conversation',title:'Chat',archived:false};
  h.window.ACEAuth.request=async(path)=>{
   if(path.endsWith('/reply')){replies++;return {messages:[{id:'user-message',role:'user',content:'Hello',position:1,created_at:'2027-01-01T00:00:00Z'},{id:'assistant-message',role:'assistant',content:'Welcome to ACE. Your complete saved reply.',position:2,created_at:'2027-01-01T00:00:01Z'}]};}
   if(path.includes('?'))return {items:[conversation],nextPage:null};
   return {conversation,items:[],nextAfter:null};
  };
  const root=h.window.ACEAkio.mount(profile);root.nodes.launcher.fire('click');for(let i=0;i<4;i++)await setImmediate();
  root.nodes.draft.value='Hello';root.nodes.draft.fire('input');root.nodes.form.fire('submit',{preventDefault(){}});for(let i=0;i<4;i++)await setImmediate();
  assert.equal(replies,1);h.window.ACEAkio.close();
  const assistant=root.nodes.transcript.children.find(node=>node.className==='akio-message is-assistant');
  assert.equal(assistant.children[1].children[0].textContent,'Welcome to ACE. Your complete saved reply.');
  h.window.ACEAkio.open();assert.equal(replies,1);h.window.ACEAkio.destroy();
 }
});
