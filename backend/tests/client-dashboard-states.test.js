import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {setImmediate} from 'node:timers/promises';
const zoneSource=readFileSync(new URL('../../frontend/js/time-zones.js',import.meta.url),'utf8');
const source=readFileSync(new URL('../../frontend/js/client-dashboard.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../../frontend/client-dashboard.html',import.meta.url),'utf8');
const settle=async()=>{for(let n=0;n<8;n++)await setImmediate();};
function harness({projects=[],data={items:[],total:0,employees:0,active:0,worked_seconds:0},directory={items:[],total:0,page:1,pageSize:25},failure,wait,preferences,legacyTheme,systemDark=false}={}){
 const elements=new Map([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],{hidden:false,disabled:false,value:'',textContent:'',innerHTML:'',handlers:{},style:{},offsetHeight:300,getBoundingClientRect(){return {left:20,bottom:100};},querySelectorAll(){return [];},setAttribute(){},replaceChildren(){this.innerHTML='';},close(){this.open=false;},showModal(){this.open=true;},hidePopover(){this.open=false;},showPopover(){this.open=true;},matches(){return false;},closest(){return this.label??={hidden:false};},focus(){this.focused=true;},classList:{toggle(){}},addEventListener(type,fn){this.handlers[type]=fn;},click(){return this.handlers.click?.();}}]));
 elements.get('clientWorkspace').hidden=true;
 const quick=[['clientOnShiftMetric','ON_SHIFT'],['clientExpectedMetric','NOT_ARRIVED'],['clientLateMetric','LATE'],['clientNoShowMetric','NO_SHOW'],['clientFinishedMetric','FINISHED_TODAY']].map(([id,key])=>{const e=elements.get(id);e.dataset={attendanceQuick:key};return e;});
 const calls=[],requests=[],timers=new Map(),windowEvents={};let timerId=0;const state={projects,data,directory,failure};const storage=new Map();if(preferences)storage.set('ace_appearance_preferences',JSON.stringify(preferences));if(legacyTheme)storage.set('ace_client_appearance',legacyTheme);const root={dataset:{}};
 const context=vm.createContext({innerWidth:1200,innerHeight:900,URLSearchParams,URL,setTimeout(fn){const id=++timerId;timers.set(id,fn);return id;},clearTimeout(id){timers.delete(id);},document:{createElement:()=>({}),addEventListener(){},documentElement:root,hidden:false,getElementById:id=>elements.get(id),querySelectorAll:selector=>selector==='[data-attendance-quick]'?quick:[]},window:{matchMedia:()=>({matches:systemDark,addEventListener(){}}),ACEAuth:{request:async(url,options)=>{calls.push(url);requests.push({url,body:options?.body?JSON.parse(options.body):null});if(url==='/v1/me')return {profile:{role:'CLIENT',status:'ACTIVE',full_name:'Example Client',email:'client@example.test'}};if(wait)await wait;if(state.failure)throw state.failure;return url==='/v1/client/projects'?state.projects:url==='/v1/client/employees/search'?state.directory:state.data;}},setInterval(){},addEventListener(name,fn){windowEvents[name]=fn;},location:{replace(){}}},localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)},sessionStorage:{}});
 vm.runInContext(readFileSync(new URL('../../frontend/js/client-report-status.js',import.meta.url),'utf8'),context);context.window.ACEClientReportStatus=context.ACEClientReportStatus;
 vm.runInContext(zoneSource,context);context.window.ACETimeZones=context.ACETimeZones;
 vm.runInContext(readFileSync(new URL('../../frontend/js/client-employee-picker.js',import.meta.url),'utf8'),context);
 vm.runInContext(source,context);return {elements,calls,requests,state,storage,root,windowEvents,auth:context.window.ACEAuth,async tick(){const callbacks=[...timers.values()];timers.clear();for(const fn of callbacks)await fn();await settle();}};
}

