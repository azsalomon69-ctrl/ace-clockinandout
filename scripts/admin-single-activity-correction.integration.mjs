// Real overtime calculations and ACL checks in a fresh, disposable local cluster.
// Does not load application schema, dotenv, connection URLs, or old migrations.
import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import net from 'node:net';

const bin = process.env.ACE_TEST_PG_BIN;
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^PG/i.test(key)));
function run(name, args, input) {
  const executable = bin ? path.join(bin, `${name}${process.platform === 'win32' ? '.exe' : ''}`) : name;
  // A background server must not inherit Node's pipes through pg_ctl on Windows.
  const result = spawnSync(executable, args, { input, env, encoding: 'utf8', windowsHide: true, timeout: 60_000,
    ...(name === 'pg_ctl' ? { stdio: 'ignore' } : {}) });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return (result.stdout || '').trim();
}

test('admin correction safely rebases only one completed full-shift activity', { timeout:120000 }, async t => {
  const parent = await realpath(tmpdir());
  const temporary = await mkdtemp(path.join(parent, 'ace-f01-'));
  const data = path.join(temporary, 'data');
  let started = false;
  try {
    run('initdb', ['-D', data, '-U', 'postgres', '--auth=trust', '--encoding=UTF8', '--no-locale']);
    const listener = net.createServer();
    await new Promise((resolve, reject) => { listener.once('error', reject); listener.listen(0, '127.0.0.1', resolve); });
    const port = listener.address().port;
    await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
    try {
      run('pg_ctl', ['-D', data, '-l', path.join(temporary, 'postgres.log'), '-w', '-t', '30', 'start', '-o', `-h 127.0.0.1 -p ${port}`]);
      started = true;
    } catch (error) {
      throw new Error(`${error.message}\n${await readFile(path.join(temporary, 'postgres.log'), 'utf8').catch(() => '')}`);
    }
    const sql = source => run('psql', [
      '-X', '--no-password', '-h', '127.0.0.1', '-p', String(port), '-U', 'postgres', '-d', 'postgres',
      '--set=ON_ERROR_STOP=1', '--quiet', '--tuples-only', '--no-align', '--file=-'
    ], source);

    sql(`
      create role anon nologin; create role authenticated nologin; create role service_role nologin;
      create table public.profiles(id uuid primary key,role text);
      create table public.time_entries(id uuid primary key,user_id uuid,clock_in_at timestamptz,clock_out_at timestamptz,deleted_at timestamptz,activities jsonb not null default '[]',final_note text,final_activity_project_id uuid,project_id uuid,
        duration_seconds bigint generated always as (greatest(0,extract(epoch from (clock_out_at-clock_in_at))::bigint)) stored);
      create table public.audit_logs(user_id uuid,action text,entity_type text,entity_id uuid,description text);
      create table public.projects(id uuid,name text);
      create table public.queued_clock_actions(user_id uuid,tapped_at timestamptz,payload jsonb,received_at timestamptz);
    `);
    const oldRpc=await readFile(new URL('../supabase/migrations/0009_remove_break_tracking.sql',import.meta.url),'utf8');
    const oldTrigger=await readFile(new URL('../supabase/migrations/0041_running_activities.sql',import.meta.url),'utf8');
    sql(oldRpc.match(/create or replace function public.admin_correct_entry[\s\S]*?\$\$;/)[0]);
    sql(oldTrigger.match(/create or replace function public.finish_project_activities[\s\S]*?end \$\$;/)[0]);
    sql('create trigger finish_project_activities before update on public.time_entries for each row execute function public.finish_project_activities();');
    const migration=await readFile(new URL('../supabase/migrations/0060_admin_single_activity_correction.sql',import.meta.url),'utf8');
    const user='00000000-0000-4000-8000-000000000001',actor='00000000-0000-4000-8000-000000000002',entry='e64ab1e0-d0fd-4bd5-b6b4-7dbaa74fd8cd';
    sql(`insert into profiles values ('${user}','USER'),('${actor}','ADMIN');`);
    const activity={id:'e329722c-b430-4ec5-b8f4-883dec6a8885',started_at:'2026-11-26T17:10:28.857+00:00',ended_at:'2026-12-02T15:46:09.402+00:00',description:'clock out',project_id:null,project_name:'No project',duration_seconds:513341};
    const insert=acts=>sql(`truncate time_entries,audit_logs;insert into time_entries(id,user_id,clock_in_at,clock_out_at,activities,final_note) values ('${entry}','${user}','2026-11-26T17:10:28.857Z','2026-12-02T15:46:09.402Z','${JSON.stringify(acts)}','clock out');`);
    const correct=`select public.admin_correct_entry('${entry}','${actor}','2026-12-01T15:00:00Z','2026-12-02T00:00:00Z');`;
    const rejects=()=>sql(`do $test$ begin begin perform public.admin_correct_entry('${entry}','${actor}','2026-12-01T15:00:00Z','2026-12-02T00:00:00Z');raise exception 'EXPECTED_ACTIVITY_CONFLICT';exception when others then if sqlerrm not like 'ACTIVITY_TIME_CONFLICT:%' then raise;end if;end;end $test$;`);
    insert([activity]);rejects();
    sql(migration);sql(migration); // Repeat installation must be safe.
    sql(correct);
    const result=JSON.parse(sql(`select row_to_json(e) from time_entries e where id='${entry}';`));
    assert.equal(result.duration_seconds,32400);
    assert.equal(result.activities[0].duration_seconds,32400);
    assert.equal(Date.parse(result.activities[0].started_at),Date.parse('2026-12-01T15:00:00Z'));
    assert.equal(Date.parse(result.activities[0].ended_at),Date.parse('2026-12-02T00:00:00Z'));
    for(const key of ['id','description','project_id','project_name'])assert.equal(result.activities[0][key],activity[key]);
    assert.equal(sql('select count(*) from audit_logs;'),'1');
    insert([activity,{...activity,id:actor}]);rejects();
    assert.equal(sql('select count(*) from audit_logs;'),'0');
    insert([{...activity,started_at:'2026-11-27T00:00:00Z'}]);rejects();
    insert([]);sql(correct);assert.equal(sql('select jsonb_array_length(activities) from time_entries;'),'0');
    for(const role of ['anon','authenticated'])assert.equal(sql(`select has_function_privilege('${role}','public.rebase_full_shift_activity(jsonb,timestamptz,timestamptz,timestamptz,timestamptz)','EXECUTE');`),'f');
    t.diagnostic('Reproduced the reported failure, verified 9-hour correction, idempotent migration, audit, and multi-activity protection.');
  } finally {
    if (started) run('pg_ctl', ['-D', data, '-w', '-t', '30', 'stop', '-m', 'immediate']);
    const resolved = await realpath(temporary);
    assert.equal(path.dirname(resolved), parent);
    assert.ok(path.basename(resolved).startsWith('ace-f01-'));
    await rm(resolved, { recursive: true, force: true });
  }
});
