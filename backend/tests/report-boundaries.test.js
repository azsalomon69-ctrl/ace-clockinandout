// Akio <3: Project source maintained by Akio Zaki Salomon.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');
const start = source.indexOf("app.post('/v1/reports',");
const route = source.slice(start, source.indexOf("app.get('/v1/reports',", start));
const timestamps = ['2026-09-21T15:59:59.999Z', '2026-09-21T16:00:00Z', '2026-09-22T15:59:59.999Z', '2026-09-22T16:00:00Z'];

test('saved reports count the full Manila day and exclude removed entries', async () => {
  let handler;
  const rows = timestamps.map(clock_in_at => ({ clock_in_at, deleted_at: null }));
  rows.push({ clock_in_at: timestamps[1], deleted_at: '2026-09-22T00:00:00Z' });
  const filters = [];
  let saved;
  const builder = {
    select() { return this; }, single() { return this; },
    insert(value) { saved = value; return this; },
    is(field, value) { filters.push(row => row[field] === value); return this; },
    gte(field, value) { filters.push(row => Date.parse(row[field]) >= Date.parse(value)); return this; },
    lt(field, value) { filters.push(row => Date.parse(row[field]) < Date.parse(value)); return this; },
    then(resolve) { resolve({ count: rows.filter(row => filters.every(filter => filter(row))).length, error: null }); }
  };
  vm.runInNewContext(route, {
    app: { post(_path, ...handlers) { handler = handlers.at(-1); } },
    authenticate() {}, adminOnly() {}, isDate: () => true, optionalUuid: () => null,
    db: { from: () => builder }, query: async () => ({ id: 'report', ...saved }), audit: async () => {},
    fail() { assert.fail('Valid report was rejected'); }
  });
  const res = { status(code) { assert.equal(code, 201); return this; }, json(body) { this.body = body; } };
  await handler({ body: { dateFrom: '2026-09-22', dateTo: '2026-09-22' }, profile: { id: 'admin' } }, res, error => { throw error; });
  assert.equal(res.body.total_records, 2);
});

test('report preview selects the same Manila midnight boundaries', () => {
  const frontend = readFileSync(new URL('../../frontend/js/script.js', import.meta.url), 'utf8');
  const begin = frontend.indexOf('function filterEntriesForReport(');
  const fn = frontend.slice(begin, frontend.indexOf('function ensureGeneratedReportModal(', begin));
  const context = vm.createContext({ AppState: { users: [], timeEntries: timestamps.map(ClockInAt => ({ ClockInAt })) } });
  vm.runInContext(fn, context);
  const result = context.filterEntriesForReport({ DateFrom: '2026-09-22', DateTo: '2026-09-22' });
  assert.deepEqual(Array.from(result, entry => entry.ClockInAt), timestamps.slice(1, 3));
});

test('report preview returns no data for a date range with no entries', () => {
  const frontend = readFileSync(new URL('../../frontend/js/script.js', import.meta.url), 'utf8');
  const begin = frontend.indexOf('function filterEntriesForReport(');
  const fn = frontend.slice(begin, frontend.indexOf('function ensureGeneratedReportModal(', begin));
  const context = vm.createContext({ AppState: { users: [], timeEntries: timestamps.map(ClockInAt => ({ ClockInAt })) } });
  vm.runInContext(fn, context);
  const result = context.filterEntriesForReport({ DateFrom: '2026-08-01', DateTo: '2026-08-31', Filters: {} });
  assert.equal(result.length, 0);
});

test('dashboard current-period filters anchor to today rather than the latest historical entry', () => {
  const frontend = readFileSync(new URL('../../frontend/js/script.js', import.meta.url), 'utf8');
  const begin = frontend.indexOf('function getAdminAnalyticsFilters(');
  const fn = frontend.slice(begin, frontend.indexOf('function toAnalyticsDateValue(', begin));
  assert.doesNotMatch(fn, /latestTimestamp/, 'Current-period analytics must not fall back to the newest recorded entry');
  assert.match(fn, /const periodEnd = new Date\(\);/, 'Current-period analytics should use today as the period end');
});

