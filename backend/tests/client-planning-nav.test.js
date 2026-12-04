import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../../frontend/js/script.js',import.meta.url),'utf8');
const helper=source.slice(source.indexOf('// Remember presentation only.'));
test('confirmed planning navigation stays visible across page mounts and still follows fresh revocation',()=>{const values=new Map(),group={hidden:true},AppState={currentUser:{Role:'CLIENT',UserId:'first'}},window={};vm.runInNewContext(helper,{AppState,window,sessionStorage:{getItem:key=>values.get(key),setItem:(key,value)=>values.set(key,value)},document:{querySelectorAll:selector=>selector.startsWith('.app-sidebar')?[{closest:()=>group}]:[]}});window.ACERestoreClientShellAccess();assert.equal(group.hidden,true);window.ACEUpdateClientShellAccess([{access_level:'VIEW_PLAN'}]);assert.equal(group.hidden,false);window.ACERestoreClientShellAccess();assert.equal(group.hidden,false);AppState.currentUser.UserId='second';window.ACERestoreClientShellAccess();assert.equal(group.hidden,true);AppState.currentUser.UserId='first';window.ACERestoreClientShellAccess();assert.equal(group.hidden,false);window.ACEUpdateClientShellAccess([{access_level:'VIEW'}]);assert.equal(group.hidden,true);window.ACERestoreClientShellAccess();assert.equal(group.hidden,true);});
