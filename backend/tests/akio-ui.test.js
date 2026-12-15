import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { parseFragment } from 'parse5';
import {readCssSource} from '../../scripts/css-source.mjs';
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
  root.nodes=nodes;root.querySelector=selector=>({'.akio-launcher':nodes.launcher,dialog:nodes.dialog,'[data-akio-status]':nodes.status,'[data-akio-detail]':nodes.detail,'[data-akio-close]':nodes.close,form:nodes.form,'#akioDraft':nodes.draft,'.akio-transcript':nodes.transcript}[selector]||(selector.startsWith('#')?(additional[selector]||=new Node()):null));root.querySelectorAll=()=>[nodes.close,nodes.end];return root;
 },addEventListener(){}};
 const window={ACEAuth:{request:async()=>({items:[],nextPage:null,nextAfter:null})},addEventListener:(name,fn)=>(windowEvents[name]||=[]).push(fn)};
 const ctx=vm.createContext({window,document,location:{pathname:path},AbortController});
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
test('state previews are explicit and account changes destroy UI and old listeners',()=>{
 const h=harness(),root=h.window.ACEAkio.mount(profile);
 for(const state of h.window.ACEAkioState.states){h.window.ACEAkio.previewState(state);assert.equal(root.dataset.state,state);assert.match(root.nodes.status.textContent,/Visual preview/);assert.match(root.nodes.detail.textContent,/No connection, microphone or audio/);}
 assert.throws(()=>h.window.ACEAkio.previewState('unknown'));
 h.emit('ace:auth-account','account-two');assert.equal(root.isConnected,false);assert.equal(h.window.ACEAkio.getState(),null);root.nodes.launcher.fire('click');assert.equal(root.nodes.dialog.open,false);
 const next=h.window.ACEAkio.mount({...profile,UserId:'account-two'});assert.notEqual(next,root);h.emit('ace:auth-account',null);assert.equal(next.isConnected,false);
});
test('markup contains accessible dialog, disabled voice controls and honest empty transcript',()=>{
 const h=harness(),root=h.window.ACEAkio.mount(profile),tree=parseFragment(root.innerHTML);
 const all=node=>[node,...(node.childNodes||[]).flatMap(all)],nodes=all(tree),attr=(node,name)=>node.attrs?.find(a=>a.name===name)?.value;
 assert.equal(nodes.filter(node=>node.tagName==='dialog').length,1);assert.equal(nodes.filter(node=>node.tagName==='textarea').length,1);
 assert.ok(nodes.some(node=>attr(node,'role')==='log'));assert.equal(nodes.filter(node=>node.tagName==='button'&&attr(node,'disabled')!==undefined).length,5);
 assert.match(root.innerHTML,/microphone is off/);assert.match(root.innerHTML,/Messages are saved/);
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