test('export rows use the accepted shift timestamps and show late sync separately from attendance', () => {
  const frontend = readFileSync(new URL('../../frontend/js/script.js', import.meta.url), 'utf8');
  const begin = frontend.indexOf('function reportWorkbookData(');
  const context = vm.createContext({
    AppState: { users: [{ UserId: 'employee', FullName: 'Employee' }], projects: [] },
    filterEntriesForReport: () => [{
      UserId: 'employee', ClockInAt: '2026-11-10T09:00:00.000Z', ClockOutAt: '2026-11-10T19:00:00.000Z',
      ReceivedAt: '2026-11-10T19:03:00.000Z', DurationSeconds: 36000, QueuedClockSyncedLate: true
    }],
    reportDateTime: value => value, formatDuration: value => String(value), formatClockDuration: value => String(value)
  });
  vm.runInContext(frontend.slice(frontend.indexOf('function projectActivityText('), frontend.indexOf('function openProjectActivityModal(')) + '\n' + frontend.slice(begin, frontend.indexOf('async function exportExcelReport(', begin)), context);
  const [, row] = context.reportWorkbookData({});
  assert.equal(row[2], '2026-11-10T09:00:00.000Z');
  assert.equal(row[3], '2026-11-10T19:00:00.000Z');
  assert.equal(row[4], 36000);
  assert.match(row[7], /Confirmed · Synced late/);
});

test('saved reports retain the chosen export mode',async()=>{
  for(const exportMode of ['ACTIVITY','DEFAULT'])for(const exportTimeZone of ['Asia/Manila','Asia/Jerusalem']){
    let handler,saved;
    const builder={
      select(){return this;},single(){return this;},is(){return this;},gte(){return this;},lt(){return this;},
      insert(value){saved=value;return this;},
      then(resolve){resolve({count:1,error:null});}
    };
    vm.runInNewContext(route,{
      app:{post(_path,...handlers){handler=handlers.at(-1);}},authenticate(){},adminOnly(){},
      isDate:()=>true,optionalUuid:()=>null,db:{from:()=>builder},
      query:async()=>({id:'report',...saved}),audit:async()=>{},fail(){assert.fail('Valid mode rejected');}
    });
    const response={status(){return this;},json(value){this.body=value;}};
    await handler({body:{dateFrom:'2026-11-01',dateTo:'2026-11-25',filters:{exportMode,exportTimeZone}},profile:{id:'admin'}},response,error=>{throw error;});
    assert.equal(response.body.filters.exportMode,exportMode);assert.equal(response.body.filters.exportTimeZone,exportTimeZone);
  }
});
test('invalid saved-report export modes are rejected before accessing data',async()=>{
  let handler,status;
  vm.runInNewContext(route,{
    app:{post(_path,...handlers){handler=handlers.at(-1);}},authenticate(){},adminOnly(){},
    isDate:()=>true,optionalUuid:()=>null,db:{from(){assert.fail('Invalid mode accessed database');}},
    fail(_response,code){status=code;}
  });
  await handler({body:{dateFrom:'2026-11-01',dateTo:'2026-11-25',filters:{exportMode:'INVALID'}},profile:{id:'admin'}},{},error=>{throw error;});
  assert.equal(status,400);
});


test('open shift exports freeze duration at generation time and completed shifts keep recorded seconds',()=>{
 const frontend=readFileSync(new URL('../../frontend/js/script.js',import.meta.url),'utf8');
 const begin=frontend.indexOf('function entryWorkedSeconds(');
 const context=vm.createContext({});vm.runInContext(frontend.slice(begin,frontend.indexOf('function currentShiftActivity(',begin)),context);
 assert.equal(context.entryWorkedSeconds({ClockInAt:'2026-11-01T00:00:00Z'},'2026-11-02T01:01:01Z'),90061);
 assert.equal(context.entryWorkedSeconds({ClockInAt:'2026-11-01T00:00:00Z',ClockOutAt:'2026-11-02T00:00:00Z',DurationSeconds:42},'2026-12-14T00:00:00Z'),42);
});
