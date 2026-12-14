import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../../frontend/js/'+name,import.meta.url),'utf8');
test('planner loading uses the same table header, current-day marker and hint as loaded rows',()=>{
 const source=read('shift-planning.js');
 const functions=source.split('\n').filter(line=>/^ function (boardMarkup|loadingMarkup)\(/.test(line)).join('\n');
 const day='2026-12-14';
 const context=vm.createContext({mine:false,dayView:false,range:()=>({from:day}),today:()=>day,label:d=>d,plus:(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10)});
 vm.runInContext(functions,context);
 const days=Array.from({length:7},(_,i)=>context.plus(day,i));
 const loading=context.loadingMarkup(),loaded=context.boardMarkup(days,'<tr><td>Loaded data</td></tr>');
 const head=html=>html.match(/<thead>[\s\S]*?<\/thead>/)[0];
 assert.equal(head(loading),head(loaded));assert.match(loading,/class="is-today"/);
 assert.equal(loading.slice(loading.indexOf('<p class="planning-board-hint"')),loaded.slice(loaded.indexOf('<p class="planning-board-hint"')));
 context.mine=true;const employee=context.loadingMarkup();assert.match(employee,/planning-my-shifts/);assert.match(employee,/planning-my-shift/);assert.doesNotMatch(employee,/planning-loading-mine/);
});
test('project preparation and mounted page share one shell builder',()=>{
 const source=read('admin-sections.js');
 assert.match(source,/key==='projects' && window.ACEPrepareProjectManagementShell/);
 assert.equal((source.match(/filters.className='project-list-filters'/g)||[]).length,1);
 assert.equal((source.match(/footer.className='table-pagination project-list-pagination'/g)||[]).length,1);
 assert.doesNotMatch(source,/colspan="6"><span class="project-list-loading">/);
});
