import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {parseFragment} from 'parse5';
const source=name=>readFileSync(new URL('../../frontend/js/'+name,import.meta.url),'utf8');
const nodes=root=>[root,...(root.childNodes||[]).flatMap(nodes)];
const attr=(node,name)=>node.attrs?.find(a=>a.name===name)?.value;
function markup(name,marker){const line=source(name).split('\n').find(line=>line.includes('modal.innerHTML =')&&line.includes(marker));assert.ok(line);return vm.runInNewContext(line.slice(line.indexOf('=')+1).trim().replace(/;$/,''),{from:'2026-12-01',to:'2026-12-16',users:[],projects:[],icon:()=>'',suppliedIconMarkup:()=>'',esc:value=>value});}
test('export buttons form labeled groups without losing IDs or format actions',()=>{
 for(const [name,marker,expected] of [['admin-sections.js','timeEntryExportForm',['CSV','XLSX','PDF']],['script.js','generatedReportModalTitle',['exportGeneratedReportExcelBtn','printGeneratedReportBtn']]]){
  const tree=parseFragment(markup(name,marker)),all=nodes(tree),group=all.find(node=>attr(node,'data-slot')==='button-group');
  assert.equal(attr(group,'role'),'group');assert.ok(attr(group,'aria-label'));
  const actions=group.childNodes.filter(node=>node.tagName==='button');assert.deepEqual(actions.map(node=>attr(node,'data-export-format')||attr(node,'id')),expected);
  assert.ok(actions.every(node=>attr(node,'type')==='button'));assert.equal(all.filter(node=>attr(node,'data-slot')==='button-group').length,1);
 }
});

test('group corners ignore inserted export popovers and Time entries header avoids dark card styling',()=>{
 const css=readFileSync(new URL('../../frontend/css/components.css',import.meta.url),'utf8');
 assert.match(css,/\.ace-button-group>\.btn:not\(:last-of-type\)/);assert.doesNotMatch(css,/:where\(\[data-slot="button-group"\].*:not\(:last-child\)/);
 const theme=readFileSync(new URL('../../frontend/css/app-04-reports-accessibility-and-themes.css',import.meta.url),'utf8');assert.ok(theme.includes('.admin-section-header:not(.attendance-page-heading)'));
});

test('all remaining dark header card selectors exclude the plain attendance heading',()=>{
 for(const file of ['app-04-reports-accessibility-and-themes.css','app-07-navigation-and-component-refinements.css']){
  const css=readFileSync(new URL('../../frontend/css/'+file,import.meta.url),'utf8');
  assert.doesNotMatch(css,/html\[data-theme="dark"\]\s+(?:\.admin-section-page\s+)?\.admin-section-header\s*[,\{]/,file);
 }
});
