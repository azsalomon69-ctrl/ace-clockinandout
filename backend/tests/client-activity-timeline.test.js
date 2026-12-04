import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../../frontend/js/client-dashboard.js',import.meta.url),'utf8');
const helper=source.slice(source.indexOf('    const activityTimeline ='),source.indexOf('    function openEmployeeProfile',source.indexOf('    const activityTimeline =')));
function render(activity,zone='Asia/Manila'){const context=vm.createContext({displayTimeZone:zone,zoneLabel:()=>zone==='Asia/Jerusalem'?'Israel time':'Philippine time',Intl,Date,Number,String,escape:value=>String(value??'').replaceAll('<','&lt;').replaceAll('>','&gt;')});vm.runInContext(helper+';globalThis.render=activityTimeline;',context);return context.render(activity,'Support');}
test('client timeline shows Manila dates across midnight and exact sub-minute durations',()=>{const html=render({description:'Review',started_at:'2026-12-03T15:59:45Z',ended_at:'2026-12-03T16:00:15Z',duration_seconds:30});assert.match(html,/00:00:30/);assert.match(html,/3 Dec/);assert.match(html,/4 Dec/);assert.match(html,/11:59:45/);assert.match(html,/12:00:15/);assert.match(html,/Ended · Philippine time/);});
test('client timeline distinguishes running activities and missing evidence without inventing a time',()=>{assert.match(render({started_at:new Date().toISOString()}),/In progress/);const html=render({started_at:'invalid',ended_at:'invalid',description:'<script>'});assert.match(html,/Not recorded/);assert.doesNotMatch(html,/NaN|Invalid Date|<script>/);assert.match(html,/&lt;script&gt;/);});

test('activity display timezone changes clock labels while preserving exact duration',()=>{const activity={description:'Review',started_at:'2026-12-03T15:59:45Z',ended_at:'2026-12-03T16:00:15Z',duration_seconds:30};const html=render(activity,'Asia/Jerusalem');assert.match(html,/Israel time/);assert.match(html,/05:59:45 PM/);assert.match(html,/06:00:15 PM/);assert.match(html,/00:00:30/);});