test('changing calendar zone refreshes authorized results and labels with the selected IANA zone',async()=>{
 const h=harness({projects:[{id:'p',name:'Support'}]});await settle();
 h.elements.get('clientPeriod').value='today';h.elements.get('clientDisplayTimeZone').value='America/Chicago';
 h.elements.get('clientDisplayTimeZone').handlers.change();await settle();
 const request=h.requests.filter(r=>r.url==='/v1/client/attendance/search').at(-1);
 assert.equal(request.body.timeZone,'America/Chicago');assert.equal(request.body.from,request.body.to);
 assert.match(h.elements.get('clientDateScope').textContent,/America\/Chicago/);
 assert.match(h.elements.get('clientDateScope').textContent,/Today/);
});
test('History multi-picker keeps selections visible and sends the combined selection only after Apply',async()=>{
 const a='00000000-0000-4000-8000-000000000701',b='00000000-0000-4000-8000-000000000702';
 const h=harness({projects:[{id:'p'}],directory:{items:[{user_id:a,employee_name:'Alice'},{user_id:b,employee_name:'Bob'}],total:2}});await settle();h.elements.get('clientHistory').click();await settle();
 const picker=h.elements.get('clientEmployeesPicker');picker.open=true;picker.handlers.toggle();await settle();
 const before=h.requests.filter(r=>r.url.includes('/attendance/search')).length;
 for(const value of [a,b])h.elements.get('clientEmployeeChoices').handlers.change({target:{type:'checkbox',checked:true,value}});
 assert.equal(h.elements.get('clientEmployeesLabel').textContent,'2 employees selected');assert.match(h.elements.get('clientEmployeeSelection').textContent,/Alice/);assert.match(h.elements.get('clientEmployeeSelection').textContent,/Bob/);
 assert.equal(h.requests.filter(r=>r.url.includes('/attendance/search')).length,before);
 h.elements.get('clientFilters').handlers.submit({preventDefault(){}});await settle();assert.deepEqual(h.requests.filter(r=>r.url.includes('/attendance/search')).at(-1).body.employeeIds,[a,b]);
 h.elements.get('clientEmployeePanel').handlers.keydown({key:'Escape',preventDefault(){},stopPropagation(){}});assert.equal(picker.open,false);assert.equal(h.elements.get('clientEmployeesLabel').focused,true);
 h.elements.get('clientEmployeesAll').click();assert.equal(h.elements.get('clientEmployeesLabel').textContent,'All employees');
});
test('duplicate exports are blocked and a recoverable failure keeps the displayed records',async()=>{
 const row={id:'entry',user_id:'employee',employee_name:'Alice',project_name:'Support',clock_in_at:'2027-01-01T00:00:00Z',clock_out_at:'2027-01-01T01:00:00Z',worked_seconds:3600,activities:[]};
 const h=harness({projects:[{id:'p'}],data:{items:[row],total:1,employees:1,active:0,worked_seconds:3600}});await settle();
 let reject,calls=0;h.auth.authorizedFetch=()=>{calls++;return new Promise((resolve,no)=>reject=no);};
 const before=h.elements.get('clientRows').innerHTML;h.elements.get('clientCsv').click();h.elements.get('clientExcel').click();assert.equal(calls,1);
 reject(Error('Network unavailable'));await settle();assert.equal(h.elements.get('clientRows').innerHTML,before);assert.match(h.elements.get('clientMessage').textContent,/Could not export/);assert.equal(h.elements.get('clientCsv').disabled,false);
});
test('no assigned projects shows a real empty state and never requests attendance',async()=>{
 const h=harness();await settle();assert.equal(h.elements.get('clientStateTitle').textContent,'No employees to display');assert.equal(h.elements.get('clientStateHelp').hidden,false);assert.equal(h.elements.get('clientWorkspace').hidden,true);assert.equal(h.elements.get('clientStateAction').hidden,false);assert.ok(!h.calls.includes('/v1/client/attendance/search'));assert.equal(h.elements.get('clientCsv').disabled,true);
});
test('no active shifts and empty history have separate messages and useful actions',async()=>{
 const h=harness({projects:[{id:'a',name:'Project A',is_active:true}]});await settle();assert.equal(h.elements.get('clientEmptyTitle').textContent,'No shifts to display');assert.equal(h.elements.get('clientEmptyAction').textContent,'View history');assert.equal(h.elements.get('clientTableScroll').hidden,true);assert.equal(h.elements.get('clientCsv').disabled,true);
 h.elements.get('clientEmptyAction').click();await settle();assert.equal(h.elements.get('clientEmptyTitle').textContent,'No time entries');assert.equal(h.elements.get('clientEmptyAction').textContent,'Reset filters');
});
test('failed requests show retry state and retry can recover without a reload',async()=>{
 const h=harness({failure:new Error('network')});await settle();assert.equal(h.elements.get('clientStateTitle').textContent,'Attendance unavailable');assert.equal(h.elements.get('clientWorkspace').hidden,true);h.state.failure=null;h.elements.get('clientStateAction').click();await settle();assert.equal(h.elements.get('clientStateTitle').textContent,'No employees to display');
});
test('revoking access clears prior records and disables exports',async()=>{
 const h=harness({projects:[{id:'a',name:'Project A',is_active:true}],data:{items:[{id:'entry',employee_name:'Employee',project_name:'Project A',clock_in_at:'2026-11-27T00:00Z',clock_out_at:null,worked_seconds:60,activities:[]}],total:1,employees:1,active:1,worked_seconds:60}});await settle();assert.ok(h.elements.get('clientRows').innerHTML.includes('Employee'));assert.equal(h.elements.get('clientCsv').disabled,false);h.state.projects=[];h.elements.get('clientRefresh').click();await settle();assert.equal(h.elements.get('clientRows').innerHTML,'');assert.equal(h.elements.get('clientCsv').disabled,true);assert.equal(h.elements.get('clientWorkspace').hidden,true);
});
test('loading does not show false zero statistics or enable exports',async()=>{
 let release;const wait=new Promise(r=>release=r);const h=harness({wait});await settle();assert.equal(h.elements.get('clientState').hidden,true);assert.equal(h.elements.get('clientWorkspace').hidden,false);assert.equal(h.elements.get('clientWorkspace').inert,true);assert.ok(h.elements.get('clientRows').innerHTML.includes('client-skeleton-table-row'));assert.equal(h.elements.get('clientEmployees').textContent,'—');assert.equal(h.elements.get('clientCsv').disabled,true);release();await settle();
});

