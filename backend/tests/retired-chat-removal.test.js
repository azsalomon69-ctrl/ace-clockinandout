import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import vm from 'node:vm';
const frontend=new URL('../../frontend/',import.meta.url);
function files(directory){return readdirSync(directory,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?files(new URL(entry.name+'/',directory)):[new URL(entry.name,directory)]);}
test('frontend contains no retired chat UI, launcher, animation or submission integration',()=>{
 for(const file of files(frontend).filter(file=>/\.(js|html|css)$/.test(file.pathname))){
  const source=readFileSync(file,'utf8');assert.doesNotMatch(source,/help-bot|workspaceHelpPanel|mountWorkspaceHelp|createWorkspaceHelpConversation|ace-help-rick|assets\/audio\/rick|ASK RICK/,file.pathname);
  assert.doesNotMatch(source,/request\('\/v1\/help-requests',\{method:'POST'/,file.pathname);
 }
 assert.ok(!files(new URL('assets/',frontend)).some(file=>/ace-help-rick|\/audio\/rick\//.test(file.pathname)));
});
test('shared workspace search suggestions remain functional without the chat catalog',()=>{
 const source=readFileSync(new URL('js/script.js',frontend),'utf8'),start=source.indexOf('function findSearchSuggestions('),end=source.indexOf('function applySuppliedIcons(',start);
 const context=vm.createContext({});vm.runInContext(source.slice(start,end),context);
 assert.equal(context.findSearchSuggestions('departmnt',[{label:'Departments',keywords:'team departments'}])[0].label,'Departments');
 assert.match(source,/function initializeAppShell/);assert.match(source,/function initializeNavigation/);
});
