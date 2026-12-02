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

test('audit event evidence is transactional, isolated and allowlisted', {timeout:120000},async t=>{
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
      create role anon nologin;create role authenticated nologin;create role service_role nologin;
      create table profiles(id uuid primary key,full_name text,email text,role text,status text,permanently_deleted_at timestamptz,password text);
      create table audit_logs(id bigserial primary key,user_id uuid,action text,entity_type text,entity_id uuid,description text,request_id uuid);
      create table projects(id uuid primary key,name text,status text,description text);
      create table time_entries(id uuid primary key,user_id uuid,clock_in_at timestamptz,clock_out_at timestamptz,activities jsonb default '[]',final_note text);
      create table planned_shifts(id uuid primary key,project_id uuid,employee_id uuid,start_at timestamptz,end_at timestamptz,status text,note text);
      create table employee_availability(id uuid primary key default gen_random_uuid(),employee_id uuid,start_at timestamptz,end_at timestamptz,type text,note text);
      create table client_project_access(user_id uuid,project_id uuid,access_level text,revoked_at timestamptz);
      create table reports(id uuid primary key,report_type text,filters jsonb);
    `);
    const original=await readFile(new URL('../supabase/migrations/0049_shift_planning.sql',import.meta.url),'utf8');
    sql(original.match(/create or replace function public.save_shift_availability[\s\S]*?end \$\$;/)[0]);
    const migration=await readFile(new URL('../supabase/migrations/0061_audit_event_details.sql',import.meta.url),'utf8');
    sql(migration);sql(migration);
    const actor='00000000-0000-4000-8000-000000000001',person='00000000-0000-4000-8000-000000000002',project='00000000-0000-4000-8000-000000000003';
    sql(`insert into profiles values('${actor}','Admin','admin@example.com','ADMIN','ACTIVE',null,'SECRET'),('${person}','Employee','employee@example.com','USER','ACTIVE',null,'SECRET');insert into projects values('${project}','Campaign','ACTIVE','Existing');`);
    const read=()=>JSON.parse(sql('select details from audit_logs order by id desc limit 1;'));
    sql(`begin;update profiles set role='CLIENT' where id='${person}';insert into audit_logs(user_id,action,entity_type,entity_id) values('${actor}','CHANGE_ROLE','PROFILE','${person}');commit;`);
    let event=read();assert.equal(event.actor.name,'Admin');assert.equal(event.changes[0].before.role,'USER');assert.equal(event.changes[0].after.role,'CLIENT');assert(!JSON.stringify(event).includes('SECRET'));
    sql(`insert into audit_logs(user_id,action,entity_type,entity_id) values('${actor}','LOGIN','PROFILE','${actor}');`);
    event=read();assert.equal(event.changes,undefined);assert.equal(event.record.full_name,'Admin');
    sql(`begin;insert into client_project_access values('${person}','${project}','VIEW_PLAN',null);insert into audit_logs(user_id,action,entity_type,entity_id) values('${actor}','GRANT_MANAGER_ACCESS','PROJECT','${project}');commit;`);
    event=read();assert.equal(event.changes[0].after.access_level,'VIEW_PLAN');assert.equal(event.changes[0].after.user_id,person);
    sql(`begin;update projects set description='Updated' where id='${project}';insert into audit_logs(user_id,action,entity_type,entity_id) values('${actor}','UPDATE','PROJECT','${project}');insert into audit_logs(user_id,action,entity_type,entity_id) values('${actor}','SECOND','PROJECT','${project}');commit;`);
    assert.equal(read().changes,undefined);assert.equal(read().record.description,'Updated');
    sql(`insert into reports values('${project}','CUSTOM','{"exportMode":"ACTIVITY","authorization":"SECRET"}');insert into audit_logs(user_id,action,entity_type,entity_id) values('${actor}','GENERATE_REPORT','REPORT','${project}');`);
    event=read();assert.equal(event.record.filters.exportMode,'ACTIVITY');assert(!JSON.stringify(event).includes('SECRET'));
    sql(`update profiles set role='USER' where id='${person}';select save_shift_availability('${person}',null,now()+interval '1 day',now()+interval '1 day 8 hours','AVAILABLE','Can work',false);`);
    event=read();assert.equal(event.changes[0].after.note,'Can work');const availability=event.changes[0].after.id;
    assert.equal(sql("select action from audit_logs order by id desc limit 1;"),'CREATE_AVAILABILITY');
    sql(`select save_shift_availability('${person}','${availability}',null,null,null,null,true);`);
    event=read();assert.equal(event.changes[0].before.note,'Can work');assert.equal(event.changes[0].after,null);assert.equal(sql('select action from audit_logs order by id desc limit 1;'),'DELETE_AVAILABILITY');
    const count=sql('select count(*) from audit_logs;');
    sql(`do $test$ begin begin update projects set name='Should roll back' where id='${project}';insert into audit_logs(user_id,action,entity_type,entity_id) values('${actor}','UPDATE','PROJECT','${project}');raise exception 'forced';exception when others then null;end;end $test$;`);
    assert.equal(sql('select count(*) from audit_logs;'),count);assert.equal(sql(`select name from projects where id='${project}';`),'Campaign');
    for(const role of ['anon','authenticated'])assert.equal(sql(`select has_function_privilege('${role}','public.audit_business_snapshot(text,jsonb)','EXECUTE');`),'f');
    t.diagnostic('Verified transactional changes, preserved actor, context isolation, access levels, availability create/delete, rollback and credential exclusion.');
  } finally {
    if (started) run('pg_ctl', ['-D', data, '-w', '-t', '30', 'stop', '-m', 'immediate']);
    const resolved = await realpath(temporary);
    assert.equal(path.dirname(resolved), parent);
    assert.ok(path.basename(resolved).startsWith('ace-f01-'));
    await rm(resolved, { recursive: true, force: true });
  }
});
