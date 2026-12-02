-- LOCAL TEST DATA ONLY. Requires 0050 and 0065. Never run on hosted databases.
\set ON_ERROR_STOP on
begin;
insert into profiles(id,full_name,email,role,status) select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'Count test '||n,'count-'||n||'@example.test',case when n=301 then 'CLIENT' else 'USER' end,'ACTIVE' from generate_series(301,305)n;
insert into projects(id,name,start_date) values('00000000-0000-4000-8000-000000000301','Quick count campaign',current_date-1);
insert into client_project_access(user_id,project_id) values('00000000-0000-4000-8000-000000000301','00000000-0000-4000-8000-000000000301');
insert into planned_shifts(id,project_id,employee_id,start_at,end_at,status,created_by) select
 ('00000000-0000-4000-8000-'||lpad((n+10)::text,12,'0'))::uuid,'00000000-0000-4000-8000-000000000301',
 ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,
 now()+case n when 302 then interval '-30 minutes' when 303 then interval '-1 hour' else interval '1 hour' end,
 now()+interval '8 hours','PUBLISHED','00000000-0000-4000-8000-000000000301' from generate_series(302,304)n;
insert into time_entries(id,user_id,project_id,clock_in_at,clock_out_at,duration_seconds,activities) values
(gen_random_uuid(),'00000000-0000-4000-8000-000000000302','00000000-0000-4000-8000-000000000301',now()-interval '10 minutes',null,null,'[]'),
(gen_random_uuid(),'00000000-0000-4000-8000-000000000305','00000000-0000-4000-8000-000000000301',now()-interval '10 minutes',now()-interval '5 minutes',300,'[]');
do $$declare actor uuid:='00000000-0000-4000-8000-000000000301';today date:=(now() at time zone 'Asia/Manila')::date;r jsonb;k text;begin
 foreach k in array array['ON_SHIFT','NOT_ARRIVED','LATE','NO_SHOW','FINISHED_TODAY'] loop
  r:=client_attendance_v3(actor,null,today,today,'ACTIVE',1,1,null,'shifts',k);
  if (r->>'total')::int<>1 then raise exception 'Incorrect % result count: %',k,r;end if;
  if (r->'attendance_counts'->>'ON_SHIFT')::int<>1 or (r->'attendance_counts'->>'NO_SHOW')::int<>1 then raise exception 'Summary changed with quick filter: %',r;end if;
 end loop;
 r:=client_attendance_v3(actor,null,today,today,'ACTIVE',1,1,null,'shifts',null);
 if (r->>'total')::int<>4 or jsonb_array_length(r->'items')<>1 then raise exception 'Counts were limited to visible page';end if;
 r:=client_attendance_v3(actor,null,today,today,'ACTIVE',1,25,'00000000-0000-4000-8000-000000000303','shifts','NO_SHOW');
 if (r->'attendance_counts'->>'ON_SHIFT')::int<>0 then raise exception 'Counts ignored employee filter';end if;
end $$;
rollback;
select 'PASS: quick filters, stable counts across filters/pages, employee scope' as result;
