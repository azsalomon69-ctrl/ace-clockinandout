import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../../frontend/js/client-dashboard.js',import.meta.url),'utf8');
const age=source.slice(source.indexOf('    const freshnessLabel='),source.indexOf('    let lastRefreshed='));
const format=source.slice(source.indexOf('    const time ='),source.indexOf('    const employeeAvatar ='));
const context=vm.createContext({displayTimeZone:'Asia/Jerusalem'});vm.runInContext(age+format+';globalThis.format=time;globalThis.age=freshnessLabel;',context);
test('Israel timestamp display follows winter and summer offsets through Intl',()=>{assert.match(context.format('2026-12-04T12:00:00Z'),/02:00 PM/);assert.match(context.format('2026-07-04T12:00:00Z'),/03:00 PM/);});
test('freshness labels age independently of attendance reloads',()=>{assert.match(context.age(0),/just now/);assert.match(context.age(120000),/2 min ago/);assert.match(context.age(3660000),/1h 1m ago/);assert.match(context.age(-1000),/just now/);});

test('client display distinguishes midnight and noon with AM and PM',()=>{assert.match(context.format('2026-12-03T22:00:00Z'),/12:00 AM/);assert.match(context.format('2026-12-04T10:00:00Z'),/12:00 PM/);});