test('account details and access help work without requiring employee access',async()=>{
 const h=harness();await settle();assert.equal(h.elements.get('clientProfileName').textContent,'Example Client');assert.equal(h.elements.get('clientProfileEmail').textContent,'client@example.test');assert.equal(h.elements.get('clientAvatar').textContent,'EC');
 h.elements.get('clientAccountDetails').click();assert.equal(h.elements.get('clientAccountDialog').open,true);h.elements.get('clientCloseAccount').click();assert.equal(h.elements.get('clientAccountDialog').open,false);assert.equal(h.elements.get('clientAccountButton').focused,true);
 h.elements.get('clientAccountHelp').click();assert.equal(h.elements.get('clientHelpDialog').open,true);
});
test('appearance selection applies locally without changing permissions or requesting extra data',async()=>{
 const h=harness();await settle();const before=h.calls.length;h.elements.get('clientAppearance').value='dark';h.elements.get('clientAppearance').handlers.change();assert.equal(h.calls.length,before);assert.equal(h.elements.get('clientWorkspace').hidden,true);
});

test('client uses the app appearance preference and updates it without losing other settings',async()=>{
 const h=harness({preferences:{theme:'dark',fontSize:'large',compact:true},legacyTheme:'light'});await settle();assert.equal(h.root.dataset.theme,'dark');assert.equal(h.elements.get('clientAppearance').value,'dark');h.elements.get('clientAppearance').value='light';h.elements.get('clientAppearance').handlers.change();assert.deepEqual(JSON.parse(h.storage.get('ace_appearance_preferences')),{theme:'light',fontSize:'large',compact:true});assert.equal(h.root.dataset.theme,'light');
});
test('client resolves system mode through the app data-theme attribute and migrates old preferences',async()=>{
 const system=harness({preferences:{theme:'system'},systemDark:true});await settle();assert.equal(system.root.dataset.themePreference,'system');assert.equal(system.root.dataset.theme,'dark');
 const legacy=harness({legacyTheme:'dark'});await settle();assert.equal(legacy.root.dataset.theme,'dark');assert.equal(JSON.parse(legacy.storage.get('ace_appearance_preferences')).theme,'dark');assert.equal(legacy.storage.has('ace_client_appearance'),false);
});

