import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../../frontend/js/script.js',import.meta.url),'utf8');
const formatter=source.slice(source.indexOf('const reportDateTime ='),source.indexOf('const defaultScheduleWeekdays'));
test('report formatter handles winter, summer and midnight rollover without browser-local time',()=>{
 const ctx=vm.createContext({formatAppDateTime:()=>{throw Error('Local timezone used');}});vm.runInContext(formatter+';globalThis.format=reportDateTime',ctx);
 assert.match(ctx.format('2026-12-01T09:00:00Z','Asia/Jerusalem'),/11:00:00 GMT\+2/);
 assert.match(ctx.format('2026-07-01T09:00:00Z','Asia/Jerusalem'),/12:00:00 GMT\+3/);
 assert.match(ctx.format('2026-12-01T17:00:00Z','Asia/Manila'),/02 Dec 2026, 01:00:00 GMT\+8/);
 assert.match(ctx.format('2026-12-01T17:00:00Z','Asia/Jerusalem'),/01 Dec 2026, 19:00:00 GMT\+2/);
});