test('date shortcuts use Philippine calendar dates and allow custom dates',async()=>{
 const h=harness();await settle();const period=h.elements.get('clientPeriod'),from=h.elements.get('clientFrom'),to=h.elements.get('clientTo');
 const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
 period.value='today';period.handlers.change();assert.equal(from.value,today);assert.equal(to.value,today);
 period.value='last-month';period.handlers.change();assert.equal(from.value.slice(8),'01');assert.ok(to.value<today);assert.ok(from.value<=to.value);
 from.handlers.change();assert.equal(period.value,'custom');
});
test('employee totals render server aggregates rather than summing the current page',async()=>{
 const h=harness({projects:[{id:'p',name:'Support',is_active:true}],data:{items:[{user_id:'u',employee_name:'Alex Reyes',project_names:['Support','Operations'],shifts:50,active:1,worked_seconds:180000}],total:1,shifts:50,employees:1,active:1,worked_seconds:180000,employee_options:[{id:'u',name:'Alex Reyes'}]}});await settle();
 h.elements.get('clientHistory').click();await settle();h.elements.get('clientView').value='employees';h.elements.get('clientView').handlers.change();await settle();
 assert.equal(h.elements.get('clientShifts').textContent,50);assert.ok(h.elements.get('clientRows').innerHTML.includes('50h 0m'));assert.ok(h.elements.get('clientTableHead').innerHTML.includes('Shifts'));
});

test('background access checks leave unchanged attendance untouched',async()=>{
 const h=harness({projects:[{id:'p',access_level:'VIEW'}]});await settle();const attendance=h.calls.filter(u=>u.includes('/attendance/search')).length;await h.tick();assert.equal(h.calls.filter(u=>u.includes('/attendance/search')).length,attendance);assert.equal(h.elements.get('clientWorkspace').hidden,false);assert.ok(!html.includes('Updates every 60 seconds'));
});
test('revocation clears loaded data and dialogs without fetching more attendance',async()=>{
 const h=harness({projects:[{id:'p',access_level:'VIEW_PLAN'}]});await settle();h.elements.get('clientRows').innerHTML='Private data';h.elements.get('clientEmployeeDialog').open=true;h.state.projects=[];const count=h.calls.length;await h.tick();assert.equal(h.elements.get('clientRows').innerHTML,'');assert.equal(h.elements.get('clientEmployeeDialog').open,false);assert.equal(h.elements.get('clientWorkspace').hidden,true);assert.equal(h.elements.get('clientPdf').disabled,true);assert.equal(h.elements.get('clientPlanShifts').hidden,true);assert(!h.calls.slice(count).some(u=>u.includes('/attendance/search')));
});
test('partial revocation clears the mixed results and preserves remaining project choices',async()=>{
 const h=harness({projects:[{id:'p',access_level:'VIEW_PLAN'},{id:'q',access_level:'VIEW'}]});await settle();h.state.projects=[{id:'q',access_level:'VIEW'}];await h.tick();assert.equal(h.elements.get('clientWorkspace').hidden,true);assert.match(h.elements.get('clientStateDescription').textContent,/access changed/);assert.match(h.elements.get('clientProjectChoices').innerHTML,/value="q"/);assert(!h.elements.get('clientProjectChoices').innerHTML.includes('value="p"'));
});

test('planning link appears only for View & plan and disappears after downgrade',async()=>{
 const h=harness({projects:[{id:'a',name:'Support',access_level:'VIEW_PLAN'}]});await settle();assert.equal(h.elements.get('clientPlanShifts').hidden,false);
 h.state.projects=[{id:'a',name:'Support',access_level:'VIEW'}];h.elements.get('clientRefresh').click();await settle();assert.equal(h.elements.get('clientPlanShifts').hidden,true);
});

test('live planning totals and missing clock-ins are rendered without false active rows',async()=>{const h=harness({projects:[{id:'p',name:'Support'}],data:{items:[{id:'planned',user_id:'u',employee_name:'Alex',project_name:'Support',clock_in_at:null,clock_out_at:null,planned_start_at:'2026-11-27T00:00Z',planned_end_at:'2026-11-27T08:00Z',attendance_status:'NO_SHOW',worked_seconds:0,activities:[]}],total:1,employees:4,active:2,not_arrived:3,late:1,finished_today:5,worked_seconds:3600}});await settle();assert.equal(h.elements.get('clientEmployees').textContent,2);assert.equal(h.elements.get('clientShifts').textContent,3);assert.equal(h.elements.get('clientWorked').textContent,1);assert.equal(h.elements.get('clientActive').textContent,5);assert.ok(h.elements.get('clientRows').innerHTML.includes('No-show'));assert.ok(!h.elements.get('clientRows').innerHTML.includes('In progress'));assert.ok(h.elements.get('clientRows').innerHTML.includes('data-label="Planned"'));});

test('today tab and account access labels distinguish attendance visibility from planning rights',async()=>{
 const h=harness({projects:[{id:'a',name:'Support',access_level:'VIEW_PLAN'},{id:'b',name:'Sales',access_level:'VIEW'}]});await settle();
 assert.equal(h.elements.get('clientAccessBadge').textContent,'View & plan');assert.equal(h.elements.get('clientProfileRole').textContent,'Client');
 assert.match(h.elements.get('clientProfileAccess').textContent,/View attendance in 2 projects\. Plan shifts in 1 project/);
 assert.match(h.elements.get('clientHelpPermissions').textContent,/only in projects marked View & plan/);
 h.elements.get('clientHistory').click();await settle();h.elements.get('clientNow').click();await settle();assert.equal(h.elements.get('clientPageTitle').textContent,'Today’s attendance');assert.equal(h.elements.get('clientTableTitle').textContent,'Shift list');
 h.state.projects=[{id:'b',name:'Sales',access_level:'VIEW'}];await h.tick();assert.equal(h.elements.get('clientAccessBadge').textContent,'View only');assert.equal(h.elements.get('clientPlanShifts').hidden,true);
 assert.match(h.elements.get('clientHelpPermissions').textContent,/cannot plan shifts/);
 h.state.projects=[];await h.tick();assert.equal(h.elements.get('clientAccessBadge').textContent,'No project access');
});

test('attendance counts filter the server result, preserve summary counts, toggle and clear',async()=>{
 const h=harness({projects:[{id:'p'}],data:{items:[],total:0,active:3,attendance_counts:{ON_SHIFT:3,NOT_ARRIVED:1,LATE:2,NO_SHOW:4,FINISHED_TODAY:5}}});await settle();
 h.elements.get('clientLateMetric').click();await settle();assert.equal(h.requests.filter(r=>r.url.includes('/attendance/search')).at(-1).body.attendanceStatus,'LATE');assert.equal(h.elements.get('clientNoShows').textContent,4);assert.equal(h.elements.get('clientEmployees').textContent,3);assert.equal(h.elements.get('clientQuickFilterLabel').textContent,'Showing: Late');
 h.elements.get('clientLateMetric').click();await settle();assert.equal(h.elements.get('clientAttendanceStatus').value,'');
 h.elements.get('clientNoShowMetric').click();await settle();assert.equal(h.elements.get('clientAttendanceStatus').value,'NO_SHOW');h.elements.get('clientClearQuickFilter').click();await settle();assert.equal(h.elements.get('clientAttendanceStatus').value,'');
 h.elements.get('clientHistory').click();await settle();assert.equal(h.elements.get('clientNoShowMetric').hidden,true);assert.equal(h.elements.get('clientOnShiftMetric').disabled,true);
});

test('Employees view lists assigned people without attendance and opens a named empty profile',async()=>{
 const h=harness({projects:[{id:'p',name:'Support'}],directory:{items:[{user_id:'u',employee_name:'Alice No Attendance',project_names:['Support']}],total:1}});await settle();const before=h.calls.filter(u=>u.includes('/attendance/search')).length;h.elements.get('clientDirectoryTab').click();await settle();
 assert.equal(h.elements.get('clientDirectoryPanel').hidden,false);assert.equal(h.elements.get('clientResults').hidden,true);assert.match(h.elements.get('clientDirectoryRows').innerHTML,/Alice No Attendance/);assert.equal(h.calls.filter(u=>u.includes('/attendance/search')).length,before);
 h.elements.get('clientDirectoryRows').handlers.click({target:{closest:()=>({dataset:{directoryEmployee:'u'}})}});await settle();assert.equal(h.elements.get('clientEmployeeTitle').textContent,'Alice No Attendance');assert.equal(h.elements.get('clientEmployeeContent').hidden,false);assert.match(h.elements.get('clientEmployeeStatus').textContent,/No attendance/);assert.equal(h.elements.get('clientEmployeePdf').disabled,true);
 h.elements.get('clientDirectorySearch').value='Alice';h.elements.get('clientDirectorySearchForm').handlers.submit({preventDefault(){}});await settle();assert.equal(h.requests.filter(r=>r.url.includes('/employees/search')).at(-1).body.search,'Alice');
 h.state.projects=[];await h.tick();assert.equal(h.elements.get('clientDirectoryRows').innerHTML,'');assert.equal(h.elements.get('clientEmployeeDialog').open,false);
});

test('unapplied sorting is explicit, pagination waits, and Apply commits the selected sort',async()=>{const h=harness({projects:[{id:'p'}],data:{items:[],total:100,employees:4,active:0,worked_seconds:0}});await settle();h.elements.get('clientSort').value='worked_desc';h.elements.get('clientFilters').handlers.change();assert.equal(h.elements.get('clientFilterNotice').hidden,false);assert.equal(h.elements.get('clientApplyFilters').textContent,'Apply changes');assert.equal(h.elements.get('clientNext').disabled,true);h.elements.get('clientFilters').handlers.submit({preventDefault(){}});await settle();assert.equal(h.requests.filter(r=>r.url==='/v1/client/attendance/search').at(-1).body.sort,'worked_desc');assert.equal(h.elements.get('clientFilterNotice').hidden,true);});

test('History date fields remain visible for presets as well as custom ranges',async()=>{const h=harness({projects:[{id:'p'}]});await settle();h.elements.get('clientHistory').click();await settle();assert.equal(h.elements.get('clientFrom').closest('label').hidden,false);assert.equal(h.elements.get('clientTo').closest('label').hidden,false);h.elements.get('clientPeriod').value='month';h.elements.get('clientPeriod').handlers.change();assert.equal(h.elements.get('clientFrom').closest('label').hidden,false);h.elements.get('clientNow').click();await settle();assert.equal(h.elements.get('clientFrom').closest('label').hidden,true);});
